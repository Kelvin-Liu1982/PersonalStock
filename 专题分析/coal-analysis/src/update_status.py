"""从各模块的观测期生成复核计划。日期为项目提醒，不代表数据源的承诺。"""
from datetime import date, timedelta
from html import escape
import re

import balance
from weekly_inputs import monday

DAY = timedelta(days=1)


def shift(d, months, day=1):
    y, m = divmod(d.month - 1 + months, 12)
    return date(d.year + y, m + 1, day)


def plan(book, data):
    rows = []
    snapshot = date.fromisoformat(book['as_of'])

    def add(label, target, period, rule, start, due, note=''):
        rows.append((label, target, period, rule, start, due, note))

    def week(label, target, stamp, note=''):
        first = monday(stamp, snapshot) if stamp else None
        if first is None:
            add(label, target, '待补', '每周', None, None, note)
        else:
            add(label, target, first.strftime('%G-W%V'), '每周', first+7*DAY, first+13*DAY, note)

    def month(label, target, period, day, current=False):
        if not period:
            add(label, target, '待补', '每月', None, None)
            return
        base = date.fromisoformat(period[:7]+'-01')
        # 常规月报等待下一个统计月结束，月度执行价则在当月复核。
        offset = 1 if current else 2
        start = shift(base,offset)
        add(label, target, period[:7], f'每月 · {day} 日复核', start, start.replace(day=day))

    def year(label, target, y, month=4):
        add(label, target, str(y)+' 年', '每年', date(y+2,1,1), date(y+2,month,30))

    def half(label, target, y, interim):
        start = date(y+1,1 if interim else 7,1)
        add(label, target, f'{y} '+('中报' if interim else '年报'),
            '中报 / 年报', start, shift(start,4 if interim else 2)-DAY)

    # 状态按各自的取样周计算。总览锚点更新不代表所有指标都已更新。
    _, thermal, coking = book['signals']
    for line, labels in [
        (thermal, [('supply','动力煤矿利用率',22),('demand','沿海八省电厂日耗',35),
                   ('inventory','沿海八省电厂存煤',35),('days','电厂可用天数',35),
                   ('port','北方三港库存',41),('price','秦港 Q5500 平仓价',51)]),
        (coking, [('supply','矿山精煤产量',22),('demand','247 家钢厂铁水产量',33),
                  ('inventory','独立焦企炼焦煤库存',41),('mills','钢厂盈利率',33),
                  ('profit','吨焦利润',52),('price','京唐港主焦煤价',52)])]:
        for key, label, target in labels:
            r = line[key]
            stamp = r.week.strftime('%G-W%V') if r.week and r.value is not None else None
            note = ''
            if line is thermal and key=='price':
                ref = book['weekly_sources']['thermal']['price'].get(stamp,{})
                if '待' in ref.get('method',''):
                    note = '待周报复核'
            week(label, target, stamp, note)

    resource, supply, demand, logistics, price, finance, transition = (data[i] for i in range(1,8))
    imports = resource['coaldist']['imports']
    models = balance.models(book,imports)
    for kind,name in [('thermal','动力煤月度平衡'),('coking','炼焦煤月度平衡')]:
        last = max((m for m,row in models[kind].items() if row['gap'] is not None),default=None)
        month(name,1,f'{book["year"]}-{last:02d}' if last else None,28)
    last = max((m for m in models['thermal'] if all(v[m]['trade'] is not None for v in models.values())),default=None)
    month('分煤种进出口',44,f'{book["year"]}-{last:02d}' if last else None,22)
    year('年度供需平衡',8,max(r['year'] for r in book['annual']['动力煤'] if not r['forecast']),6)
    year('煤炭储量与储采比',14,int(resource['ticker'][0]['d'][:4]),10)
    month('全国炼焦精煤产量',12,resource['coaldist']['coking_clean_monthly']['month_label'],25)
    week('环渤海热值价差',11,resource['quality']['spread']['labels'][-1])
    month('全国原煤产量',21,supply['output']['latest']['month'],18)
    week('山西焦煤停复产',24,supply['safety']['shutdown']['labels'][-1])
    year('在籍产能估算',23,int(supply['capacity']['tiles'][0]['d'][:4]),6)
    quarter = supply['capacity']['tiles'][1]['d']
    q = re.search(r'(\d{4})\s*(?:前|第|Q)?([一二三四1-4])',quarter)
    if q:
        num = '一二三四'.find(q[2])+1 or int(q[2])
        start = shift(date(int(q[1]),3*num,1),4)
        add('行业产能利用率',23,f'{q[1]} Q{num}','每季度',start,start.replace(day=20))
    else:
        add('行业产能利用率',23,'待补','每季度',None,None)
    month('全社会用电量',32,demand['power']['use_tiles'][0]['sn'],22)
    industrial = demand['industry'][-1]
    period = f'{demand["meta"]["updated"][:4]}-{int(industrial["period"].rstrip("月")):02d}'
    month('火电、生铁、焦炭及水泥',31,period,18)
    for key,name in [('methanol','煤制甲醇'),('olefin','煤制烯烃'),('urea','尿素')]:
        week(name+'开工率',34,demand['chemicals'][key][0]['sn'][:5])
    tr = logistics['transport']
    month('大秦线运量',42,tr['daqin'][0]['sn'],12)
    week('北方港调入调出量',42,tr['weekly_flow'][-1]['week'])
    week('沿海煤炭运价',42,tr['freight'][0]['sn'][:10])
    week('疆煤铁路外运',43,logistics['jiangmei']['rail_ytd']['date'])
    week('海运进口煤到岸价',44,logistics['imports']['cfr'][0]['sn'][:10])
    month('电煤长协月度执行价',51,price['ticker'][1]['d'],5,True)
    week('产地坑口煤价',54,price['region']['tiles'][0]['sn'][:10])
    week('焦煤竞拍',52,price['auction']['week'])
    week('CECI 沿海采购价',55,price['ceci']['tiles'][0]['sn'][:10])
    period = price['settlement']['reports'][0]['period']
    half('神华分煤种结算',53,int(period[:4]),'上半年' in period)
    events=price['events']
    latest=max(row[0] for row in events['rows'] if re.fullmatch(r'\d{4}-\d{2}-\d{2}',row[0]))
    week('长协及政策动态',56,max(events.get('reviewed',latest),latest))
    peers = finance['peers']
    week('六家企业估值',66,finance['meta']['valuation_week'] if len(peers)==6 and all(
        c.get(key) is not None for c in peers for key in ('pe','pb','yield')) else None)
    periods = [max(((int(s[:4]),'年报' in s) for s in c['urls'] if re.fullmatch(r'\d{4} (中报|年报)',s)),default=None) for c in peers]
    if len(periods)==6 and all(periods):
        y,full = min(periods)
        half('六家企业可比财报',63,y,not full)
    else:
        add('六家企业可比财报',63,'待补','中报 / 年报',None,None)
    year('能源结构与转型基年',71,transition['baseline']['year'])
    return rows


def render(book,data):
    cards=[]
    for name,target,period,rule,start,due,note in plan(book,data):
        cards.append(f'''<a class="updateCard" href="#s{target:02d}" data-start="{start or ''}" data-due="{due or ''}" data-note="{escape(note)}">
        <strong>{escape(name)}</strong><b></b><span>{escape(period)}</span><small>{rule}</small>
        <em>复核日 {due or '待定'}{' · '+note if note else ''}</em></a>''')
    return f'''<details class="updates" id="updates">
    <summary><strong>数据更新状态</strong><span class="updateCounts"></span><span class="updateAlert"></span>
    <span class="updateClock">数据快照 {book['as_of']}　·　检查日 <time></time></span><span class="updateToggle"></span></summary>
    <div class="updateFilters" role="group" aria-label="筛选更新状态">
    <button type="button" data-filter="all" aria-pressed="true">全部</button>
    <button type="button" data-filter="0" aria-pressed="false">超过周期</button>
    <button type="button" data-filter="1" aria-pressed="false">等待下期</button>
    <button type="button" data-filter="2" aria-pressed="false">已更新</button>
    <button type="button" data-filter="note" aria-pressed="false">待核来源</button>
    </div><div class="updateGrid">{''.join(cards)}</div><p class="updateEmpty" hidden>暂无此类项目</p>
    <p>点击卡片查看对应模块。按上海日期和本地数据所属期检查，进入下一期复核窗口后显示“等待下期”，过复核日仍未更新时提醒复核。政策动态按最近事件或复核记录提醒。期限为项目建议，不代表实际发布日期。月度平衡取能计算供需差的最新月份，年表只看历史值。页面不会自动抓取数据。</p></details>'''
