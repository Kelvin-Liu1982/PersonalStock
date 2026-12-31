"""从已发布快照提取期次。日期缺失时不使用文件时间代替。"""
import calendar
import hashlib
import json
import re
from datetime import date, datetime, timedelta, timezone

DAY = r'(\d{4}-\d\d-\d\d)'
QUARTERS = {'一季度':1, '半年度':2, '三季度':3, '年度':4}
SOURCES = ['topics/oil-analysis/output/oil_update.json',
           'topics/electricity-analysis/data/00_release.json',
           'topics/carrier-cloud/data/validation_report.json',
           'registry/status.json']
KINDS = {'来源冲突','部分缺失','更新失败','尚未披露','待核对','未收录','数据过期'}


def match(pattern, text):
    found = re.search(pattern, text)
    return found[1] if found else ''


def next_check(period):
    """月度看下月底；季度按下一期内部复核窗口，非公告承诺。"""
    if re.fullmatch(r'\d{4}Q[1-4]', period):
        year, quarter = int(period[:4]), int(period[-1])
        month, day = [(8,31),(10,31),(4,30),(4,30)][quarter-1]
        return date(year + (quarter >= 3), month, day).isoformat()
    if re.fullmatch(r'\d{4}-\d\d', period):
        year, month = map(int,period.split('-'))
        year, month = year + (month == 12), month % 12 + 1
        return date(year,month,calendar.monthrange(year,month)[1]).isoformat()
    if re.fullmatch(DAY, period):
        return (date.fromisoformat(period) + timedelta(days=7)).isoformat()
    return ''


def issue(item, kind, text):
    item['issues'].append([kind, text])


def source(root, index, item):
    try:
        return json.loads((root / SOURCES[index]).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        issue(item, '部分缺失', '缺少或无法读取 '+SOURCES[index].split('/')[-1])
        return {}


def topic_info(root, item, text, key):
    period = ''
    if key == 'power':
        period = match(r'"meta":\s*\{"updated":"(\d{4}-\d\d)"',text)
        other = source(root,1,item).get('period')
        item['scope'] = '全国电量 · 页面元数据与月度底稿'
        if other and other != period:
            issue(item,'来源冲突',f'发布底稿为 {other}，请核对页面快照')
    elif key == 'coal':
        period = match('数据截至\\s*<b>'+DAY,text)
        item['scope'] = '行业快照 · 分项复核日见更新计划'
        cards = re.findall(r'data-due="'+DAY+r'" data-note="([^"]*)">\s*<strong>([^<]+)',text)
        item['checks'] = [[d,name] for d,note,name in cards]
        for d,note,name in cards:
            if note:
                issue(item,'待核对',name+' · '+note)
    elif key == 'oil':
        run = source(root,0,item)
        weekly = run.get('tasks',{}).get('weekly',{})
        period = match(r'"latest_date":\s*"'+DAY,text)
        item.update(scope='行情快照 · 周报 '+str(run.get('period','未知')),
                    checked=weekly.get('checked'), success=weekly.get('success'),
                    due=run.get('next'), result=run.get('status'))
        if run.get('asOf') and run['asOf'] != period:
            issue(item,'来源冲突','运行报告行情截至 '+run['asOf'])
        if weekly.get('failures') or '失败' in str(run.get('status')):
            issue(item,'更新失败',weekly.get('state') or '检查原油运行报告')
        for note in run.get('reminders',[]):
            issue(item,'来源冲突' if '差异' in note else '待核对',note)
    elif key == 'gold':
        period = match(r'"spotAsOf":\s*"(\d{4}-\d\d)"',text)
        item['scope'] = '现货月度 · 事件日期 '+(match(r'"eventDate":\s*"'+DAY,text) or '未知')
    elif key == 'shipping':
        if item['path'].endswith('sse-weekly.html'):
            series = json.JSONDecoder().raw_decode(text.split('fl,meta}=',1)[1])[0]['index']
            period = series[-1]['d']
            item['scope'] = '综合运价指数 · 最后一期'
        else:
            dates = sorted(set(re.findall('数据截止 <b>'+DAY,text)))
            if dates:
                period = dates[-1]
                item['checks'] = [[next_check(d),'快照 '+d] for d in dates]
                item['due'] = next_check(dates[0])
                item['scope'] = '周报各栏截止日 · '+' / '.join(dates)
    elif key == 'cloud':
        periods = re.findall(r'period:"(\d{4})_9M"',text)
        period = max(periods)+'Q3' if periods else ''
        item['built'] = match(r'generatedAt:"([^"]+)"',text)
        checks = source(root,2,item)
        item['scope'] = '三家运营商前三季度披露 · 底稿校验 {}/{}'.format(checks.get('passed','—'),checks.get('total','—'))
        if checks.get('failed'):
            issue(item,'待核对',str(checks['failed'])+' 项校验未通过')
    elif key == 'rates':
        found = re.search(r'(?:—\s*|截至\s*)(20\d\d)(?:\.|\s*年\s*)(\d{1,2})',text)
        if found:
            period = f'{found[1]}-{int(found[2]):02d}'
        item['scope'] = '研究样本结束月'
    return period


def dashboard_info(item,text):
    path = item['path'].removeprefix('companies/')
    if path.startswith('cnooc-analysis/'):
        item['built'] = match(r'"built":"([^"]+)"',text)
        item['scope'] = '油气产量 · 看板声明期次'
        return match(r'"asOf":"(\d{4}Q[1-4])',text)
    if path.startswith('cosco-shipping/'):
        data = json.JSONDecoder().raw_decode(text.split('__QUARTERLY__=',1)[1])[0]
        item['scope'] = '经营概览 · 实际单季'
        return data['overview']['single'][-1]['end']
    periods = re.findall(r'20\d\dQ1[–-](20\d\dQ[1-4])',text)
    item['scope'] = '季度趋势覆盖上限 · 不含行情快照和预测'
    return max(periods,default='')


def report_period(report):
    label = report['label']
    return label[:4]+'Q'+str(QUARTERS[label[5:-4]])


def entries(data):
    for t in data['topics']:
        # 纯导航框架没有行情期次，只监测其下登记的数据看板。
        # 保留独立入口的监测标识、历史和关注状态。
        # 航运等同类周报沿用专题的解析规则和关注键，仍按路径分别记录期次。
        monitors = {} if t.get('sharedMonitorTopic') else {
            b['path']: b['id'] for b in t.get('branches', [])
        }
        primary = [] if t.get('navigationOnly') else [(t['name'],t['path'])]
        for label,path in [*primary,*t.get('pages',{}).items()]:
            yield dict(id=path,name=label,path=path,group='专题',topic=monitors.get(path,t['id']))
    for c in data['companies']:
        latest = report_period(c['reports'][-1]) if c['reports'] else ''
        if c.get('dashboard'):
            yield dict(id=c['dashboard'],name=c['name'],path=c['dashboard'],group='看板',report=latest)
        if latest:
            yield dict(id='reports/'+c['codes'][0],name=c['name'],path=c['reports'][-1]['href'],
                       group='财报',period=latest,scope='已收录最新财报 · 共 '+str(len(c['reports']))+' 份')


def inspect(root, item, override):
    text = (root/item['path']).read_text(encoding='utf-8')
    body = re.sub(r'<!--research-nav-->.*?<!--/research-nav-->\s*','',text,flags=re.S)
    item['digest'] = hashlib.sha256(body.encode()).hexdigest()[:16]
    item['issues'] = []
    try:
        if item['group'] == '财报':
            plain = ' '.join(re.sub(r'<[^>]*>',' ',re.sub(r'<(style|script).*?</\1>', '',text,flags=re.S)).split())
            published = match(r'(?:公告日期?|披露日期)\s*[：:]?\s*(\d{4}[./-]\d\d[./-]\d\d)',plain[:1200])
            if published:
                item['published'] = re.sub(r'[./]','-',published)
        elif item['group'] == '看板':
            item['period'] = dashboard_info(item,text)
        else:
            item['period'] = topic_info(root,item,text,item['topic'])
    except (KeyError,ValueError,IndexError,TypeError,AttributeError):
        issue(item,'部分缺失','数据格式变化，需检查来源')
    for key in ['period','published','fetched','success','checked','due','scope','built']:
        if key in override:
            item[key] = override[key]
    for kind,note in override.get('issues',[]):
        if kind not in KINDS or not note:
            raise ValueError('状态或说明无效 '+item['id'])
        issue(item,kind,note)
    period = item.get('period','')
    if not period and not item['issues']:
        issue(item,'待核对','未识别可靠的数据期次')
    if item.get('report') and period and period < item['report']:
        issue(item,'待核对','已收录 '+item['report']+' 财报，需核对看板覆盖范围')
    if not item.get('due'):
        item['due'] = next_check(period)
        item['estimated'] = True
    for key in ['published','fetched','success','checked','due','built']:
        if item.get(key):
            datetime.fromisoformat(item[key].replace('Z','+00:00'))


def collect(root,data,previous,comparison=None):
    cfg = root / SOURCES[-1]
    overrides = json.loads(cfg.read_text()) if cfg.exists() else {}
    items = list(entries(data))
    newest = max((i['period'] for i in items if i['group']=='财报'),default='')
    for item in items:
        inspect(root,item,overrides.pop(item['id'],{}))
        if item['group']=='财报' and item['period']<newest and not any(k=='尚未披露' for k,_ in item['issues']):
            issue(item,'未收录',f'目录中已有其他公司 {newest} 财报，本公司未收录该期')
    if overrides:
        raise ValueError('状态登记对象不存在 '+', '.join(overrides))
    if comparison:
        comparison.update(due=next_check(comparison.get('period','')),estimated=True)
        items.append(comparison)
    old = {i['id']:i for i in previous.get('items',[])}
    events = []
    now = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec='seconds')
    for item in items:
        before = old.get(item['id'])
        if not old or before == item:
            continue
        if not before:
            change = '新收录'
        elif before.get('period') != item.get('period'):
            change = '期次变化 · '+(before.get('period') or '未知')+' → '+(item.get('period') or '未知')
        elif before['issues'] != item['issues']:
            change = '核对事项变化'
        elif before['digest'] != item['digest']:
            change = '页面内容变化 · 期次未变'
        else:
            change = '更新记录变化'
        events.append(dict(id=item['id'],at=now,change=change))
    old_reports = previous.get('reports',[])
    reports = [r['href'] for c in data['companies'] for r in c['reports']]
    if old_reports:
        for item in items:
            if item['group'] == '财报':
                stock = next(c for c in data['companies'] if c['reports'] and c['reports'][-1]['href']==item['path'])
                for r in stock['reports'][:-1]:
                    if r['href'] not in old_reports:
                        events.append(dict(id=item['id'],path=r['href'],at=now,change='补录 '+r['label']))
    return dict(items=items,reports=reports,events=(events+previous.get('events',[]))[:120])
