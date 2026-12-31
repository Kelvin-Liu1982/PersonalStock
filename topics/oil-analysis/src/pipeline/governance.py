"""Local publication boundaries, reproducible data snapshots and ingestion audit."""
import datetime as dt
import gzip
import hashlib
import json
import math
import os
import re
import tempfile
from pathlib import Path

from src import dataio, config
from src.score import frozen
from src.pipeline import weekly

BASE=Path(dataio.DATA_DIR).parent/'governance'
AXES={
    'steoMonths':('steoWorldMonthly','steoOpecMonthly','steoNonOpecMonthly','steoDoCTotal'),
    'opecSpareMonths':('opecSpare',),'oecdMonths':('oecdCrude','oecdProducts','oecdTotal','oecdDays'),
    'pmiMonths':('pmiUS','pmiChina','pmiEuro'),'cnProcMonths':('cnProc',),'cnImportMonths':('cnImport',),
    'rigMonths':('rigWorld',),
    'opecYears':('opec',),'gdpYears':('gdpValues','gdpActual'),
    'ieaOutlookYears':(), 'eiaAeoYears':('eiaAeoConsBase','eiaAeoConsLow','eiaAeoConsHigh'),
}
PANELS={'eiaSteoPriceMonths':r'eiaSteoBrent(\d{4})','imfWoeMonths':r'imfWoe(\d{4})Growth',
        'ieaOmrMonths':r'ieaOmr(\d{4})Demand','opecMomrMonths':r'opecMomr(\d{4})Demand',
        'eiaSteoMonths':r'eiaSteo(\d{4})Demand'}


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')


def load_releases(data):
    path=BASE/'releases.json'
    if path.exists():
        data['releases']=json.loads(path.read_text(encoding='utf8'))
    for key,dates in data.get('releases',{}).items():
        for period,published in dates.items():
            if dt.date.fromisoformat(published).isoformat()!=published or published<period:
                raise ValueError(f'发布时间无效 {key} {period}')
        if key in ('eiaSteoPrice','ieaOmr','opecMomr','eiaSteo','imfOil'):
            data.setdefault('forecastPublished',{}).setdefault(key,{}).update(dates)
        else:
            targets=('commercial','gasUse','gasStock','util') if key=='wpsr' else (key,)
            for target in targets:
                data.setdefault('riskPublished',{}).setdefault(target,{}).update(dates)


def merge_offline(data, source, log):
    """An older fallback must not downgrade a complete panel or erase a manual revision."""
    for axis,keys in {**AXES,**dict.fromkeys(PANELS,())}.items():
        if axis not in source:
            continue
        days=source[axis]
        before=data.get(axis,[])
        if not days or (before and days[-1]<before[-1]):
            log[axis]='cache' if before else 'missing'
            prefix=axis.removesuffix('Months').removesuffix('Years')
            for k in list(source):
                if k.startswith(prefix) or k in keys or (prefix=='eiaSteoPrice' and k.startswith('eiaSteoBrent')):
                    del source[k]
            continue
        log[axis]='advanced' if not before or days[-1]>before[-1] else 'same_period'
        # Preserve existing target years when the upstream extraction rolls over.
        if axis in PANELS:
            for key in list(data):
                if re.fullmatch(PANELS[axis],key) and key not in source:
                    old=dict(zip(before,data[key]))
                    data[key]=[old.get(d) for d in days]
    for k,v in source.items():
        if v is not None and v!=[] and v!={} and v!='':
            data[k]=v


def check_axis(axis,dates,columns):
    if dates!=sorted(set(dates)):
        raise ValueError('重复或无序期次 '+axis)
    for d in dates:
        if len(str(d))==4:
            dt.date(int(d),1,1)
        else:
            dt.date.fromisoformat(d+'-01' if len(d)==7 else d)
    for k,v in columns.items():
        if len(v)!=len(dates):
            raise ValueError(f'{axis} / {k} 轴长不一致')


def prepare(data):
    load_releases(data)
    check_axis('dates',data['dates'],{k:data[k] for k in (*weekly.DAILY,'gas') if k in data})
    targets={}
    for axis,keys in {**AXES,**dict.fromkeys(PANELS,())}.items():
        if axis not in data:
            continue
        cols={k:data[k] for k in keys if k in data}
        if axis in PANELS:
            targets[axis]={}
            for k,values in data.items():
                match=re.fullmatch(PANELS[axis],k)
                if match:
                    cols[k]=values
                    targets[axis][match[1]]=next((m for m,v in reversed(list(zip(data[axis],values))) if v is not None),None)
        if axis=='steoMonths':
            for k in ('steoOpecMembers','steoDocMembers'):
                cols.update(data.get(k,{}))
        if axis=='ieaOutlookYears':
            cols.update({k:v for k,v in data.items() if re.fullmatch(r'ieaOutlook\d{4}',k)})
        check_axis(axis,data[axis],cols)
    for edition,r in data.get('imfOilByEdition',{}).items():
        check_axis('IMF '+edition,r['months'],r['price'])
    for k,v in data.items():
        if re.fullmatch(r'opecWoo(?:Demand|\d{4})',k):
            check_axis(k,[row[0] for row in v],{})
    weeks=data.get('eiaDates',[])
    series=data.get('eiaWeekly',{})
    check_axis('eiaDates',weeks,series)
    if 'gross' in series:
        for a,b,c in zip(series['total'],series['spr'],series['gross']):
            if c is not None and (a is None or b is None or abs(a+b-c)>1e-6):
                raise ValueError('EIA 库存合计冲突')
    if weeks:
        data.setdefault('weeklyBatch',{'period':weeks[-1],'collectedAt':None,'baseline':True})
        batch=data['weeklyBatch']
        batch['missing']=[k for k in weekly.WEEKLY if not series.get(k) or series[k][-1] is None]
        batch['complete']=not batch['missing'] and not batch.get('retry') and batch.get('period')==weeks[-1]
        batch['published']=data.get('releases',{}).get('wpsr',{}).get(weeks[-1])
    quality={}
    end=dt.date.fromisoformat(data['kpis']['latest_date'])
    def record(key,period,lag,warn,expire,publication=None):
        if not period:
            quality[key]={'status':'missing'}
            return
        if len(period)==7:
            start=dt.date.fromisoformat(period+'-01')
            d=(start.replace(day=28)+dt.timedelta(days=4)).replace(day=1)-dt.timedelta(days=1)
        else:
            d=dt.date.fromisoformat(period)
        used=dt.date.fromisoformat(publication) if publication else d+dt.timedelta(days=lag)
        age=(end-d).days
        status='unreleased' if used>end else 'expired' if age>expire else 'lagged' if age>warn else 'ok'
        quality[key]=dict(period=period,available=used.isoformat(),published=publication,
                          estimated=not publication,status=status)
    for key,values in weekly.originals(data).items():
        period=max((d for d in values if d<=end.isoformat()),default=None)
        days=(0,10,14) if key=='gas' else (0,3,7)
        record(key,period,*days,data.get('releases',{}).get(key,{}).get(period))
    for k in weekly.WEEKLY:
        last=next((d for d,v in reversed(list(zip(weeks,series.get(k,[])))) if v is not None),None)
        record('eiaWeekly.'+k,last,5,10,14,data.get('releases',{}).get('wpsr',{}).get(last))
    last=max(data.get('brentCotMeta',{}).get('records',{}),default=None)
    record('brentCot',last,0,10,14,data.get('releases',{}).get('brentCot',{}).get(last))
    for axis,keys in AXES.items():
        if not axis.endswith('Months'):
            continue
        for k in keys:
            last=next((m for m,v in reversed(list(zip(data.get(axis,[]),data.get(k,[]))))
                       if v is not None and (axis not in ('steoMonths','opecSpareMonths') or m<(data.get('steoForecastStart') or ''))),None)
            days=(45,65,95) if k.startswith('oecd') else (15,45,75)
            record(k,last,*days,data.get('releases',{}).get(k,{}).get(last))
    data['quality']={'asOf':end.isoformat(),'sources':quality,'targets':targets}


def score_history():
    book=frozen.read(BASE)
    history=BASE/'judgments.json'
    if not book['points'] and history.exists():
        # Migration uses the archived data that accompanied each published judgment.
        from src.pipeline import judgments
        old=json.loads(history.read_text())
        judgments.replay(old)
        for entry in old['entries']:
            frozen.remember(book,restore(entry['data']),entry['at'],entry['data'])
    return book


def freeze_scores(data):
    frozen.apply(score_history(),data)


def verify(data,*,published=False):
    if not data['dates'] or data['dates'][0]<config.START_DATE or data['dates'][-1]!=data['kpis']['latest_date']:
        raise ValueError('日度时间轴越界')
    if any(len(v)!=len(data['dates']) for v in [data['composite'],*data['dims'].values(),data['geoParts'],data['vol20'],*data.get('eia',{}).values()]):
        raise ValueError('派生列与日度日期轴不一致')
    if data['risk']['score']!=data['kpis']['composite'] or data['risk']['asOf']!=data['kpis']['latest_date']:
        raise ValueError('评分与行情时点不一致')
    idx=data['dates'].index(data['risk']['asOf'])
    if data['composite'][idx]!=data['risk']['score']:
        raise ValueError('评分不一致')
    if published:
        book=frozen.read(BASE)
        if book['reports'].get(data['risk']['asOf'])!=data['risk']:
            raise ValueError('评分明细未冻结')
        for i in data['sessions']['brent']:
            row=book['points'][data['dates'][i]]
            if any(row[k]!=v for k,v in frozen.point(data,i).items()):
                raise ValueError('评分与冻结档案不一致')
        return
    for item in data['risk']['dims']['other']['items']:
        if item['id']=='rv' and item['used'] and item['period']==data['risk']['asOf']:
            if not math.isclose(item['value'],data['vol20'][idx],abs_tol=1e-7):
                raise ValueError('波动率输入和行情计算不一致')


def atomic(path,content):
    path=Path(path)
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as handle:
        handle.write(content)
    os.replace(handle.name,path)


def write_log(event):
    BASE.mkdir(exist_ok=True,parents=True)
    with (BASE/'runs.jsonl').open('a',encoding='utf8') as f:
        f.write(json.dumps(event,ensure_ascii=False)+'\n')


def failure(stage,log,exc):
    write_log(dict(at=now(),stage=stage,status='failed',reason=type(exc).__name__,sources=log))


def archive(data):
    raw=json.dumps(data,ensure_ascii=False,sort_keys=True,allow_nan=False,separators=(',',':')).encode()
    identifier=hashlib.sha256(raw).hexdigest()
    path=BASE/'versions'/(identifier+'.json.gz')
    if not path.exists():
        atomic(path,gzip.compress(raw,mtime=0))
    return identifier


def restore(version):
    if not re.fullmatch('[a-f0-9]{64}',version):
        raise ValueError('无效数据版本')
    return json.loads(gzip.decompress((BASE/'versions'/(version+'.json.gz')).read_bytes()))


def publish(data,stage,log,stamp,html=None,analysis=None):
    """Archive inputs and output. The successful pointer advances only after all files verify."""
    from src.paths import DASHBOARD_HTML
    root=Path(dataio.DATA_DIR)
    old=dataio.load_data()
    before=archive(old)
    current=BASE/'current.json'
    prev=json.loads(current.read_text()) if current.exists() else {}
    prior=restore(prev['version']) if prev else old
    changed=sorted(k for k in set(prior)|set(data) if data.get(k)!=prior.get(k))
    version=archive(data)
    paths=[root/name for name in dataio.GROUPS]
    edition=log.get('steoEdition')
    if edition:
        from src.fetch.supply import steo_monthly as steo
        cache=steo.snapshot(steo.assemble(steo.unpack(data)),edition['release'])
        if cache['fingerprint']!=edition['fingerprint'] or any(data[k]!=v for k,v in cache['data'].items()):
            raise ValueError('STEO 缓存与发布数据不一致')
        cache['retrieved']=stamp
        paths.append(steo.CACHE)
    book=score_history()
    if html is not None:
        frozen.remember(book,data,stamp,version)
        frozen_bytes=frozen.encode(book)
        paths.append(BASE/frozen.NAME)
    if html is not None:
        paths.append(Path(DASHBOARD_HTML))
    report=Path(DASHBOARD_HTML).with_name("oil_analysis.json")
    if analysis is not None:
        from src.pipeline import judgments
        history=BASE/'judgments.json'
        book=judgments.advance(history,analysis,stamp,version,expected=prev.get("judgment"))
        paths.extend([report,history])
        if html is not None:
            marker='<script type="application/json" id="oilArchive">{}</script>'
            if html.count(marker)!=1:
                raise ValueError("缺少历史研判入口")
            payload=judgments.encode(book).replace("<",r"\u003c")
            html=html.replace(marker,marker.replace("{}",payload),1)
    saved={p:p.read_bytes() if p.exists() else None for p in paths}
    changes={}
    for axis,keys in {**AXES,**dict.fromkeys(PANELS,()),'dates':weekly.DAILY}.items():
        if axis not in data:
            continue
        mapping={k:(prior.get(k,[]),data.get(k,[])) for k in keys if k in changed}
        if axis in PANELS:
            mapping.update({k:(prior.get(k,[]),data[k]) for k in changed if k in data and re.fullmatch(PANELS[axis],k)})
        for k,(before_values,values) in mapping.items():
            if axis=='dates':
                previous=weekly.originals(prior).get(k,{})
                current_values=weekly.originals(data).get(k,{})
            else:
                previous=dict(zip(prior.get(axis,[]),before_values))
                current_values=dict(zip(data[axis],values))
            changes[k]=diff_periods(previous,current_values)
    if 'eiaWeekly' in changed:
        for k,v in data['eiaWeekly'].items():
            changes['eiaWeekly.'+k]=diff_periods(dict(zip(prior.get('eiaDates',[]),prior.get('eiaWeekly',{}).get(k,[]))),
                                                 dict(zip(data['eiaDates'],v)))
    event=dict(at=stamp,stage=stage,status='ok',version=version,input=before,
               previous=prev.get('version'),periods=changes,changed=changed,sources=log,batch=data.get('weeklyBatch'))
    if html is not None:
        event['scoreHistory']=hashlib.sha256(frozen_bytes).hexdigest()
    elif prev.get('scoreHistory'):
        event['scoreHistory']=prev['scoreHistory']
    if prev.get("judgment"):
        event.update(judgment=prev['judgment'],editions=prev['editions'])
    if analysis is not None:
        event['judgment']=book['entries'][-1]['hash']
        event['editions']=len(book['entries'])
    try:
        if old!=data:
            dataio.save_data(data)
        if dataio.load_data()!=data:
            raise ValueError('写入后回读不一致')
        if analysis is not None:
            atomic(history,judgments.encode(book).encode())
            atomic(report,json.dumps(analysis,ensure_ascii=False,indent=2,allow_nan=False).encode())
        if html is not None:
            atomic(BASE/frozen.NAME,frozen_bytes)
            atomic(DASHBOARD_HTML,html.encode())
        if edition:
            atomic(steo.CACHE,json.dumps(cache,ensure_ascii=False,allow_nan=False).encode())
        atomic(current,json.dumps(event,ensure_ascii=False,indent=2).encode())
    except Exception:
        for path,raw in saved.items():
            if raw is not None:
                atomic(path,raw)
            elif path.exists():
                path.unlink()
        raise
    write_log(event)


def diff_periods(before,after):
    return dict(added=sorted(d for d,v in after.items() if v is not None and before.get(d) is None),
                revised=sorted(d for d,v in after.items() if v is not None and before.get(d) is not None and before[d]!=v),
                removed=sorted(d for d,v in before.items() if v is not None and after.get(d) is None))
