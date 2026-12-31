"""从本地年表读取报告值。年度预测不进入月度平衡或周度采购计算。"""
from pathlib import Path
from math import isfinite
from html import escape
import re

from openpyxl import load_workbook

FILE = Path('data/outputs/coal-annual-20261227/年度煤炭供需平衡表_2022-2027E.xlsx')
DEMAND = {
    '动力煤': ['电力用煤量', '供热耗煤', '化工用煤量', '冶金用煤量', '建材用煤量', '其他用煤量'],
    '炼焦煤': ['炼焦用煤量'],
}


def parse(sheet):
    rows = list(sheet.iter_rows(min_row=6, min_col=2, values_only=True))
    labels = ['国内有效供应量', '净进口量', *DEMAND[sheet.title]]
    gap_row = 1+2*len(labels)
    if rows[gap_row][0] != '供需对比' or any(
        rows[1+2*i][0] != label or rows[2+2*i][0].strip() != '同比增速'
        for i,label in enumerate(labels)
    ):
        raise ValueError(f'{sheet.title} 年表行名有变，请核对供需分项')
    result = []
    for col, header in enumerate(rows[0][1:],1):
        if header is None:
            continue
        match = re.fullmatch(r'(\d{4})\s*(年|E\s*预测)', str(header).strip())
        if not match:
            raise ValueError(f'{sheet.title} 年份或预测标识不明：{header}')
        year = int(match[1])
        forecast = match[2].startswith('E')
        if result and (year<=result[-1]['year'] or (result[-1]['forecast'] and not forecast)):
            raise ValueError('年表必须按历史、预测顺序排列')
        raw = [row[col] for row in rows[1:gap_row+1]]
        # 首年没有上年基数，允许同比留空，数量和差额仍须为数值。
        if any(not isinstance(v,(int,float)) or not isfinite(v)
               for i,v in enumerate(raw) if not (not result and i%2 and v is None)):
            raise ValueError(f'{sheet.title} {year} 年表缺值，请核对数据与公式缓存')
        amounts = dict(zip(labels,raw[:-1:2]))
        growth = dict(zip(labels,raw[1:-1:2]))
        supply = amounts['国内有效供应量']+amounts['净进口量']
        use = sum(amounts[label] for label in DEMAND[sheet.title])
        result.append(dict(year=year,forecast=forecast,amounts=amounts,growth=growth,
                           supply=supply,use=use,gap=raw[-1]))
    return result


def load(base):
    book = load_workbook(base/FILE, read_only=True, data_only=True)
    try:
        series = {name:parse(book[name]) for name in DEMAND}
    finally:
        book.close()
    periods = [[(r['year'],r['forecast']) for r in rows] for rows in series.values()]
    if periods[0]!=periods[1] or not any(not f for _,f in periods[0]):
        raise ValueError('两张年表的历史或预测年份不一致')
    return series


def signed(v):
    return f'{v:+,}' if v else '0'


def label(row):
    return str(row['year'])+('E' if row['forecast'] else '')


def chart(name,rows,selected):
    peak=max(1,*[abs(r['gap']) for r in rows])
    parts=[]
    for r in rows:
        gap=r['gap']
        style='projection' if r['forecast'] else 'historic'
        status='预测' if r['forecast'] else '实际'
        parts.append(f'''<button type="button" class="{style}" data-year="{r['year']}"
        aria-label="{name} {label(r)} {status}供需差额 {signed(gap)} 万吨"
        aria-pressed="{str(r['year']==selected).lower()}"><b>{signed(gap)}</b>
        <span class="annualAxis"><i style="height:{abs(gap)/peak*100:.4f}%;{'top:100%' if gap<0 else 'bottom:0'}"></i></span>
        <span>{label(r)}</span></button>''')
    return '<div class="annualChart">'+''.join(parts)+'</div>'


def panel(name,rows,selected):
    html=f'<article class="box"><h4>{name}供需差额</h4>'+chart(name,rows,selected)
    for i,r in enumerate(rows):
        tag='预测' if r['forecast'] else '实际'
        prev=rows[i-1] if i else None
        change=(f'较 {label(prev)} 差额变化 {signed(r["gap"]-prev["gap"])} 万吨' if prev else '首个观测年')
        status='供大于需' if r['gap']>0 else '供不应求' if r['gap']<0 else '供需相抵'
        html+=f'''<div data-annual="{r['year']}" {"hidden" if r["year"]!=selected else ""}>
        <div class="annualCaption"><b>{label(r)} {tag} · {status}</b><span>{change}</span></div>
        <div class="conversion"><div><small>可供量</small><b>{r["supply"]:,}</b></div>
        <div><small>消费量</small><b>{r["use"]:,}</b></div>
        <div><small>供需差额</small><b>{signed(r["gap"])}</b></div></div></div>'''
    return html+'</article>'


def detail(name,rows):
    def cells(fn):
        return ''.join(f'<td class="{"projection" if r["forecast"] else "historic"}">{fn(r)}</td>' for r in rows)
    headers=''.join(f'<th scope="col" class="{"projection" if r["forecast"] else "historic"}">{label(r)}<br>{"预测" if r["forecast"] else "实际"}</th>' for r in rows)
    body=''
    for k in rows[0]['amounts']:
        def item(r):
            growth=r['growth'][k]
            rate='—' if growth is None else f'{growth:.2%}'
            return f'{r["amounts"][k]:,}<small>{rate}</small>'
        body+=f'<tr><th scope="row">{escape(k)}</th>{cells(item)}</tr>'
    body+='<tr class="sumAnnual"><th scope="row">供需差额</th>'+cells(lambda r:signed(r['gap']))+'</tr>'
    return f'''<h4>{name} · 万吨，小字为同比增速</h4><div class="scrolltable" tabindex="0">
    <table><thead><tr><th>项目</th>{headers}</tr></thead><tbody>{body}</tbody></table></div>'''


def span(items):
    return f'{items[0]}–{items[-1]}' if len(items)>1 else str(items[0])


def outlook(series,selected):
    estimates=[label(r) for r in series['动力煤'] if r['forecast']]
    if not estimates:
        return ''
    comparison=''
    for name,rows in series.items():
        view=[r for r in rows if r['forecast'] or r['year']==selected]
        comparison+=f'<div>{detail(name,view)}</div>'
    return f'''<details class="annualDetails outlook">
    <summary>山西证券预测 · {span(estimates)}（单家机构）</summary>
    <p>以 {selected} 年实绩为基准，查看山西证券对国内供应、净进口和各用途需求的假设。E 表示预测，未计入历史图、月度平衡或周度库存。</p>
    <div class="pair">{comparison}</div>
    <p>核对动力煤预测时，关注国内供应和电力用煤的变化。核对炼焦煤预测时，关注国内精煤供应、净进口和炼焦用煤能否匹配。</p>
    </details>'''


def render(series):
    history={name:[r for r in rows if not r['forecast']] for name,rows in series.items()}
    actual=[r['year'] for r in history['动力煤']]
    selected=actual[-1]
    charts=''.join(panel(name,rows,selected) for name,rows in history.items())
    depth=max(max(0,-min(r['gap'] for r in rows))/max(1,max(abs(r['gap']) for r in rows))
              for rows in history.values())
    tables=''.join(detail(name,rows) for name,rows in history.items())
    return f'''<section class="topic" id="s08">
    <div class="balancehead"><h3>全国年度供需平衡</h3><div class="yearKey"><b class="historic">{span(actual)} 实际</b></div></div>
    <div class="balancehint">单位为万吨 · 正值为供应高于消费，负值为供应低于消费。两图刻度独立，点击年份可同步查看两种煤。</div>
    <div class="pair" aria-live="polite" style="--negative-depth:{depth:.5f}">{charts}</div>
    <details class="annualDetails history"><summary>历史明细 · 国内供应、净进口、分行业用煤与同比</summary>
    {tables}<p>首年无上年基数，同比用“—”表示。供需差额沿用原表值。</p></details>
    {outlook(series,selected)}
    <p>数据来自中国煤炭资源网、汾渭数据及<a href="https://jinguxun.com/article/news/11280867" target="_blank" rel="noopener">山西证券《煤炭行业 2027 年策略报告》表 2、表 3 ↗</a>。
    <a href="../{FILE.as_posix()}" download>下载年度表（Excel）</a>　<a href="#s01">查看月度数据 ↓</a>　<a href="#s02">核对周度库存 ↓</a></p></section>'''
