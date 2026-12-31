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


def assets(*files):
    return '\n'.join((SRC / name).read_text(encoding='utf-8') for name in files)


def topic_ui():
    """独立构建可从已有终端恢复公共层，页面专用样式始终取自 src。"""
    shared = BASE.parents[1] / 'common/topic-ui/topic.css'
    start, end = '/* TOPIC_BASE_START */', '/* TOPIC_BASE_END */'
    if shared.is_file():
        css = shared.read_text(encoding='utf-8')
    else:
        page = (OUT / 'index.html').read_text(encoding='utf-8')
        if page.count(start) != 1 or page.count(end) != 1 or page.index(start) > page.index(end):
            raise ValueError('无法从终端恢复公共样式，请检查 TOPIC_BASE 标记')
        css = page.split(start, 1)[1].split(end, 1)[0]
    return start + css + end + '\n' + assets('coal.css')


def page_template(name, **parts):
    template = assets(name + '.template.html')
    for key, value in parts.items():
        marker = '{{' + key + '}}'
        if template.count(marker) != 1:
            raise ValueError(f'{name} 模板标记缺失或重复 {marker}')
        template = template.replace(marker, value)
    return template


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
    render = (
        lambda: sectors.overview(data, book),
        lambda: sectors.resource(data[1], book["history"]["thermal"]["price"]),
        lambda: sectors.supply(data[2], data[1]),
        lambda: sectors.demand(data[3]),
        lambda: sectors.logistics(data[4], data[3]['season'], data[1]['coaldist']['imports']['weekly_proxy']),
        lambda: research.price(data[5], data),
        lambda: peers.render(data[6], data),
        lambda: transition.render(data[7], data),
    )
    for n, name in enumerate(NAMES):
        body = render[n]()
        tabs.append(f'<button data-d="{n}" class="{"on" if not n else ""}">0{n} {name}</button>')
        panels.append(f'<section class="panel study{" on" if not n else ""}" id="p0{n}">{body}</section>')
    ui = topic_ui()
    page = page_template(
        'index', styles=ui + '\n' + assets('layout.css', 'research.css'),
        updated=str(data[1]['meta']['updated']), ticker=global_ticker(book),
        status=update_status.render(book, data), tabs=''.join(tabs), panels=''.join(panels),
        scripts=assets('terminal.js', 'transition.js', 'update_status.js'),
    )
    template = page_template('framework', styles=ui + '\n' + assets('framework.css'))
    frame = framework.render(template, book, data)
    OUT.mkdir(exist_ok=True)
    (OUT/'framework.html').write_text(frame,encoding='utf-8')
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
