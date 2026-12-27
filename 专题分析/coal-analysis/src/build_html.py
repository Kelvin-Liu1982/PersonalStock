"""生成离线煤炭研究终端。运行 python3 src/build_html.py。"""
import json
from html import escape as esc
from pathlib import Path
import annual
import research
import peers
import transition
import sectors
import weekly
import weekly_history
import update_status
import framework

BASE = Path(__file__).resolve().parent.parent
SRC = BASE / 'src'
OUT = BASE / 'output'
NAMES = ['行业总览','资源煤种','供给产能','需求耗煤','库存运输','价格政策','企业竞争力与估值','长期转型']


def global_ticker(book):
    """两个煤种均按价格、下游需求、终端库存排列。"""
    _,thermal,coking=book['signals']

    def card(label,r,unit,kind,target,source):
        value,delta=r.value,r.delta
        period=r.week.strftime('%G-W%V') if r.week else '日期待补'
        arrow,cls=('—','') if not delta else ('▲','up') if delta>0 else ('▼','down')
        if isinstance(delta,float) and delta.is_integer():
            delta=int(delta)
        change='待补' if delta is None else f'{delta:+,} {unit}' if delta else '持平'
        if isinstance(value,float) and value.is_integer():
            value=int(value)
        display=f'{value:,}' if value is not None else '待补'
        return (
            f'<a class="tk" href="#s{target}" title="{esc(source)}">'
            f'<div class="l">{esc(label)}</div>'
            f'<div class="v">{display}<span class="u">{unit}</span></div>'
            f'<div class="d {cls}">{arrow} 周环比 {change}</div>'
            f'<div class="period">{period}<b>{kind}</b></div></a>'
        )

    cards=[
        card('秦皇岛港动力煤 · Q5500',thermal['price'],'元/吨','市场','51','秦皇岛港山西产 Q5500 周五现货平仓价'),
        card('沿海八省电厂 · 日均耗煤',thermal['demand'],'万吨/日','样本','35','沿海八省电厂周度取样日耗量'),
        card('沿海八省电厂 · 存煤',thermal['inventory'],'万吨','样本','41','沿海八省电厂库存，查看库存及可用天数'),
        card('京唐港 · 山西主焦煤',coking['price'],'元/吨','市场','52','京唐港山西主焦煤现货价'),
        card('247 家钢厂 · 日均铁水',coking['demand'],'万吨/日','样本','33','247 家钢厂周内日均铁水产量，反映炼焦煤下游需求'),
        card('独立焦企 · 炼焦煤库存',coking['inventory'],'万吨','样本','41','独立焦企炼焦煤库存，查看库存及可用天数'),
    ]
    return '<nav id="ticker" class="ticker" aria-label="煤炭行业核心指标">' + ''.join(cards) + '</nav>'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def build():
    data={n:read(next((BASE/'data').glob(f'0{n}_*[!义].json'))) for n in range(1,8)}
    book=read(BASE/"data/00_供需平衡.json")
    book['annual']=annual.load(BASE)
    stock=data[4]['stock']
    sample=stock['coking']['tiles'][0]
    book['weekly']['coking'].update(week=stock['week'],inventory=weekly.number(sample.get('v')),stock_change=sample.get('delta'),days=sample.get('days'))
    book['signals']=weekly.inputs(data,book)
    archive=BASE/'data/周度历史.json'
    book['history']=weekly_history.collect(read(archive) if archive.exists() else {},data,book['signals'])
    book['weekly_sources']=read(BASE/'data/周度来源.json')
    panels=[]
    tabs=[]
    render=[sectors.overview,lambda d: sectors.resource(d,book["history"]["thermal"]["price"]),lambda d: sectors.supply(d,data[1]),sectors.demand,
            lambda d: sectors.logistics(d,data[3]['season'],data[1]['coaldist']['imports']['weekly_proxy']),
            lambda d: research.price(d,data),lambda d: peers.render(d,data),lambda d: transition.render(d,data)]
    for n,name in enumerate(NAMES):
        body=render[n](data[n]) if n else sectors.overview(data,book)
        tabs.append(f'<button data-d="{n}" class="{"on" if not n else ""}">0{n} {name}</button>')
        panels.append(f'<section class="panel study{" on" if not n else ""}" id="p0{n}">{body}</section>')
    css='\n'.join((SRC/file).read_text() for file in ['layout.css','research.css'])
    js='\n'.join((SRC/file).read_text() for file in ['terminal.js','transition.js','update_status.js'])
    title='中国煤炭行业投资研究终端'
    page=f"""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title><style>{css}</style></head><body><div class="wrap">
<header class="topbar"><h1>中国煤炭行业 <span class="ac">投资研究终端</span></h1>
<div class="st"><span class="live"></span>最高监控频率 · 每周　·　数据截至 <b>{data[1]['meta']['updated']}</b>　·　<a href="framework.html">分析框架 ↗</a></div></header>
{global_ticker(book)}{update_status.render(book,data)}<nav class="tabs" id="tabs" aria-label="行业维度">{''.join(tabs)}</nav>
<main>{''.join(panels)}</main><footer class="foot">中国煤炭行业投资研究终端　·　每周最多一次取样 · 日期为原始观测或公告日期 · 日均量按周或月统计<a href="#00">返回行业总览 ↑</a></footer>
</div><script>{js}</script></body></html>"""
    OUT.mkdir(exist_ok=True)
    template=(SRC/'framework.template.html').read_text(encoding='utf-8')
    (OUT/'framework.html').write_text(framework.render(template,book,data),encoding='utf-8')
    (OUT/'index.html').write_text(page,encoding='utf-8')
    for n,name in enumerate(NAMES):
        target=f'index.html#0{n}'
        (OUT/f'0{n}_{name}.html').write_text(
            f'<!doctype html><meta charset="utf-8"><title>{name}</title>'
            f'<meta http-equiv="refresh" content="0;url={target}"><a href="{target}">{name}</a>',encoding='utf-8')
    weekly_history.save(archive,book['history'])
    print('Built',OUT/'index.html')


if __name__=='__main__':
    build()
