"""Pure planning. Calendar times are prompts to poll, never evidence of publication."""
import datetime as dt
import hashlib
import json
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[2]
OPS=ROOT/'data/operations'
STATE=OPS/'state.json'


def read(path, default=None):
    return json.loads(path.read_text(encoding='utf8')) if path.exists() else default


def config(name):
    return read(ROOT/'config'/(name+'.json'))


CFG=config('schedule')
CAL=config('release_calendar')
POL=config('update_policy')
ZONE=ZoneInfo(CFG['zone'])
ET=ZoneInfo(CFG['weekly']['zone'])
DAY=dt.timedelta(days=1)
LABEL={'weekly':'EIA 周批次','steo':'EIA STEO 月报',
       'opec':'OPEC 年产量','local':'本地报告','render':'数据与规则'}


def stamp(t):
    return t.isoformat(timespec='seconds')


def at(day,hm,zone=ZONE):
    return dt.datetime.combine(day,dt.time.fromisoformat(hm),zone)


def release(wed):
    override=CAL['wpsr'].get(wed.isoformat())
    t=dt.datetime.fromisoformat(override) if override else at(wed,CFG['weekly']['time'],ET)
    if t.tzinfo is None:
        t=t.replace(tzinfo=ET)
    return t.astimezone(ZONE)


def windows(now):
    d=now.astimezone(ET).date()
    wed=d-DAY*((d.weekday()-2)%7)
    events=[]
    for offset in (-14,-7,0,7):
        w=wed+DAY*offset
        start=release(w)
        slots=[start+dt.timedelta(minutes=n) for n in CFG['weekly']['offsetMinutes']]
        slots.extend(at(start.date()+DAY*i,hm) for i in range(1,9) for hm in CFG['weekly']['followUp'])
        events.append(((w-5*DAY).isoformat(),start,sorted(slots)))
    return events


def month(d,n=0):
    y,m=divmod(d.year*12+d.month-1-n,12)
    return f'{y:04}-{m+1:02}'


def fingerprints(root=ROOT):
    def signature(files):
        h=hashlib.sha256()
        for f in sorted(files):
            if f.is_file() and not f.name.startswith(('~$','.')):
                h.update(str(f.relative_to(root)).encode())
                h.update(hashlib.sha256(f.read_bytes()).digest())
        return h.hexdigest()
    inputs={}
    for name,(_,pattern,*_) in POL['inputs'].items():
        p=root/'data/raw'/name
        inputs[name]=signature(p.glob(pattern) if pattern else [p])
    # API output, never an input of the local file parser.
    inputs['processed']=signature(f for f in (root/'data/processed').glob('*.json')
                                  if f.name!='steo_monthly.json')
    inputs['dataset']=signature([*(root/'data/dataset').glob('*.json'),root/'data/governance/releases.json'])
    inputs['rules']=signature([*(root/'config').glob('*.json'),*(root/'annual-outlook/data').glob('*.json'),*(root/'src/pipeline/templates').glob('*'),*(root/'src/score').rglob('*.js'),
                               root/'src/pipeline/judgments.py',root/'src/pipeline/build_html.py'])
    return inputs


def due_monthly(k,d):
    annual=k in CFG['annual']
    for i in range(2):
        period=str(d.year-i) if annual else month(d,i)
        date=(period+f"-{CFG['annual'][k]:02}-01" if annual else period+f"-{CFG['monthly'][k]:02}")
        proposed=CAL.get(k,{}).get(period,date)
        if dt.date.fromisoformat(proposed)<=d:
            return period,proposed


def reminders(data,now):
    d=now.date()
    out=[]
    for key,(name,day,lag,*limits) in POL['manual'].items():
        for i in range(14):
            p=month(d,i)
            if limits and int(p[-2:]) not in limits[0]:
                continue
            date=CAL.get(key,{}).get(p,p+f"-{day:02}")
            if date<=d.isoformat():
                target=month(d,i+lag)
                if (data.get(key) or [''])[-1]<target:
                    out.append(name+' 待核对 '+target)
                break
    year=d.year+(d.month==12)
    if year not in CAL['verifiedYears']:
        out.append(f'{year} 发布日历待核对，未确认窗口按预计时间检查')
    if d.month>=7:
        for name,prefix in [('IEA Oil','ieaOutlook'),('OPEC WOO','opecWoo')]:
            if prefix+str(d.year) not in data and not (prefix=='opecWoo' and d.year==2026 and 'opecWooDemand' in data):
                out.append(name+' 年报待核对')
        if str(d.year) not in str(data.get('eiaAeoMeta',POL.get('aeoEdition',''))):
            out.append('EIA AEO 年报待核对')
    return out


def plan(data,state,now,files,mode='update',scope=''):
    now=now.astimezone(ZONE)
    old=state.get('tasks',{})
    changes=[k for k,v in files.items() if state.get('fingerprints',{}).get(k)!=v]
    tasks={}
    future=[]
    slots=windows(now)
    period,start,checks=[r for r in slots if r[2][0]<=now][-1]
    future.extend(t[0] for _,_,t in slots if t[0]>now)
    batch=data.get('weeklyBatch',{})
    date=now.date() if now>=at(now.date(),CFG['daily']) else now.date()-DAY
    future.append(at(date+DAY,CFG['daily']))
    def add(key,target,due):
        last=old.get(key,{})
        failed=last.get('state') in ('失败','待补齐','待发布')
        if mode=='retry':
            due=failed or (key=='weekly' and bool(batch.get('retry') or batch.get('missing')))
        elif failed and not (mode=='update' and scope=='monthly') and last.get('target')==target and key!='weekly' and not (key=='local' and changes):
            due=bool(last.get('retryAt') and last['retryAt']<=stamp(now))
            if key=='steo' and last.get('state')=='待发布' and not last.get('retryAt'):
                due=last.get('checked','')<stamp(at(date,CFG['daily']))
            if last.get('retryAt') and not due:
                future.append(dt.datetime.fromisoformat(last['retryAt']))
        if due and (not scope or key==scope or (scope=='monthly' and key in CFG['monthly'])):
            tasks[key]=target
    pending=(batch.get('period','')<period or not batch.get('complete') or old.get('weekly',{}).get('state')=='失败')
    last=old.get('weekly',{})
    if pending and (last.get('target')!=period or last.get('failures',0)<CFG['maxFailures']):
        future.extend(t for t in checks if t>now)
    due=pending and last.get('checked','')<stamp(max(t for t in checks if t<=now))
    if last.get('target')==period and last.get('failures',0)>=CFG['maxFailures']:
        due=False
    if last.get('target')!=period and pending:
        due=True
    add('weekly',period,due or (mode!='check' and scope=='weekly'))
    for k in [*CFG['monthly'],*CFG['annual']]:
        target,_=due_monthly(k,date)
        add(k,target,old.get(k,{}).get('target')!=target or (mode!='check' and scope=='monthly'))
    add('local','files',any(k not in ('rules','dataset') and files[k]!=hashlib.sha256().hexdigest() for k in changes))
    add('render','snapshot',bool(set(changes)&{'rules','dataset'}))
    return dict(tasks=tasks,changes=changes,expected=period,release=stamp(start),next=stamp(min(future)),
                reminders=reminders(data,now),overdue=pending and (now-start).total_seconds()>=3600*CFG['weekly']['alertHours'])


def inventory(rows,state):
    """Map catalog entries to the actual collector. Manual rows never inherit successful API status."""
    for cadence,name,grain,coverage,_,_,_,key,_ in rows:
        if cadence=='周度' or key=='brentMonthly':
            source='weekly'
        elif key.startswith('steo') or key=='opecSpare':
            source='steo'
        elif key=='opec':
            source='opec'
        elif key.startswith(('rig','pmi','cn','eiaSteoBrent','eiaAeo','ieaOutlook','oecd')) or key in ('brent','wti'):
            source='local'
        else:
            source='manual'
        mode={'local':'半自动','manual':'手工'}.get(source,'自动')
        t=state.get('tasks',{}).get(source,{})
        def short(k):
            return (t.get(k) or '—')[:16].replace('T',' ')
        status=t.get('state','按报告核对' if source=='manual' else '尚未检查')
        if source=='weekly' and grain=='日度':
            k=key.split(' / ')[-1].split('.')[-1]
            raw=state.get('daily',{}).get(k)
            status={'advanced':'已更新','received':'已收录','revised':'已修订','unchanged':'无变化',
                    'missing':'缺失','cache':'使用缓存','pending':'待补齐','same_batch':'本批已检查'}.get(raw,status)
        yield (name,mode,LABEL.get(source,'手工维护'),coverage,short('checked'),short('success'),status,
               t.get('failures',0),short('retryAt') if t.get('retryAt') else '按发布窗口' if mode=='自动' else '待新文件或录入')
