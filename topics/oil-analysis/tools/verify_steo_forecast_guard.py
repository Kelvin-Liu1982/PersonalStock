"""Offline, dynamic EIA STEO integration tests using the published window."""
from copy import deepcopy
from datetime import datetime
import json
from tempfile import TemporaryDirectory
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from unittest.mock import patch

from src import dataio
from src.fetch.supply import steo_monthly as sm
from src.pipeline import jobs, schedule as s, governance as g


def run():
    data=dataio.load_data()
    from src.pipeline import operations as op
    assert set(s.CFG['monthly'])=={'steo'} and 'spare' not in s.LABEL
    assert 'spare' not in s.read(s.STATE)['tasks']
    saved=s.read(s.STATE)
    now=datetime.now(s.ZONE)
    target=s.due_monthly('steo',now.date())[0]
    saved['tasks']['steo']=jobs.record({},'steo',target,'待发布',now)
    assert list(s.plan(data,saved,now,s.fingerprints(),'update','monthly')['tasks'])==['steo']
    with TemporaryDirectory() as tmp, patch.object(sm,'CACHE',Path(tmp)/'cache.json'):
        sm.CACHE.write_text('{')
        op.sync_steo(data,{},saved)
        assert s.read(sm.CACHE)['data']['opecSpare']==data['opecSpare']
        assert s.read(sm.CACHE)['retrieved'] is None
    raw=sm.unpack(data)
    panel=sm.assemble(raw)
    issue=panel['steoForecastStart']
    hist=panel['steoLastHistorical']
    end=panel['steoMonths'][-1]
    assert all(data[k]==v for k,v in panel.items())
    assert sm.SPARE=="COPS_OPEC" and "COPS_OPEC_R05" not in sm.IDS
    assert len(set(sm.IDS))==len(sm.IDS)==26
    rows=[dict(seriesId=k,period=m,value=str(v)) for k,series in raw.items() for m,v in series.items()]
    rows.sort(key=lambda row:(row['period'],row['seriesId']))
    def api(url,**kwargs):
        query=parse_qs(urlsplit(url).query)
        assert set(query['facets[seriesId][]'])==set(sm.IDS)
        assert query['start']==[min(sm.WINDOW_START,sm.config.SPARE_FROM)]
        i=int(query['offset'][0])
        return {'response':dict(data=rows[i:i+int(query['length'][0])],total=str(len(rows)))}
    with patch.object(sm,'fetch_json_curl',side_effect=api) as call, patch.object(sm,'PAGE_SIZE',len(rows)+1):
        assert sm.fetch()==(raw,None) and call.call_count==1
        with patch.object(sm,'PAGE_SIZE',len(rows)//3):
            assert sm.fetch()==(raw,None) and call.call_count>2
    first={'response':dict(data=rows[:1],total=len(rows))}
    for second in [first,{}, {'response':dict(data=rows[1:2],total=len(rows),vintage=issue)}]:
        with patch.object(sm,'fetch_json_curl',side_effect=[first,second]):
            try:sm.fetch()
            except ValueError:pass
            else:raise AssertionError('unreliable pagination')
    def apply(candidate,target=issue,release=None,source=data):
        copy=deepcopy(source)
        log={}
        with patch.object(sm,'fetch',return_value=(candidate,release)):
            result=jobs.collect('steo',target,copy,datetime.now(s.ZONE),log)
        if result in ('待发布','失败'):
            assert copy==source and 'steoEdition' not in log
        return result,copy,log
    assert apply(raw)[0] is None
    assert apply(raw,sm._next_month(issue))[0]=='待发布'
    assert apply(raw,release=hist)[0]=='待发布'
    for sid in sm.IDS:
        missing=deepcopy(raw)
        missing[sid].pop(hist)
        assert apply(missing)[0]=='失败'
    for sid,value in [(sm.SPARE,-1),(sm.SPARE,float('nan')),('COPR_WORLD',999),('COPR_SA',999),(sm.DOC_TOTAL,999)]:
        bad=deepcopy(raw)
        bad[sid][hist]=value
        assert apply(bad)[0]=='失败'
    truncated={sid:{k:v for k,v in values.items() if k<=hist} for sid,values in raw.items()}
    assert sm.assemble(truncated)['steoForecastStart'] is None
    assert apply(truncated)[0]=='待发布'
    extra=deepcopy(raw)
    extra['COPR_SA'][issue]=1
    assert sm.assemble(extra)==panel
    extra['COPR_IZ'][issue]=2
    assert apply(extra)[0]=='失败'
    revised=deepcopy(raw)
    revised[sm.SPARE][hist]=0 if raw[sm.SPARE][hist] else 1
    revised[sm.SPARE][issue]=0
    status,copy,log=apply(revised)
    assert status=='已修订' and copy['opecSpare'][copy['opecSpareMonths'].index(issue)]==0
    assert apply(revised,source=copy)[0] is None
    assert copy['risk']==data['risk']
    # Simulate consecutive editions across December, extending the forecast horizon.
    rolling=deepcopy(raw)
    target=issue
    current=data
    for _ in range(13):
        future=sm._next_month(end)
        for sid in [*sm.TOTALS,sm.SPARE]:
            rolling[sid][future]=rolling[sid][end]
            rolling[sid][target]=rolling[sid][hist]
        for sid,_ in sm.MEMBERS:
            rolling[sid][target]=rolling[sid][hist]
        target=sm._next_month(target)
        status,current,_=apply(rolling,target,source=current)
        assert status is None and current['steoForecastStart']==target
        end=future
    assert apply(raw,source=current)[0]=='待发布'
    # No writes to the actual project, even when run directly.
    with TemporaryDirectory() as tmp:
        root=Path(tmp)
        from src.pipeline import transaction as tx
        tx.stage(s.ROOT,root)
        cache=root/'data/processed/steo_monthly.json'
        before=cache.read_bytes()
        with patch.object(sm,'CACHE',cache),patch.object(g,'BASE',root/'data/governance'),patch.object(dataio,'DATA_DIR',str(root/'data/dataset')):
            original=g.atomic
            def stop(path,blob):
                if Path(path)==g.BASE/'current.json':
                    raise OSError('test rollback')
                original(path,blob)
            with patch.object(g,'atomic',side_effect=stop):
                try:g.publish(copy,'dataset',log,g.now())
                except OSError:pass
                else:raise AssertionError('expected rollback')
            assert dataio.load_data()==data and cache.read_bytes()==before
            g.publish(copy,'dataset',log,g.now())
            assert json.loads(cache.read_bytes())['data']==sm.assemble(revised)
            assert dataio.load_data()==copy
    print('PASS STEO pagination, integrity, release boundaries, revisions, rollback and rollover')


if __name__=='__main__':
    run()
