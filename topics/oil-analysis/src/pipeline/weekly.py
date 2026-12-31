"""EIA release batches. Persist originals independently of the display calendar."""
from datetime import date, timedelta
from math import isfinite

import time
from src.common.progress import emit
from src import config
from src.common.series import align
from src.fetch import prices
from src.fetch.geo import ovx, brent_term, cftc_cot
from src.fetch.macro import fred_macro
from src.fetch.supply import eia_weekly

DAILY = ('brent','wti','dxy','dff','dgs10','ovx','brentTerm')
WEEKLY = tuple(eia_weekly.EIA_SERIES)
MACRO = ('dxy','dff','dgs10')


def clean(series, today):
    return {d:v for d,v in (series or {}).items() if v is not None and isfinite(v)
            and date.fromisoformat(d).isoformat()==d and d<=today}


def originals(data):
    stored = data.get('nativeDaily', {})
    result = {}
    for k in (*DAILY, 'gas'):
        if k in MACRO:
            result[k] = data.get('macroNative',{}).get(k,{}).get('values',{})
        elif k in stored:
            result[k] = stored[k]
        else:
            obs = data.get('geoObservations',{}).get(k, data.get('meta',{}).get('observations',{}).get(k,[]))
            if k=='brentTerm':
                obs = data.get('brentTermMeta',{}).get('records',{})
            days = set(obs)
            result[k] = {d:v for d,v in zip(data.get('dates',[]),data.get(k,[]))
                         if d in days and v is not None}
    return result


LABELS={'wpsr':'EIA 周报','prices':'Brent、WTI 和汽油零售价','macro':'FRED 宏观数据',
        'term':'Brent 期限结构','cot':'CFTC 持仓','ovx':'OVX','brentMonthly':'Brent 月均价',
        'dxy':'广义美元指数','dgs10':'十年期美债收益率','dff':'联邦基金利率',
        'brent':'Brent','wti':'WTI','gas':'汽油零售价','brentTerm':'Brent 期限结构'}


def fetch(log, key, fn, default):
    name=LABELS.get(key,key)
    start=time.monotonic()
    emit(name,'开始采集')
    try:
        result=fn()
        emit(name,f'请求结束 · {time.monotonic()-start:.1f}s')
        return result
    except Exception as exc:
        emit(name,type(exc).__name__,'ERROR')
        log[key] = 'error:'+type(exc).__name__
        return default


def collect(data, stamp, force=False, *, wpsr=None):
    today = stamp[:10]
    previous = data.get('weeklyBatch',{})
    log = {}
    raw = fetch(log,'wpsr',eia_weekly.fetch,{}) if wpsr is None else wpsr
    old_axis = data.get('eiaDates',[])
    weekly = {}
    for k in WEEKLY:
        old = {d:v for d,v in zip(old_axis,data.get('eiaWeekly',{}).get(k,[])) if v is not None}
        fresh = clean(raw.get(k),today)
        scale = 1000 if k in eia_weekly.MILLION_UNITS else 1
        weekly[k] = {**old, **{d:v/scale for d,v in fresh.items()}}
        log[k] = ('advanced' if max(fresh)>max(old,default='') else
                  'revised' if weekly[k]!=old else 'unchanged') if fresh else 'cache' if old else 'missing'
    axis = sorted(set().union(*weekly.values()))
    if not axis:
        raise ValueError('没有可用 EIA 周报')
    period = axis[-1]
    available = data.get('releases',{}).get('wpsr',{}).get(period)
    if available and available>today:
        raise ValueError('EIA 期次尚未发布')
    missing = [k for k in WEEKLY if period not in weekly[k]]
    for k in missing:
        log[k]='pending'
    # Presence of an actual new WPSR observation triggers collection, not a guessed weekday.
    new = not previous.get('period') or period>previous['period']
    run = force or previous.get('retry') or (new and any(period in raw.get(k,{}) for k in WEEKLY))
    emit('EIA 周报',f'当前周轴 {period} · '+('采集关联来源' if run else '同一期，复用日度观测'))
    if missing:
        emit('EIA 周报','缺少 '+ '、'.join(eia_weekly.NAMES[k] for k in missing),'WARN')
    if not run and not data.get('dates'):
        raise ValueError('缺少行情，无法建立批次')
    daily = originals(data)
    failed = []
    if run:
        retry = set(previous.get('retry') or ())
        full = new or force
        prices_due = full or bool(retry.intersection(('brent','wti','gas')))
        macro_due = full or bool(retry.intersection(MACRO))
        due = set((*DAILY,'gas','brentCot')) if full else retry.copy()
        if 'brentMonthly' in retry:
            log['retryMonthly']='pending'
        if prices_due:
            due.update(('brent','wti','gas'))
        if macro_due:
            due.update(MACRO)
        quotes = fetch(log,'prices',prices.fetch,{}) if prices_due else {}
        macro = fetch(log,'macro',lambda:fred_macro.fetch_native(previous=data.get('macroNative')), {}) if macro_due else {}
        term,meta = fetch(log,'term',brent_term.fetch_with_status,({},{})) if 'brentTerm' in due else ({},{})
        incoming = {**quotes,'ovx':fetch(log,'ovx',ovx.fetch,{}) if 'ovx' in due else {},'brentTerm':term}
        for k in MACRO:
            incoming[k] = macro.get(k,{}).get('values',{})
        for k in (*DAILY,'gas'):
            if k not in due:
                log[k]='same_batch'
                continue
            series = clean(incoming.get(k),today)
            old = daily[k]
            cached = k in MACRO and macro.get(k,{}).get('cached')
            if not series or cached or max(series)<max(old,default=''):
                failed.append(k)
                log[k] = 'cache' if old else 'missing'
            else:
                edge=max(old,default='')
                bound=(date.fromisoformat(period)-timedelta(days=6 if k=='gas' else 3)).isoformat()
                if max(series)<bound:
                    log[k]='pending'
                    failed.append(k)
                else:
                    log[k]='advanced' if max(series)>edge else 'unchanged' if {**old,**series}==old else 'revised'
            label={'unchanged':'无变化','revised':'已修订','advanced':'已更新','pending':'期次滞后',
                   'cache':'沿用缓存','missing':'无有效数据'}[log[k]]
            emit(LABELS[k],f'{label} · 来源截至 {max(series,default="—")}','WARN' if k in failed else 'INFO')
            # A stale response must not overwrite retained observations on its overlapping dates.
            daily[k] = {**series, **old} if k in failed else {**old, **series}
            if k in MACRO:
                data.setdefault('macroNative',{})[k] = {
                    **data['macroNative'].get(k,{}),**macro.get(k,{}),
                    'cached':k in failed,'values':daily[k]}
        if not daily['brent'] or not daily['wti']:
            raise ValueError('缺少原生油价')
        end = max(daily['brent'])
        cot,cm = fetch(log,'cot',lambda:cftc_cot.fetch_with_status(end,data.get('brentCotMeta')),({},{})) if 'brentCot' in due else ({},{})
        cot_stale=not cot or cm.get('fallback') or max(cot)<(date.fromisoformat(period)-timedelta(days=6)).isoformat()
        for key,status in [('brentCotMeta',cm),('brentTermMeta',meta)]:
            if (key=='brentCotMeta' and cot_stale) or (key=='brentTermMeta' and 'brentTerm' in failed):
                continue
            old = data.get(key,{})
            records = {**old.get('records',{}), **(status.get('records') or {})}
            data[key] = {**old,**status,'records':dict(sorted(records.items()))}
        old_gas = dict(zip(data.get('dates',[]),data.get('gas',[])))
        # Old snapshots did not store original retail price dates. Never infer them from flat prices.
        gas = {d:v for d,v in old_gas.items() if d<min(daily['gas'],default='9999') and v is not None}
        dates = sorted(d for d in set(data.get('dates',[])).union(*daily.values()) if config.START_DATE<=d<=end)
        data['dates']=dates
        for k,series in daily.items():
            data[k]=align({d:v for d,v in ({**gas,**series} if k=='gas' else series).items() if config.START_DATE<=d<=end},dates)
        data['nativeDaily']={k:v for k,v in daily.items() if k not in MACRO}
        data['brentCot']=align({d:t['net'] for d,t in data.get('brentCotMeta',{}).get('records',{}).items()},dates)
        if 'brentCot' in due:
            emit('CFTC 持仓','未取得有效新报告，保留历史记录' if cot_stale else f'截至 {max(cot)}',
                 'WARN' if cot_stale else 'INFO')
        if 'brentCot' in due and cot_stale:
            failed.append('brentCot')
        log['brentCot']='same_batch' if 'brentCot' not in due else 'cache' if 'brentCot' in failed else 'received'
        data['geoObservations']={k:sorted(d for d in daily[k] if config.START_DATE<=d<=end) for k in ('brent','wti','ovx')}
        data['kpis']={'latest_date':end,'n':len(dates)}
        data.setdefault('meta',{})['built']=today
        previous={'period':period,'collectedAt':stamp,'retry':failed,
                  'daily':{k:previous.get('daily',{}).get(k,log[k]) if log[k]=='same_batch' else log[k] for k in DAILY}}
    else:
        log.update({k:'same_batch' for k in DAILY})
    data['weeklyBatch']={**previous,'missing':missing,'published':available,
                         'complete':not missing and not previous.get('retry') and previous.get('period')==period}
    weekly['gross']={d:v+weekly['spr'][d] for d,v in weekly['total'].items() if d in weekly['spr']}
    data['eiaDates']=axis
    data['eiaWeekly']={k:[v.get(d) for d in axis] for k,v in weekly.items()}
    data['eia']={k:align(v,data['dates']) for k,v in weekly.items()}
    data['gasSupplied']=data['eia']['gasSupplied']
    if not any(weekly['gasSupplied'].values()):
        data['gasSupplied']=eia_weekly.fetch_gas_supplied(data['eia'],data['dates'])
    return log


def clip_axis(data):
    """Repair inherited display axes while preserving off-axis source observations."""
    end=data['kpis']['latest_date']
    dates=data['dates']
    keep=[i for i,d in enumerate(dates) if config.START_DATE<=d<=end]
    if not keep or dates[keep[-1]]!=end:
        raise ValueError('行情日期轴与 Brent 截止日不一致')
    if len(keep)!=len(dates):
        daily=originals(data)
        data['nativeDaily']={k:v for k,v in daily.items() if k not in MACRO}
        for k in (*DAILY,'gas','gasSupplied','brentCot'):
            if k in data:
                data[k]=[data[k][i] for i in keep]
        data['eia']={k:[v[i] for i in keep] for k,v in data.get('eia',{}).items()}
        data['dates']=[dates[i] for i in keep]
    for k,observations in data.get('geoObservations',{}).items():
        data['geoObservations'][k]=[d for d in observations if config.START_DATE<=d<=end]
    data['kpis']['n']=len(keep)
