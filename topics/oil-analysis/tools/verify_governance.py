"""Offline migration, release, revision and retry checks. No requests or writes to the real dataset."""
from pathlib import Path
from datetime import date, timedelta
import sys, json, shutil, tempfile
from unittest.mock import patch
from contextlib import ExitStack
from copy import deepcopy
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from tools.weekly_test_batch import next_batch
from src import dataio
from src.score import frozen
from src.pipeline import weekly as w, governance as g, build_dataset as b
from src.pipeline.catalog import catalog


def main():
    data=dataio.load_data()
    rows=catalog(data)
    daily={r[7].split(' / ')[-1].split('.')[-1] for r in rows if r[0]=='周度' and r[2]=='日度'}
    assert daily==set(w.DAILY) and len(daily)==7
    assert {r[7].split('.')[-1] for r in rows if r[7].startswith('eiaWeekly.')}==set(w.WEEKLY)
    assert data['meta']['calendarApprox'] is False
    assert len(data['sessions']['brent'])==len(data['geoObservations']['brent'])
    assert data['kpis']['vol20']==data['vol20'][-1]
    assert g.diff_periods({'a':1,'b':2},{'b':3,'c':0})==dict(added=['c'],revised=['b'],removed=['a'])
    for axis in (['2026-01','2026-01'],['2026-13']):
        try:g.check_axis('test',axis,{})
        except ValueError:pass
        else:raise AssertionError(axis)
    assert dataio.forecast_file('imfWoe2028Growth')=='macro.json'
    assert dataio.forecast_file('eiaSteoBrent2028')=='eia_forecast.json'
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as scope:
        temp=Path(tmp)
        shutil.copytree(dataio.DATA_DIR,temp/'dataset')
        def mock(obj,key,value):return scope.enter_context(patch.object(obj,key,return_value=value))
        scope.enter_context(patch.object(g,'BASE',temp/'log'))
        scope.enter_context(patch.object(dataio,'DATA_DIR',str(temp/'dataset')))
        period,today,quotes,gas,cot=next_batch(data)
        stamp=today+'T12:00:00+00:00'
        probe={k:{period:10000} for k in w.WEEKLY if k!='gasinv'}
        probe['util'][period]=88
        mock(w.eia_weekly,'fetch',probe)
        market=mock(w.prices,'fetch',dict(brent=quotes,wti=quotes,gas={gas:3}))
        mock(w.fred_macro,'fetch_native',{k:{'values':quotes} for k in w.MACRO})
        volatility=mock(w.ovx,'fetch',quotes)
        mock(w.brent_term,'fetch_with_status',(quotes,{'ok':True,'records':{d:{'front':v+1,'far':1} for d,v in quotes.items()}}))
        mock(w.cftc_cot,'fetch_with_status',({cot:1},{'records':{cot:dict(net=1,long=3,short=2)}}))
        monthly=mock(b.prices,'fetch_brent_monthly',{})
        mock(b.opec_annual,'fetch',([],[]))
        mock(b.opec_spare,'fetch',([],[]))
        mock(b.steo_monthly,'fetch',{})
        mock(g,'now',stamp)
        first=b.build()
        assert first['weeklyBatch']['missing']==['gasinv']
        assert first['eiaWeekly']['gasinv'][-1] is None
        assert not first['weeklyBatch']['complete']
        assert all(w.originals(first)['brent'][d]==v for d,v in quotes.items())
        assert len(first['geoObservations']['brent'])==len(data['geoObservations']['brent'])+5
        assert first['forecastPublished']==data['forecastPublished']
        old_version=json.loads((g.BASE/'current.json').read_text())['version']
        probe['gasinv']={period:12000}
        probe['total'][period]=11000
        second=b.build()
        assert market.call_count==1 and second['weeklyBatch']['complete']
        assert g.restore(old_version)['eiaWeekly']['total'][-1]==10
        assert json.loads((g.BASE/'current.json').read_text())['periods']['eiaWeekly.total']['revised']==[period]
        assert second['eiaWeekly']['total'][-1]==11
        third=b.build()
        assert market.call_count==1 and second==third
        volatility.return_value={}
        w.collect(third,stamp,True)
        assert 'ovx' in third['weeklyBatch']['retry'] and third['ovx']==second['ovx']
        volatility.return_value=quotes
        w.collect(third,stamp)
        assert market.call_count==2 and monthly.call_count==1
        assert third['weeklyBatch']['complete']
        assert third['quality']['sources']['eiaWeekly.total']['status']=='unreleased'
        cutoff=max(quotes)
        # A dataset build alone does not publish a score. Model both states.
        book=g.score_history()
        frozen.remember(book,deepcopy(third),stamp,old_version)
        original=deepcopy(third['risk'])
        (g.BASE/'releases.json').write_text(json.dumps({'wpsr':{period:cutoff}}))
        b.derive_market(third)
        assert third['quality']['sources']['eiaWeekly.total']['status']=='ok'
        for dim in third['risk']['dims'].values():
            for item in dim['items']:
                if item['id'] in ('commercial','gasStock','gasUse','util'):
                    assert item['period']==period and item['published']==cutoff
        published=deepcopy(third)
        frozen.apply(book,published)
        assert published['risk']==original
        revision=published['riskRevisions']
        assert revision['first']==original['score'] and revision['revised']==third['risk']['score']
        changed={t['id']:t for t in revision['inputs']}
        for key in ('commercial','gasStock','gasUse','util'):
            assert changed[key]['period']==period and changed[key]['firstPeriod']!=period
        copy=deepcopy(third)
        copy['kpis']['latest_date']=(date.fromisoformat(cutoff)+timedelta(days=180)).isoformat()
        g.prepare(copy)
        assert copy['quality']['sources']['brent']['status']=='expired'
        copy['eiaWeekly']['gross'][-1]+=1
        try:g.prepare(copy)
        except ValueError:pass
        else:raise AssertionError('invalid inventory identity')
        prev=dataio.load_data()
        with patch.object(dataio,'save_data',side_effect=RuntimeError('mock')):
            try:g.publish(third,'test',{},stamp)
            except RuntimeError:pass
            else:raise AssertionError('mock write')
        assert prev==dataio.load_data()
    print('PASS native days, weekly batch, partial data, re-run, revisions, release dates, expiry, retry, rollback')


if __name__=='__main__':
    main()
