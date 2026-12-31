"""Interactive WPSR refresh. Only a validated stage can replace the published files."""
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from src import dataio
from src.pipeline import governance as g, jobs, operations as op, schedule as s, transaction as tx, weekly as w

RESULT = s.OPS/'manual.json'
PENDING = s.ROOT/'.weekly-pending.json'
DAY = dt.timedelta(days=1)


class Hold(Exception):
    """No publishable batch yet."""


def weeks(start, end):
    first, last = map(dt.date.fromisoformat, (start, end))
    if (last-first).days % 7:
        raise Hold('EIA 周报日期与原周轴不一致')
    return [(first+i*DAY).isoformat() for i in range(7,(last-first).days+1,7)]


def coverage(data):
    sources = w.originals(data)
    sources['brentCot'] = data.get('brentCotMeta',{}).get('records',{})
    return {k:dict(last=max(v,default=None), count=len(v)) for k,v in sources.items()}


CACHE = s.ROOT/'.weekly-eia.json'
NAMES = w.eia_weekly.NAMES


def recent(start,today):
    # Reuse only this day's uncommitted responses for the same published base.
    cache=s.read(CACHE,{})
    saved=cache.get('raw',{}) if (cache.get('start'),cache.get('today'))==(start,today) else {}
    raw={k:{d:v for d,v in w.clean(saved.get(k,{}),today).items() if d>start} for k in w.WEEKLY}
    window=max(8,(dt.date.fromisoformat(today)-dt.date.fromisoformat(start)).days//7+2)
    need=list(w.WEEKLY)
    for i in range(4):
        op.save(s.ROOT/'.progress',dict(phase=f'EIA 第 {i+1} 轮 · 核对 {len(need)} 项'))
        incoming=w.eia_weekly.fetch(length=window+i,keys=need,attempts=1)
        for k in need:
            raw[k].update(w.clean(incoming.get(k,{}),today))
        latest=max([start]+[max(v) for v in raw.values() if v])
        required=weeks(start,latest) or [start]
        need=[k for k in w.WEEKLY if any(d not in raw[k] for d in required)]
        if not need:
            return raw
    op.save(CACHE,dict(start=start,today=today,raw=raw))
    details='、'.join(NAMES[k]+('（截至 '+max(raw[k])+'）' if raw[k] else '（未收到有效响应）') for k in need)
    raise Hold(f'EIA {latest} 待补齐：'+details+'。已保留原版，请稍后重试。')


def prepare(plan,state,now):
    before=dataio.load_data()
    start=before['weeklyBatch']['period']
    today=now.date().isoformat()
    raw=recent(start,today)
    period=max(max(v) for v in raw.values())
    if period<start:
        raise Hold('EIA 接口返回的周报早于已发布版本')
    dates=weeks(start,period)
    data=dataio.load_data()
    g.load_releases(data)
    for d in dates:
        release=data.get('releases',{}).get('wpsr',{}).get(d)
        if release and release>today:
            raise Hold('周报尚未到实际发布日期')
    gaps=[f'{d} {k}' for d in dates or [period] for k in w.WEEKLY if d not in raw[k]]
    if gaps:
        raise Hold('EIA 周报待补齐：'+'、'.join(gaps[:10]))
    pending=s.read(PENDING,{})
    if pending.get('base')==s.fingerprints()['dataset'] and pending.get('period')==period:
        data=pending['data']
    log={}
    op.save(s.ROOT/'.progress',{'phase':'采集周度与日度数据' if dates else '核对同一期修订'})
    jobs.collect('weekly',period,data,now,log,wpsr=raw)
    batch=data['weeklyBatch']
    retry=list(batch.get('retry',[]))
    # A fresh tail alone does not prove that intervening weeks were covered.
    originals=w.originals(data)
    originals['brentCot']=data.get('brentCotMeta',{}).get('records',{})
    for d in dates:
        for k,v in originals.items():
            edge=dt.date.fromisoformat(d)
            if not any((edge-i*DAY).isoformat() in v for i in range(7)):
                # Retail releases can fall on the Monday after the observation week.
                if k=='gas' and any((edge+i*DAY).isoformat() in v for i in range(1,5)):
                    continue
                if k not in retry:
                    retry.append(k)
    if retry or not batch['complete']:
        batch.update(retry=retry,complete=False)
        op.save(PENDING,dict(base=s.fingerprints()['dataset'],period=period,data=data))
        raise Hold('来源待补采：'+'、'.join(retry+batch['missing']))
    changed=data!=before
    status='已更新' if dates else '已修订' if changed else '无变化'
    plan['tasks'].clear()
    plan['tasks']['weekly']=period
    state.setdefault('tasks',{})['weekly']=jobs.record(state['tasks'],'weekly',period,status,now)
    op.save(s.ROOT/'.progress',{'phase':'计算风险评分与八模块分析'})
    due=s.plan(data,state,now,s.fingerprints(),scope='monthly')['tasks']
    if 'steo' in due:
        target=due['steo']
        plan['tasks']['steo']=target
        op.save(s.ROOT/'.progress',{'phase':'核对 EIA STEO 月报'})
        prior=data.get('steoForecastStart')
        status=jobs.collect('steo',target,data,now,log)
        status=status or ('无变化' if prior==data.get('steoForecastStart') else '已更新')
        state['tasks']['steo']=jobs.record(state['tasks'],'steo',target,status,now)
    if data!=before:
        jobs.b.derive_market(data)
        g.publish(data,'dataset',log,s.stamp(now))
    return log


def staged():
    if not (s.ROOT/'.manual-stage').is_file():
        raise RuntimeError('requires isolated stage')
    try:
        op.worker('manual',['--weekly'],manual=prepare)
    except Hold as exc:
        op.save(s.ROOT/'.hold',dict(message=str(exc)))
        return
    op.save(s.ROOT/'.progress',{'phase':'验证评分冻结与研判回放'})
    op.validate()
    for script in ('verify_risk.js','check_eia_series.js','verify_research.js'):
        subprocess.run(['node','tools/'+script],check=True,
                       env=dict(os.environ,OIL_TEST_PYTHON=sys.executable))


def verify_stage(dest, old, history, points):
    result=s.read(dest/'output/oil_update.json')
    report=s.read(dest/'output/oil_analysis.json')
    entries=s.read(dest/'data/governance/judgments.json')['entries']
    frozen=g.frozen.read(dest/'data/governance')['points']
    if any(frozen.get(k)!=v for k,v in points.items()) or entries[:len(history)]!=history:
        raise ValueError('历史档案发生变化')
    if (len(report['modules'])!=8 or report['issues'] or report['batch']!=result['period']
        or report['asOf']!=result['asOf'] or len(entries)!=result['edition']
        or result['period']<old['period'] or result['asOf']<old['asOf']
        or (result['period']>old['period'] and len(entries)!=len(history)+1)):
        raise ValueError('发布结果不一致')
    return result


def refresh(progress=lambda phase:None):
    started=dt.datetime.now(s.ZONE)
    def finish(status,message,**detail):
        now=dt.datetime.now(s.ZONE)
        result=dict(status=status,message=message,at=s.stamp(now),elapsed=round((now-started).total_seconds()),**detail)
        op.save(RESULT,result)
        return result
    try:
        with tx.lock(s.ROOT):
            tx.recover(s.ROOT)
            progress('检查 EIA 最新周报')
            before=s.fingerprints()
            old=s.read(op.OUT/'oil_update.json')
            history=s.read(g.BASE/'judgments.json')['entries']
            points=g.score_history()['points']
            initial=coverage(dataio.load_data())
            with tempfile.TemporaryDirectory(prefix='oil-week-') as folder:
                dest=Path(folder)
                tx.stage(s.ROOT,dest)
                (dest/'.manual-stage').touch()
                if CACHE.exists():
                    shutil.copy2(CACHE,dest/CACHE.name)
                if PENDING.exists():
                    shutil.copy2(PENDING,dest/PENDING.name)
                with (dest/'.log').open('wb') as log:
                    with subprocess.Popen([sys.executable,'-m','src.pipeline.manual'],cwd=dest,
                                          stdout=log,stderr=log) as child:
                        phase=''
                        while child.poll() is None:
                            if (dt.datetime.now(s.ZONE)-started).total_seconds()>s.CFG['workerTimeout']:
                                child.kill()
                                raise TimeoutError()
                            current=s.read(dest/'.progress',{}).get('phase')
                            if current and phase!=current:
                                phase=current
                                progress(phase)
                            try:
                                child.wait(timeout=.5)
                            except subprocess.TimeoutExpired:
                                pass
                if child.returncode:
                    import re
                    errors=re.findall(r'^(\w+(?:Error|Exception)):',(dest/'.log').read_text(errors='replace'),re.M)
                    return finish('failed','更新未通过，保留原版本 · '+(errors[-1] if errors else 'WorkerError'))
                if s.fingerprints()!=before:
                    raise ValueError('inputs changed')
                hold=s.read(dest/'.hold')
                if hold:
                    if (dest/CACHE.name).exists():
                        g.atomic(CACHE,(dest/CACHE.name).read_bytes())
                    cache=dest/PENDING.name
                    if cache.exists():
                        g.atomic(PENDING,cache.read_bytes())
                    return finish('pending',hold['message'],period=old['period'])
                result=verify_stage(dest,old,history,points)
                progress('发布已验证的看板')
                tx.commit(s.ROOT,dest)
                CACHE.unlink(missing_ok=True)
                PENDING.unlink(missing_ok=True)
                end=coverage(dataio.load_data())
                for k,v in end.items():
                    v['added']=v['count']-initial[k]['count']
                periods=weeks(old['period'],result['period'])
                label=result['tasks']['weekly']['state']
                message='更新完成' if periods else '同一期已修订' if label=='已修订' else '暂无新一期'
                if 'steo' in result.get('executed',[]):
                    message+=' · STEO 月报'+result['tasks']['steo']['state']
                return finish('success',message,
                              previous=old['period'],previousAsOf=old['asOf'],weeks=periods,
                              coverage=end,weekly=list(w.WEEKLY),daily=list(w.DAILY),
                              **{k:result[k] for k in ('period','asOf','score','revisionCount','edition','validation','version')})
    except BlockingIOError:
        return dict(status='busy',message='已有更新任务运行')
    except Exception as exc:
        return finish('failed','更新未完成 · '+type(exc).__name__)


if __name__=='__main__':
    staged()
