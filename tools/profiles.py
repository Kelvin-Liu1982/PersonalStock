"""从本地报告抽取原文，按报告期配对。候选证据不代表自动作出的结论。"""
import hashlib
import json
import re
from html.parser import HTMLParser
from pathlib import Path

CLOUD = 'topics/carrier-cloud/data/carrier_cloud_hkex.json'
CARRIERS = {'00941.HK':'mobile','00728.HK':'telecom','00762.HK':'unicom'}
LABELS = ('一季度','半年度','三季度','年度')
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())


def clean(v):
    return ' '.join(''.join(v).split())


class Report(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.tables, self.questions, self.blocks, self.paras = [], [], [], []
        self.stack = []
        self.hk_basis = self.pdf = self.summary = ''
        self.feed(text)
        for table in self.tables:
            if not table or len(table[0]) != 3 or '基准' not in table[0][1]:
                continue
            for cells in table[1:]:
                if len(cells)==3:
                    self.questions.append((cells[0],cells[1]+'。'+cells[2]))

    def handle_starttag(self,tag,attrs):
        attrs = dict(attrs)
        if tag=='meta' and attrs.get('name')=='carrier-hk-basis':
            self.hk_basis=attrs.get('content','').upper()
        if tag in VOID:
            return
        classes = attrs.get('class','').split()
        if tag=='a' and not self.pdf and attrs.get('href','').startswith(('materials/','./materials/')):
            self.pdf = attrs['href'].split('#')[0]
        if tag=='table':
            self.tables.append([])
        if tag=='tr':
            self.cells=[]
        self.stack.append((tag,classes,[]))

    def handle_data(self,text):
        for tag,cls,buf in self.stack:
            if tag in ('td','th','li','p','b','strong'):
                buf.append(text)

    def handle_endtag(self,tag):
        if not self.stack or self.stack[-1][0]!=tag:
            return
        _,cls,buf = self.stack.pop()
        value = clean(buf)
        if tag in ('td','th'):
            self.cells.append(value)
        elif tag=='tr' and self.tables:
            self.tables[-1].append(self.cells)
            self.blocks.append(' ｜ '.join(self.cells))
        elif tag=='p' and value:
            if set(cls)&{'report-subtitle','oneliner'}:
                self.summary = value
            self.paras.append(value)
            self.blocks.extend(re.split('(?<=。)',value))
        elif tag=='li' and any(set(c)&{'tracking-list','track'} for _,c,_ in self.stack):
            parts = re.split(r'：|→|（|；',value,1)
            self.questions.append((parts[0][:34],value))


def tokens(text):
    chars = re.findall('[一-龥]+|[A-Za-z]{2,}',text)
    return {s[i:i+2] for s in chars for i in range(len(s)-1)} - set('本期 下期 跟踪 需要 是否 公司 亿元 取得 核查 核实 后续 补充 关注'.split())


def candidates(question, report):
    title, body = question
    focus, all_words = tokens(title), tokens(body)
    def rank(block):
        words = tokens(block)
        return 4*len(focus & words)+len(all_words & words)
    blocks = dict.fromkeys(b for b in report.blocks if 9<=len(b)<=290 and '免责声明' not in b)
    return sorted((b for b in blocks if rank(b)>=4),key=rank,reverse=True)[:2]


def ordinal(label):
    return int(label[:4])*4 + LABELS.index(label[5:-4])


def period(label):
    return label[:4]+['Q1','H1','Q3','FY'][ordinal(label)%4]


def details(c, parsed):
    reports = []
    for r in c['reports']:
        d = parsed[r['href']]
        p = dict(path=r['href'],period=period(r['label']),summary=d.summary,
                 pdf=str(Path(r['href']).parent/d.pdf) if d.pdf else '',questions=[])
        first = next((t for t in d.tables if len(t)>1 and len(t[0])>=3),[])
        p['metrics'] = [row[:4] for row in first[:6]]
        for q in d.questions:
            key = hashlib.sha256((r['href']+'|'+q[1]).encode()).hexdigest()[:20]
            p['questions'].append(dict(key=key,title=q[0],body=q[1]))
        reports.append(p)
    for i,p in enumerate(reports[:-1]):
        after = reports[i+1]
        p['gap'] = ordinal(c['reports'][i+1]['label'])-ordinal(c['reports'][i]['label'])!=1
        for q in p['questions']:
            q['evidence'] = candidates((q['title'],q['body']),parsed[after['path']])
    return reports


def carrier_rows(report, label, code=None):
    rows = {}
    names = {
        'revenue':('营业收入','经营收入','营运收入'),
        'profit':('归母净利润','归母利润','股东应占利润','香港公司权益持有人应占盈利','本公司股东应占利润','本公司权益持有人应占盈利','归属于本公司股东的利润'),
        'cash':('经营现金流净额','经营活动现金流净额','经营活动产生的现金流量净额','经营活动产生的现金净额'),
        'paid':('购置非流动资产现金付款','购建长期资产现金付款','购入固定、使用权及其他资产付款','购建资产实际付款','购建资产付款'),
        'lease':('租赁本息付款','租赁负债本息支付') if code=='00941.HK' else ('租赁负债本金支付','租赁本金付款','偿还租赁负债本金'),
        'dividend':('年度股息总额','全年股息总额','全年宣派股息总额'),
        'shares':('期末总股本','期末普通股总数'),
        'ar':('应收账款净额','应收账款账面净额'),
        'payout':('全年派息率','年度派息率','派息率')}
    suffix = period(label)[4:]
    patterns = dict(Q1='Q1|一季|首季|1[-–—至]3月',H1='H1|上半年|半年度|1[-–—至]6月|前六个?月',
                    Q3='前三季|1[-–—至]9月?|9M|前九个?月',FY='全年|(?<!半)年度|FY|1[-–—至]12月')
    year=int(label[:4])
    for index,table in enumerate(report.tables):
        if not table or len(table[0])<3:
            continue
        head = [re.sub(r'\s','',s).upper() for s in table[0][:3]]
        if not all(str(year-i) in h for i,h in enumerate(head[1:])):
            continue
        def matches(h,y):
            if re.search('单季|Q[234]|[二四]季度|预测|预计|预算|指引|目标|调整后|[0-9]E',h):
                return False
            if suffix=='FY' and re.search('季|半年|H1|9M|Q1|前[三六九]',h+head[0]):
                return False
            rest = h.replace(str(y),'')
            return bool(re.search(patterns[suffix],rest) or
                        (rest in ('','年') and (re.search(patterns[suffix],head[0]) or suffix=='FY' and not re.search('季|半年|Q[1-4]|H1|前三',head[0]))))
        if re.search('预测|调整后|单季|预算|目标|模拟|境内准则|中国企业会计准则|A股',''.join(head)):
            continue
        # 资产负债表常列上年末。只有同月同日才可计算应收同比。
        month_day={'Q1':(3,31),'H1':(6,30),'Q3':(9,30),'FY':(12,31)}[suffix]
        m,d=month_day
        same_date=all(re.fullmatch(fr'{year-i}[-./年]0?{m}[-./月]{d}日?',h) for i,h in enumerate(head[1:]))
        if not same_date and not all(matches(h,year-i) for i,h in enumerate(head[1:])):
            continue
        for cells in table[1:]:
            if len(cells)<3:
                continue
            field=re.split('[（(/／]',cells[0])[0].strip()
            key=next((k for k,v in names.items() if field in v),None)
            if same_date and key not in ('ar','shares'):
                continue
            if not key or key in rows or suffix!='FY' and key in ('dividend','payout'):
                continue
            units=''.join(head)+cells[0]
            if re.search('港元|美元|HKD|港币|每股|调整后|单季|A股|境内|中国企业会计准则',units):
                continue
            if key=='shares' and '亿股' not in units:
                continue
            if key=='payout' and not re.search('[%％]',units+''.join(cells[1:3])):
                continue
            scale=1
            if key not in ('shares','payout'):
                found=set(re.findall('百万元|亿元|万元|千元|(?<![亿万千百])元',units))
                if not found and code and period(label) not in ('2026Q1','2026H1','2026Q3'):
                    continue
                if len(found)>1:
                    continue
                scale={'百万元':.01,'万元':.0001,'千元':.00001,'元':1e-8,'亿元':1}.get(next(iter(found),''),1)
            values = [re.sub('[,，\\s]','',v).replace('−','-') for v in cells[1:3]]
            if key=='payout':
                values=[v.rstrip('%％') for v in values]
            if all(re.fullmatch(r'-?\d+(?:\.\d+)?',v) for v in values):
                a,b=[round(float(v)*scale,8) for v in values]
                if key in ('paid','lease'):
                    a,b=abs(a),abs(b)
                rows[key] = dict(now=a,prior=b,label=cells[0],source=f'表 {index+1} · {head[1]} / {head[2]}')
    return rows


def hk_record(report,label,code,path,check=None):
    p=period(label)
    metrics=carrier_rows(report,label,code)
    record=dict(path=path,metrics=metrics)
    text=' '.join(report.paras)
    declared=report.hk_basis in ('IFRS','HKFRS','HKAS34','IAS34')
    local=re.search('中国企业会计准则|中国会计准则|境内准则|CAS准则',text)
    explicit=re.search(r'(?:按照?|采用|依据|根据|遵循|口径[：:])\s*(?:香港|国际)?(?:IFRS|HKFRS|HKAS\s*34|IAS\s*34|国际财务报告准则|香港财务报告准则)',text,re.I)
    if check:
        record['ifrs']=check['url']
        record['metrics']={}
        for key in ('revenue','profit','cash'):
            if key not in metrics or [round(metrics[key][k]*100) for k in ('now','prior')]!=check[key]:
                raise ValueError(f'{code} {p} {key} 本地分析与港交所 IFRS 公告不一致，请核对')
            record['metrics'][key]=metrics[key]
    else:
        # 已逐份检查过的存量港股分析。移动 Q1、Q3 的境内附件只能通过上面的公告核对。
        reviewed=p=='2026H1' or (p in ('2026Q1','2026Q3') and code!='00941.HK')
        if not reviewed and not declared and (local or not explicit):
            record.update(metrics={},excluded='待确认港股合并报表准则')
    return record


CROSS = 'topics/carrier-comparison/carriers.html'
ANNUAL = 'topics/carrier-comparison/annual.json'


def build(root,data):
    annual = json.loads((root/ANNUAL).read_text()) if (root/ANNUAL).exists() else {}
    parsed = {r['href']:Report((root/r['href']).read_text()) for c in data['companies'] for r in c['reports']}
    profiles,carriers = {},{}
    for c in data['companies']:
        key = c['codes'][0]
        profiles[key] = details(c,parsed)
        code = next((code for code in c['codes'] if code in CARRIERS),None)
        if not code:
            continue
        name = CARRIERS[code]
        records = {}
        for r in c['reports']:
            if not r['href'].startswith('reports/'+code+'_'):
                continue
            p = period(r['label'])
            check = annual.get(name,{}).get('ifrsChecks',{}).get(p)
            records[p] = hk_record(parsed[r['href']],r['label'],code,r['href'],check)
        if name in annual and annual[name]['ticker'] != code:
            raise ValueError('港股主体不匹配 '+code)
        carriers[name] = dict(key=key,code=code,name=c['name'],
            records=records,capex=annual.get(name,{}).get('capex',{}),
            payout=annual.get(name,{}).get('payout',{}),funding=annual.get(name,{}))
    if carriers and (root/CLOUD).exists():
        cloud=json.loads((root/CLOUD).read_text())
        for name,c in carriers.items():
            c['cloud'] = {r['period'].replace('_9M','Q3'):dict(source=r['source'],note=r.get('aiCloudNote') or r.get('cloudRevLabel'),
                           revenue=r.get('operatingRevenue'),profit=r.get('profitAttributable'),cash=r.get('operatingCashFlow'))
                          for r in cloud['financialsHK']+cloud['hkex2026_9M'] if r['carrier']==name and not c['records'].get(r['period'].replace('_9M','Q3'),{}).get('excluded')}
    return dict(profiles=profiles,carriers=carriers)


def attach_reviews(root, bundle):
    path = root/'registry/carrier-review.json'
    if not path.exists():
        return
    notes = json.loads(path.read_text())
    for reports in bundle['profiles'].values():
        for i,report in enumerate(reports):
            source = (root/report['path']).read_bytes()
            source = re.sub(rb'<!--research-nav-->.*?<!--/research-nav-->\s*',b'',source,flags=re.S)
            report['version'] = hashlib.sha256(source).hexdigest()[:16]
        for i,report in enumerate(reports[:-1]):
            for q in report['questions']:
                note = notes.get(q['key'])
                after = reports[i+1]
                if note and note['next']==after['period'] and note['version']==after['version']:
                    q['note'] = note['note']


def carrier_monitor(bundle):
    """监测可对比的共同期次。两套来源的差额保留，不互相覆盖。"""
    group = list(bundle['carriers'].values())
    if len(group)!=3:
        return None
    shared = [p for p in group[0]['records'] if all(p in c['records'] for c in group)]
    item = dict(id='carriers.html',path=CROSS,topic='carriers',group='专题',
                name='运营商行业研究',scope='三家公司共同财报期 · 财报与云专题底稿交叉核对',issues=[])
    item['digest'] = hashlib.sha256(json.dumps(group,sort_keys=True).encode()).hexdigest()[:16]
    if not shared:
        item['issues'].append(['部分缺失','暂无共同财报期'])
        return item
    comparable=[p for p in shared if all({'profit','revenue'} <= c['records'][p]['metrics'].keys() for c in group)]
    current=comparable[-1] if comparable else None
    if current:
        item['period']=current.replace('H1','Q2').replace('FY','Q4')
    else:
        item['issues'].append(['部分缺失','暂无共同可比的收入与归属利润'])
    for company in group:
        if list(company['records'])[-1]!=current:
            item['issues'].append(['待核对',company['name']+' 已有更新报告，三家可比数据尚未齐备'])
        if not company.get('cloud') or not company.get('capex'):
            item['issues'].append(['部分缺失',company['name']+' 云专题底稿或历史资本开支缺失'])
        for p in reversed(shared):
            row = company['records'][p]
            if row.get('excluded'):
                item['issues'].append(['待核对',company['name']+' '+p+' '+row['excluded']])
                continue
            for key,label in [('revenue','收入'),('profit','归属利润'),('cash','经营现金流')]:
                value = row['metrics'].get(key,{}).get('now')
                other = company.get('cloud',{}).get(p,{}).get(key)
                if value is None and key!='cash':
                    item['issues'].append(['部分缺失',f"{company['name']} {p} 未提取到{label}"])
                if value is not None and other is not None and abs(value-other/100)>=.005:
                    item['issues'].append(['来源冲突',f"{company['name']} {p} {label} · 财报 {value:,.2f}，云专题 {other/100:,.2f} 亿元，需核对口径及精度"])
    return item
