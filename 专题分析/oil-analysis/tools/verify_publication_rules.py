"""Offline acceptance checks for publication invariants. No changes to published data."""
import json
from datetime import date, timedelta
import sys
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src import dataio, serve, config
from src.fetch.supply import eia_weekly
from src.pipeline import weekly, governance as g, brent_months, build_dataset, operations
from src.score import engine, frozen


def verify_freeze():
    original=dataio.load_data()
    data=deepcopy(original)
    end=data['kpis']['latest_date']
    book=frozen.read(g.BASE)
    assert book['reports'][end]==original['risk']
    for i in original['sessions']['brent']:
        point=frozen.point(original,i)
        archived=book['points'][original['dates'][i]]
        assert all(archived[k]==v for k,v in point.items())

    # Recompute before freezing. A real snapshot can already contain revisions.
    engine.apply(data)
    clean={'points':{},'reports':{}}
    frozen.remember(clean,deepcopy(data),end,'isolated')
    baseline=deepcopy(data)
    frozen.apply(clean,baseline)
    assert baseline['riskRevisions']['changes']==baseline['riskRevisions']['inputs']==[]
    assert baseline['riskRevisions']['first']==baseline['riskRevisions']['revised']

    # Change one actual USD observation in memory. Use the latest eligible period
    # rather than assuming that the dollar and Brent were published together.
    usd=next(t for t in data['risk']['dims']['macro']['items'] if t['id']=='usd')
    native=data['macroNative']['dxy']['values']
    day=usd['period']
    native[day]*=1.3
    data['dxy']=weekly.align(native,data['dates'])
    engine.apply(data)
    recalculated=deepcopy(data)
    expected=[]
    for i in data['sessions']['brent']:
        old=frozen.point(original,i)
        new=frozen.point(recalculated,i)
        if old!=new:
            dims={k:[v,new['dims'][k]] for k,v in old['dims'].items() if new['dims'][k]!=v}
            expected.append((data['dates'][i],old['score'],new['score'],dims))
    affected=[data['dates'][i] for i in data['sessions']['brent']
              if recalculated['dims']['macro'][i]!=baseline['dims']['macro'][i]]
    assert affected and min(affected)>=day
    assert all(recalculated['dims'][k]==baseline['dims'][k] for k in baseline['dims'] if k!='macro')
    isolated=deepcopy(recalculated)
    frozen.apply(clean,isolated)
    diff=isolated['riskRevisions']
    assert [r['date'] for r in diff['changes']]==affected
    assert all(set(r['dims'])=={'macro'} for r in diff['changes'])
    if usd['used']:
        assert [r['id'] for r in diff['inputs']]==['usd']
        assert diff['inputs'][0]['first']==usd['score']
        assert diff['inputs'][0]['revised']==next(t['score'] for t in recalculated['risk']['dims']['macro']['items'] if t['id']=='usd')
    for key in ('risk','composite','dims','geoParts'):
        assert isolated[key]==baseline[key],key

    build_dataset.derive_market(data)
    for key in ('risk','composite','dims','geoParts'):
        assert data[key]==original[key],key
    revision=deepcopy(data['riskRevisions'])
    assert revision['first']==original['risk']['score']
    assert revision['revised']==recalculated['risk']['score']
    assert [(r['date'],r['first'],r['revised'],r['dims']) for r in revision['changes']]==expected
    build_dataset.derive_market(data)
    assert revision==data['riskRevisions']
    assert frozen.read(g.BASE)==book
    g.verify(data,published=True)
    with TemporaryDirectory() as tmp:
        tmp=Path(tmp)
        (tmp/'current.json').write_bytes((g.BASE/'current.json').read_bytes())
        for damaged in [None,b'bad']:
            if damaged:
                (tmp/frozen.NAME).write_bytes(damaged)
            try:frozen.read(tmp)
            except ValueError:pass
            else:raise AssertionError('lost archive accepted')
    print('PASS frozen point series, contributions, repeat calculation, archive corruption and backfill')


def verify_axis():
    d=dataio.load_data()
    for key in (*weekly.DAILY,'gas','gasSupplied','brentCot'):
        d[key]=[123]+d[key]+[456]
    for key,v in d['eia'].items():
        d['eia'][key]=[123]+v+[456]
    before=(date.fromisoformat(config.START_DATE)-timedelta(days=1)).isoformat()
    after=(date.fromisoformat(d['dates'][-1])+timedelta(days=1)).isoformat()
    d['dates']=[before]+d['dates']+[after]
    d['geoObservations']['ovx']+=[before,after]
    d.setdefault('nativeDaily',{}).setdefault('ovx',weekly.originals(d)['ovx']).update({before:123,after:456})
    build_dataset.derive_market(d)
    assert d['dates']==dataio.load_data()['dates']
    assert d['nativeDaily']['ovx'][before]==123 and d['nativeDaily']['ovx'][after]==456
    assert all(set(v)<=set(d['dates']) for v in d['geoObservations'].values())
    print('PASS pre-start and post-cutoff observations retained off axis')


def verify_months():
    data=dataio.load_data()
    meta=data['meta']['brentMonthly']
    confirmed=meta['confirmed']
    retained=data['brentMonthly'][confirmed]
    # Start from the real open month, then advance across its calendar boundary.
    prior=data['kpis']['latest_date'][:7]
    month=(date.fromisoformat(prior+'-01')+timedelta(days=32)).isoformat()[:7]
    data['kpis']['latest_date']=month+'-04'
    data.setdefault('nativeDaily',{})['brent']={month+'-01':75,month+'-04':75.01,month+'-05':999}
    brent_months.reconcile(data,{confirmed:retained+1,month:999})
    assert data['brentMonthly'][confirmed]==retained
    assert prior not in data['brentMonthly'] and prior in meta['pending']
    assert data['brentMonthly'][month]==75.01 and meta['count']==2
    brent_months.reconcile(data,{prior:84})
    assert data['brentMonthly'][prior]==84 and prior not in meta['pending']
    print('PASS authoritative closed months, month rollover, no forward fill, cutoff and decimal rounding')


def verify_weekly():
    requests=[]
    def empty(url,*a,**kw):
        assert url.startswith('https://api.eia.gov/v2/seriesid/')
        requests.append(url)
        return {}
    with patch.object(eia_weekly,'fetch_json_curl',empty),patch.object(serve,'_curl_json',empty):
        raw=eia_weekly.fetch()
        assert all(not x for x in raw.values())
        serve._proxy_eia('test',list(eia_weekly.EIA_SERIES.values()))
    assert len(requests)==len(eia_weekly.EIA_SERIES)*(1+eia_weekly._API_TRIES)
    print('PASS weekly collection and preview use only EIA API including empty responses')


if __name__=='__main__':
    operations.validate()
    verify_freeze()
    verify_axis()
    verify_months()
    verify_weekly()
