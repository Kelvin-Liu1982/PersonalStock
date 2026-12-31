"""与行业总览共用年表、月度核算和周度判定，生成离线框架。"""
from html import escape

from balance import models, fmt, weekly as procurement
from weekly import assess, CORE
from weekly_history import evaluate, LIMITS, MIN_HISTORY, WINDOW


def annual_card(name, rows):
    actual = [r for r in rows if not r['forecast']]
    latest = actual[-1]
    projections = [r for r in rows if r['forecast']]
    def cell(row):
        projected = row['forecast']
        year = str(row['year'])+('E' if projected else '')
        return f'<div class="{"estimate" if projected else "actual"}"><small>{year} · {"预测" if projected else "实际"}</small><b>{fmt(row["gap"], True)}</b></div>'
    detail = ('分别看电力、供热和化工等用煤，核对进口能否弥补国内供应变化。' if name=='动力煤'
              else '从铁水、焦比和配煤结构核对炼焦用煤，区分国内供应和进口变化。')
    return f"""<article><h3>{name}<small>供需差额 · 万吨</small></h3>
    <div class="values">{''.join(cell(r) for r in [latest]+projections)}</div>
    <p>{detail}</p></article>"""


def month_card(name, rows, year, through):
    valid = [m for m, row in rows.items() if row['gap'] is not None]
    latest = max(valid, default=None)
    label = '行业差额' if name=='动力煤' else '表观差额'
    summary = f'{latest} 月{label}　{fmt(rows[latest]["gap"],True)} 万吨' if latest else '暂无可计算月份'
    cells = []
    for m in range(1,13):
        v = rows[m]['gap']
        state = 'done' if v is not None else 'missing' if m<=through else 'later'
        tip = fmt(v,True)+' 万吨' if v is not None else '待补' if m<=through else '未到期'
        cells.append(f'<span class="{state}" title="{m} 月 · {tip}">{m}</span>')
    rule = ('行业总供应 − 总消费。总供应已含进口，不再重复加计。' if name=='动力煤'
            else '国内供应 ＋ 海关净进口 − 消耗。进口原煤未折成精煤，表观差额不能当作精煤结余。')
    return f"""<article><h3>{name}<small>{year} 年 · 可算 {len(valid)} 个月</small></h3>
    <strong class="reading">{summary}</strong><div class="months">{''.join(cells)}</div><p>{rule}</p></article>"""


def week_card(name, kind, readings, book):
    anchor = book['signals'][0]
    evidence = evaluate(kind,readings,anchor,book['history'].get(kind,{}))
    headline,_,watch = assess(kind,readings,anchor,evidence)
    labels = (['煤矿利用率','电厂日耗','电厂存煤','秦港平仓价','可用天数','北方三港库存']
              if kind=='thermal' else ['矿山精煤产量','钢厂铁水产量','焦企煤库存','京唐港主焦煤价','吨焦利润','钢厂盈利率'])
    cells = []
    for i,(key,metric) in enumerate(zip(LIMITS[kind],labels)):
        e = evidence[key]
        direction = {1:'上升',-1:'下降',0:'平稳',None:'待补'}[e.direction]
        cells.append(f'<div><span>{metric}</span><b>{direction}</b><small>阈值 {e.limit:g}{e.unit}</small></div>')
    ranks = sum(e.rank is not None for e in evidence.values())
    trends = sum(e.trend is not None for e in evidence.values())
    return f"""<article><h3>{name}<small>趋势可算 {trends}/6　分位可算 {ranks}/6</small></h3>
    <strong class="reading">{escape(headline)}</strong>
    <div class="signs">{''.join(cells[:4])}</div><div class="signs aux">{''.join(cells[4:])}</div>
    <p><b>下周观察　</b>{escape(watch)}</p></article>"""


def render(template, book, data):
    annual = book['annual']
    actual = [r['year'] for r in annual['动力煤'] if not r['forecast']]
    months = models(book,data[1]['coaldist']['imports'])
    anchor,thermal,coking = book['signals']
    year = book['year']
    through = max([m for row in months.values() for m,v in row.items() if v['trade'] is not None or v['gap'] is not None],default=0)
    names = [('动力煤','thermal',thermal),('炼焦煤','coking',coking)]
    available = sum(r.week==anchor and r.value is not None for _,_,line in names for r in line.values())
    complete = sum(all(metrics[key].direction is not None for key in CORE)
                   for _,k,line in names
                   for metrics in [evaluate(k,line,anchor,book['history'].get(k,{}))])
    pending = [name for name,k,_ in names if procurement(book['weekly'][k])['gap'] is None]
    coverage = sum(sum(m<=through and row[m]['gap'] is not None for m in row) for row in months.values())
    monthly_status = '部分接入' if 0<coverage<through*2 else '已接入' if coverage else '待补'
    values = {
        'snapshot':book['as_of'], 'year_range':f'{actual[0]}–{actual[-1]}',
        'annual_cards':''.join(annual_card(name,annual[name]) for name,_,_ in names),
        'monthly_status':monthly_status,
        'monthly_cards':''.join(month_card(name,months[k],year,through) for name,k,_ in names),
        'week':anchor.strftime('%G-W%V'), 'weekly_status':f'同周 {available}/12',
        'weekly_cards':''.join(week_card(name,k,line,book) for name,k,line in names),
        'judgements':f'{complete}/2 条主线可判断',
        'purchase':'、'.join(pending)+'的采购缺口待补。' if pending else '两条主线均可计算样本采购缺口。',
        'window':str(WINDOW),'minimum':str(MIN_HISTORY)
    }
    for key,value in values.items():
        template=template.replace('{{'+key+'}}',value)
    return template
