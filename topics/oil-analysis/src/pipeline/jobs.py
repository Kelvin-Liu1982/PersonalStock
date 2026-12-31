"""Source adapters. Runs exclusively in a disposable workspace."""
import datetime as dt
import json
import os
import subprocess
import sys
from copy import deepcopy

from src import dataio
from src.fetch.demand import refinery
from src.fetch.supply import us_spr
from src.common.progress import emit
from src.pipeline import build_dataset as b, governance as g, weekly, schedule as s


def parse_files(changes):
    for name in changes:
        if name not in s.POL['inputs']:
            continue
        module,pattern,*args=s.POL['inputs'][name]
        if pattern and not any((s.ROOT/'data/raw'/name).glob(pattern)):
            continue
        if module=='china':
            if not refinery.load_cn_import_xlsx() or not refinery.load_cn_proc_xlsx():
                raise ValueError('中国进出口或加工文件无法解析')
            obj=b.load_processed('refinery.json')
            obj.update({k:v for k,v in refinery.build({}).items() if k.startswith('cn')})
            g.atomic(s.ROOT/'data/processed/refinery.json',json.dumps(obj,ensure_ascii=False).encode())
        else:
            subprocess.run([sys.executable,'-m',module,*args],check=True,timeout=180,
                           env={**os.environ,'OIL_LOCAL_ONLY':'1'})


def collect(k,target,data,now,log,force=False,*,wpsr=None):
    if k=='weekly':
        w=weekly.collect(data,s.stamp(now),force,wpsr=wpsr)
        log.update(w)
        if w.get('brent')!='same_batch' or 'retryMonthly' in w:
            monthly=weekly.fetch(log,'brentMonthly',b.prices.fetch_brent_monthly,{})
            b.brent_months.reconcile(data,monthly)
            if not monthly or data['meta']['brentMonthly']['pending']:
                batch=data['weeklyBatch']
                batch.setdefault('retry',[]).append('brentMonthly')
                batch['complete']=False
        batch=data['weeklyBatch']
        unavailable=[weekly.eia_weekly.NAMES[key] for key in weekly.WEEKLY if w.get(key) in ('cache','missing')]
        if unavailable:
            emit('EIA 周报','本次未取得响应或有效观测 · '+'、'.join(unavailable),'WARN')
        if batch['period']<target:
            emit('EIA 周报',f"尚未取得目标期 {target} · 当前 {batch['period']}",'WARN')
        if 'wpsr' in w or len(unavailable)==len(weekly.WEEKLY):
            return '失败'
        if unavailable:
            return '待补齐'
        if batch['period']<target:
            return '待发布'
        if not batch['complete']:
            return '待补齐'
    elif k=='steo':
        source=b._offline_supply(log)
        if log.get('steo')!='received':
            return '失败'
        g.merge_offline(data,{k:v for k,v in source.items() if k.startswith('steo')},log)
        if log.get('steoMonths')=='cache' or (data.get('steoForecastStart') or '')<target:
            return '待发布'
    elif k in ('opec','spare','refinery','spr'):
        axis,key={'opec':('opecYears','opec'),'spare':('opecSpareMonths','opecSpare'),
                  'refinery':('usUtilMonths','usUtil'),'spr':('usSprMonths','usSpr')}[k]
        if k=='spare':
            days,vals=b.opec_spare.fetch(allow_cache=False)
        elif k=='opec':
            days,vals=b.opec_annual.fetch()
        elif k=='refinery':
            days,vals=refinery.month_avg(refinery.fetch_eia())
        else:
            days,vals=us_spr.fetch_eia_monthly()
        if not days or not vals:
            return '失败'
        if data.get(axis) and days[-1]<data[axis][-1]:
            return '待发布'
        g.check_axis(axis,days,{key:vals})
        merged=dict(zip(data.get(axis,[]),data.get(key,[])))
        merged.update({d:v for d,v in zip(days,vals) if v is not None})
        if not merged or max(merged)<days[-1]:
            return '待补齐'
        data[axis]=sorted(merged)
        data[key]=[merged[d] for d in data[axis]]
        if k=='opec' and int(days[-1])<int(target)-1:
            return '待发布'
        if k in ('refinery','spr') and days[-1]<s.month(dt.date.fromisoformat(target+'-01'),1):
            return '待发布'
    elif k=='local':
        # Only take the families corresponding to files that were actually edited.
        families={'rig_count':('rig',),'opec_momr':('oecd',),'eia_steo':('eiaSteoPrice','eiaSteoBrent'),
                  'pmi_manufacturing.xlsx':('pmi',),'cn_crude_import and processing.xlsx':('cn',)}
        for src in (b._offline_supply(log,online=False),b._offline_demand()):
            if target:
                prefixes=tuple(prefix for name in target for prefix in families.get(name,()))
                src={key:value for key,value in src.items() if key.startswith(prefixes)}
            g.merge_offline(data,src,log)


def record(old,k,target,status,now):
    previous=old.get(k,{})
    bad=status in ('失败','待发布','待补齐')
    failures=(previous.get('failures',0) if target==previous.get('target') else 0)+1 if bad else 0
    result=dict(target=target,state=status,checked=s.stamp(now),failures=failures,
                success=previous.get('success') if bad else s.stamp(now))
    if bad and failures<s.CFG['maxFailures']:
        times=s.CFG['retryMinutes']
        result['retryAt']=s.stamp(now+dt.timedelta(minutes=times[min(failures-1,len(times)-1)]))
    return result


def execute(plan,state,now,force=False):
    tasks=plan['tasks']
    if 'local' in tasks:
        parse_files(plan['changes'])
    data=dataio.load_data()
    start=deepcopy(data)
    g.load_releases(data)
    log={}
    results=state.setdefault('tasks',{})
    for i,(k,target) in enumerate(tasks.items(),1):
        label=s.LABEL.get(k,k)
        emit(label,f'任务 {i}/{len(tasks)} · 目标 {target}')
        before=deepcopy(data)
        try:
            request=target
            if k=='local':
                request=[] if 'processed' in plan['changes'] else plan['changes']
            status=collect(k,request,data,now,log,force)
        except (OSError,TimeoutError,ConnectionError) as exc:
            data=before
            status='失败'
            log[k]=type(exc).__name__
        if status in ('失败','待发布') and k!='weekly':
            data=before
        if status is None:
            status='已更新' if before!=data else '无变化'
            if k=='weekly' and before.get('weeklyBatch',{}).get('period')==data['weeklyBatch']['period']:
                status='已修订' if before['eiaWeekly']!=data['eiaWeekly'] or any(v=='revised' for v in log.values()) else (
                    '无变化' if weekly.originals(before)==weekly.originals(data) else '已更新')
        if results.get(k,{}).get('failures') and status in ('已更新','无变化','已修订'):
            status='已恢复'
        results[k]=record(results,k,target,status,now)
        emit(label,status,'ERROR' if status=='失败' else 'WARN' if results[k]['failures'] else 'INFO')
    if data!=start:
        emit('分析','计算行情、五维评分及历史研判')
        b.derive_market(data)
        g.publish(data,'dataset',log,s.stamp(now))
    return log
