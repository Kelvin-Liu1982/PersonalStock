"""Manual entry points and scheduled runs share the same publication boundary."""
import datetime as dt
from html import escape
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

from src import dataio, config
from src.common.progress import emit, Reporter, stream, LOG
from src.pipeline import governance as g, schedule as s, transaction as tx, judgments

ROOT=s.ROOT
OUT=ROOT/'output'
PAGE=OUT/'crude_oil_dashboard.html'
MARK='<!-- oil-operations -->'


def save(path,value):
    g.atomic(path,json.dumps(value,ensure_ascii=False,indent=2,allow_nan=False).encode())


def validate():
    data=dataio.load_data()
    g.verify(data,published=True)
    for lib in ('chart.umd.min.js','echarts.min.js'):
        path=OUT/'vendor'/lib
        if not path.exists() or path.stat().st_size<1000:
            raise ValueError('本地图表依赖缺失')
    page=PAGE.read_text()
    snapshot=json.JSONDecoder().raw_decode(page.split('const SNAPSHOT = ',1)[1])[0]
    current=s.read(g.BASE/'current.json')
    report=s.read(OUT/'oil_analysis.json')
    book=s.read(g.BASE/'judgments.json')
    inline=json.loads(page.split('id="oilArchive">',1)[1].split('</script>',1)[0])
    rows={k+'/'+t['id']:t for k,v in report['modules'].items() for t in v}
    if snapshot!=data or g.restore(current['version'])!=data or report['asOf']!=data['kpis']['latest_date']:
        raise ValueError('数据与页面时点不一致')
    if inline!=book or judgments.replay(book)!=rows or current['judgment']!=book['entries'][-1]['hash'] or report['issues']:
        raise ValueError('历史研判回放不一致')
    if any(key and len(key)>8 and key in page for key in (config.FRED_KEY,config.EIA_KEY)):
        raise ValueError('页面凭证校验失败')
    if not (OUT/'oil_data_inventory.html').stat().st_size or page.count(MARK)!=2:
        raise ValueError('目录或状态栏缺失')


def panel(state):
    def fmt(t):
        return t[:16].replace('T',' ') if t else '—'
    cells=[]
    for key,t in state['tasks'].items():
        values=(s.LABEL[key],t['target'],fmt(t['checked']),fmt(t['success']),t['state'],t['failures'],fmt(t.get('retryAt')))
        cells.append('<tr>'+''.join('<td>'+escape(str(v))+'</td>' for v in values)+'</tr>')
    edition=state.get('steoEdition',{})
    detail=escape(edition.get('description',''))
    audit=state.get('steoAudit',{})
    link=''
    if audit.get('fingerprint')==edition.get('fingerprint') and audit.get('issue'):
        link='　·　EIA 官方批量包与月报底表核验　<a href="steo_validation.html">联网核验报告</a>'
    tips='　·　'.join(state['reminders']) or '暂无待维护事项'
    return f"""<details id="oilOps"><summary>更新与运行状态　<b>{state['status']}</b>
    <span>周报 {state['period']}　·　最近核验 {fmt(state['at'])}　·　待核对 {len(state['reminders'])} 项</span></summary>
    <div>行情截至 {state['asOf']}　　建议下次检查 {fmt(state['next'])}（北京时间）　　研判第 {state['edition']} 版　　<a href="oil_data_inventory.html">数据目录</a>　<a href="oil_update.json">运行报告</a></div>
    <table><thead><tr><th>来源</th><th>目标期</th><th>最近检查</th><th>最近成功</th><th>状态</th><th>连续异常</th><th>计划补查</th></tr></thead>
    <tbody>{''.join(cells) or '<tr><td colspan="7">尚无调度采集记录，当前仅核验本地快照。</td></tr>'}</tbody></table>
    <div>{detail}{link}</div><div>{escape(tips)}</div></details>"""


def sync_steo(data,raw,state):
    """Check the committed panels and rebuild a missing local mirror without fetching."""
    from src.fetch.supply import steo_monthly as steo
    if data.get('steoMonths'):
        try:
            cache=s.read(steo.CACHE,{})
        except json.JSONDecodeError:
            cache={}
        if not isinstance(cache,dict):
            cache={}
        supply=steo.assemble(steo.unpack(data))
        info=steo.snapshot(supply,cache.get('release'))
        if any(data[k]!=v for k,v in supply.items()):
            raise ValueError('STEO 分界或数据错位')
        if any(cache.get(k)!=v for k,v in info.items()):
            if raw.get('steoEdition'):
                raise ValueError('STEO 缓存发布不一致')
            info=steo.snapshot(supply)
            save(steo.CACHE,dict(info,retrieved=None))
        state['steoEdition']={k:v for k,v in info.items() if k!='data'}
        state['steoEdition']['description']=(
            f"已采用 STEO {info['issue']}（{info['basis']}） · 历史至 {supply['steoLastHistorical']} · "
            f"预测至 {supply['steoMonths'][-1]} · 原油产量 25 项、OPEC 剩余产能总量 1 项校验通过")


def worker(cmd,args,*,manual=None):
    import run
    from src.pipeline import jobs,build_html
    now=dt.datetime.now(s.ZONE)
    state=s.read(s.STATE,{})
    records=state.setdefault('tasks',{})
    legacy=records.pop('spare',None)
    if legacy and (legacy.get('failures') or legacy.get('target')!=records.get('steo',{}).get('target')):
        records.pop('steo',None)
    before=s.fingerprints()
    data=dataio.load_data()
    scope=args[0][2:] if args and args[0] in ('--weekly','--monthly') else ''
    plan=s.plan(data,state,now,before,cmd,scope)
    tasks=plan['tasks']
    previous=s.read(OUT/'oil_analysis.json',{})
    old=data
    raw={}
    if cmd in ('extract','all'):
        if run.cmd_extract():
            raise RuntimeError('原件解析失败')
        if cmd=='extract':
            return
        plan['changes']=['processed']
    if cmd=='html':
        tasks.clear()
    elif cmd in ('build','all','dataset'):
        tasks['weekly']=plan['expected']
        if cmd=='all':
            tasks['local']='files'
    if '--retry-week' in args:
        tasks['weekly']=plan['expected']
    if manual:
        raw=manual(plan,state,now)
    elif tasks:
        raw=jobs.execute(plan,state,now,'--retry-week' in args)
    data=dataio.load_data()
    changed=(data!=old or cmd in ('html','all','build','dataset') or
             bool(set(plan['changes'])&{'dataset','rules'}) or not previous or not PAGE.exists())
    if changed:
        emit('看板','生成八模块分析和 HTML')
        build_html.main()
        data=dataio.load_data()
    sync_steo(data,raw,state)
    after=s.fingerprints()
    seen=state.setdefault('fingerprints',{})
    for k,v in after.items():
        if k in ('dataset','rules') or 'local' in tasks or (cmd=='html' and k not in seen) or v!=before[k]:
            seen[k]=v
    report=s.read(OUT/'oil_analysis.json')
    head=s.read(g.BASE/'current.json')
    changes=[]
    for k,items in report['modules'].items():
        prior={x['id']:x for x in previous.get('modules',{}).get(k,[])}
        for x in items:
            a=prior.pop(x['id'],{})
            if a!=x:
                changes.append(dict(module=k,name=x['name'],before=a.get('label'),after=x['label']))
        changes.extend(dict(module=k,name=t['name'],before=t['label'],after=None) for t in prior.values())
    records=state.setdefault('tasks',{})
    if 'weekly' in tasks:
        state['daily']=data.get('weeklyBatch',{}).get('daily',{})
    pending=[k for k,t in records.items() if t['failures']]
    future=s.plan(data,state,now,after)
    tips=future['reminders']
    monthly=data['meta'].get('brentMonthly',{})
    tips.extend('Brent 月表与接口有差异 '+k for k in monthly.get('conflicts',{}))
    tips.extend('Brent 月均价待发布 '+k for k in monthly.get('pending',[]))
    if 'weekly' in pending:
        t=records['weekly']
        if t['failures']<s.CFG['maxFailures']:
            t['retryAt']=next((s.stamp(slot) for period,_,slots in s.windows(now) if period==t['target']
                               for slot in slots if slot>now),None)
        tips.extend('周报缺项 '+k for k in data['weeklyBatch'].get('missing',[]))
        tips.extend('来源待补 '+k for k in data['weeklyBatch'].get('retry',[]))
    if future['overdue']:
        tips.append('EIA 周报超过 48 小时未齐，请检查来源')
    for k in pending:
        if records[k]['failures']>=s.CFG['maxFailures']:
            tips.append(s.LABEL[k]+' 连续异常，请人工检查')
    if (now.date()-dt.date.fromisoformat(data['kpis']['latest_date'])).days>7:
        tips.append('行情已超过 7 天，请核验最近周批次')
    published=not previous or head['version']!=state.get('version') or bool(changes) or state.get('edition')!=head['editions']
    focus={k:[dict(name=x['name'],label=x['label'],dates=x['dates']) for x in items
              if x['id'].startswith('horizon.') or x['id'] in ('risk','physical','geo','shock.state','capacity','macro.20')]
           for k,items in report['modules'].items()}
    state.update(at=s.stamp(now),mode=cmd,period=data['weeklyBatch']['period'],asOf=report['asOf'],
                 weeklyTarget=future['expected'],expectedRelease=future['release'],summary={k:v for k,v in focus.items() if v},
                 observed={k:v.get('period') for k,v in data['quality']['sources'].items()},
                 validation='通过',
                 score=data['risk']['score'],revisedScore=data['riskRevisions']['revised'],revisionCount=len(data['riskRevisions']['changes']),edition=head['editions'],version=head['version'],
                 status='部分待补' if pending else '离线核验' if cmd=='html' else '已更新' if published else '无新增',
                 next=future['next'],reminders=tips,executed=list(tasks),pending=pending,
                 sources=raw,changes=changes,recomputed=[k for k in report['modules'] if k not in head['sources'].get('reused',[])] if changed else [])
    save(s.STATE,state)
    public={k:v for k,v in state.items() if k!='fingerprints'}
    save(OUT/'oil_update.json',public)
    page=PAGE.read_text()
    start,_,end=page.split(MARK)
    g.atomic(PAGE,(start+MARK+panel(state)+MARK+end).encode())
    emit('发布前检查','生成目录并检查数据、评分和历史研判')
    subprocess.run([sys.executable,'tools/inventory_oil.py'],check=True)
    validate()
    with (s.OPS/'runs.jsonl').open('a') as f:
        f.write(json.dumps(public,ensure_ascii=False)+'\n')
    print(state['status'],state['executed'],'研判版本',state['edition'],'待补',pending)


def notify(message):
    if s.CFG['notify'] and sys.platform=='darwin':
        try:
            subprocess.run(['osascript','-e','display notification "'+message+'" with title "原油看板"'],timeout=8)
        except (OSError,subprocess.TimeoutExpired):
            pass


def template(python):
    # Only write a template inside the project. No launchctl calls or installation.
    node=shutil.which('node')
    if not node:
        raise RuntimeError('缺少 Node.js')
    spec=dict(Label='local.oil.analysis',ProgramArguments=[python,str(ROOT/'run.py'),'tick'],
              WorkingDirectory=str(ROOT),StartInterval=900,RunAtLoad=True,
              EnvironmentVariables={'PATH':os.pathsep.join([str(Path(node).parent),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin'])})
    dest=ROOT/'config/local.oil.analysis.plist.example'
    g.atomic(dest,plistlib.dumps(spec))
    print('仅生成模板，未安装',dest)


def execute(cmd,args,python):
    if cmd=='template':
        template(python)
        return 0
    if cmd=='status':
        print(json.dumps(s.read(OUT/'oil_update.json',{}),ensure_ascii=False,indent=2))
        if (s.OPS/'failure.json').exists():
            print('最近一次失败',s.read(s.OPS/'failure.json'))
        return 0
    if cmd=='check':
        # A read-only check must not recover or publish a partially written run.
        scope=args[0][2:] if args else ''
        plan=s.plan(dataio.load_data(),s.read(s.STATE,{}),dt.datetime.now(s.ZONE),s.fingerprints(),cmd,scope)
        print(json.dumps(plan,ensure_ascii=False,indent=2))
        return 0
    report=None
    try:
        with tx.lock(ROOT):
            tx.recover(ROOT)
            now=dt.datetime.now(s.ZONE)
            before=s.fingerprints()
            state=s.read(s.STATE,{})
            due=s.plan(dataio.load_data(),state,now,before,cmd)
            if cmd=='tick' and not due['tasks'] and state.get('next','')>s.stamp(now):
                return 0
            if cmd=='tick' and (s.OPS/'failure.json').exists() and s.read(s.OPS/'failure.json')['next']>s.stamp(now):
                return 0
            report=Reporter(' '.join([cmd,*args]))
            report('启动',f'Python {sys.version.split()[0]} · {python} · 日志 {LOG}')
            with tempfile.TemporaryDirectory(prefix='oil-stage-') as tmp:
                dest=Path(tmp)
                tx.stage(ROOT,dest)
                stream([python,'-u','-m','src.pipeline.operations',cmd,*args],dest,report,s.CFG['workerTimeout'])
                if before!=s.fingerprints():
                    raise RuntimeError('构建期间输入发生变化')
                report('发布','阶段任务完成，正在提交')
                tx.commit(ROOT,dest)
                (s.OPS/'failure.json').unlink(missing_ok=True)
                updated=s.read(s.STATE,{})
                pending=updated.get('pending',[])
                report('完成',f"{updated.get('status')} · 周报 {updated.get('period')} · 行情 {updated.get('asOf')} · 研判第 {updated.get('edition')} 版 · 待补 {', '.join(pending) or '无'}",
                       'WARN' if pending else 'INFO')
                if updated.get('pending') and (updated.get('executed') or not state.get('pending')):
                    notify('部分来源待补，请查看运行报告')
                elif set(updated.get('reminders',[]))-set(state.get('reminders',[])):
                    notify('新增报告或日历待核对，请查看运行报告')
        return 0
    except KeyboardInterrupt:
        if report:
            report('取消','用户中断。请使用 status 查看最近一次发布。','WARN')
        return 130
    except BlockingIOError:
        print('已有更新任务运行，本次跳过')
        return 2
    except Exception as exc:
        reason=str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__
        if isinstance(exc,subprocess.TimeoutExpired):
            reason=f'整批超时（{exc.timeout} 秒）'
        if report:
            report(report.current,reason,'ERROR')
        now=dt.datetime.now(s.ZONE)
        failure=dict(at=s.stamp(now),command=cmd,error=reason,next=s.stamp(now+dt.timedelta(hours=1)))
        save(s.OPS/'failure.json',failure)
        with (s.OPS/'failures.jsonl').open('a') as f:
            f.write(json.dumps(failure)+'\n')
        print('发布失败，检查 data/operations/failure.json',reason)
        notify('发布失败，请检查运行日志')
        return 1


if __name__=='__main__':
    worker(sys.argv[1],sys.argv[2:])
