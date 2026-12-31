"""煤炭研究终端复用的导航、图表、章节和数据明细。"""
from datetime import date
from html import escape
import json


def table(head, rows):
    headers = ''.join(f'<th scope="col">{escape(x)}</th>' for x in head.split('|'))
    body = ''.join('<tr>'+''.join(f'<td>{escape(str(x))}</td>' for x in row)+'</tr>' for row in rows)
    return f'<div class="scrolltable" tabindex="0"><table><thead><tr>{headers}</tr></thead><tbody>{body}</tbody></table></div>'


def trend(series, step, color='#117d83', gap=None, unit='', label_all=False):
    return chart([('观测值',series,color)],step,gap,unit,label_all)


def chart(lines,step,gap=None,unit='',all_labels=False):
    def time(label):
        if label.startswith('W'):
            return int(label[1:])*7
        return int(label.strip('EQ月'))
    data=[]
    for title,series,color in lines:
        assert len(series['labels'])==len(series['vals'])
        pairs=list(zip(series['labels'],series['vals']))
        if '-' in pairs[0][0]:
            # ISO 周内最后一次可用观测；不插值，不把周点当周均。
            weekly={}
            for label,v in sorted(pairs):
                week=date.fromisoformat('2026-'+label).isocalendar()[1]
                weekly[f'W{week:02d}']=v
            pairs=list(weekly.items())
            gap=7
        points=[[time(l),l,v] for l,v in pairs]
        assert all(a[0]<b[0] for a,b in zip(points,points[1:]))
        data.append(dict(title=title,color=color,points=points))
    config=escape(json.dumps(dict(lines=data,step=step,gap=gap,unit=unit,all=all_labels),ensure_ascii=False))
    key=''.join(f'<span style="color:{c}">● {name}</span>　' for name,s,c in lines) if len(lines)>1 else ''
    labels='。'.join(line['title']+' '+', '.join(f'{l} {v}{unit}' for x,l,v in line['points']) for line in data)
    return (f'<div class="lineplot"><div class="plotkey">{key}</div>'
            f'<canvas tabindex="0" role="img" aria-label="{escape(labels)}" data-chart="{config}"></canvas>'
            '<output hidden></output></div>')


def outlook(cs):
    labels,vals=cs['share_labels'],cs['share_vals']
    return chart([('历史统计',dict(labels=labels[:3],vals=vals[:3]),'#173d56'),
                  ('国家能源集团情景',dict(labels=labels[4:],vals=vals[4:]),'#0d8583'),
                  ('中石化经研院情景',cs['sinopec'],'#a36d12')],20,unit='%')


def block(title, sub, body, full=False):
    return f'<article class="box{" wide" if full else ""}"><h4>{title}</h4><div class="sub">{sub}</div>{body}</article>'


def subnav(n, names, anchors=None, *, label="专题导航"):
    anchors = range(len(names)) if anchors is None else anchors
    nav=''.join(f'<a href="#s{n}{i}">{name}</a>' for i,name in zip(anchors,names))
    return f'<nav class="subnav" aria-label="{label}">{nav}</nav>'


def lead(n, names, headline, note, *, anchors=None):
    return (subnav(n, names, anchors) +
            f'<div id="s{n}0" class="hero"><h2>{headline}</h2><p>{note}</p></div>')


def value(t):
    return str(t['v'])+t.get('u','')


def readings(items):
    return '<dl class="readings">'+''.join(
        f'<div><dt>{escape(t["k"])}</dt><dd>{escape(value(t))}</dd></div>' for t in items)+'</dl>'


def evidence(obj):
    if isinstance(obj,tuple):
        return table(*obj)
    if isinstance(obj,str):
        return '<p>'+escape(obj)+'</p>'
    if isinstance(obj,list):
        if obj and isinstance(obj[0],dict) and 'k' in obj[0]:
            return table('指标|数值|期间与口径',[(t['k'],value(t),t.get('sn') or ' · '.join([t.get('d',''),t.get('p','')])) for t in obj])
        return ''
    return ''.join(evidence(v) for k,v in obj.items() if isinstance(v,(dict,list)) or k.endswith('note'))


def topic(anchor,title,blocks,*sources,more=""):
    detail=''.join(evidence(s) for s in sources)+more
    if detail:
        detail='<details class="evidence"><summary>查看数据明细与口径</summary>'+detail+'</details>'
    return f'<section id="s{anchor}" class="topic"><h3>{title}</h3><div class="pair">'+''.join(blocks)+'</div>'+detail+'</section>'


def stack(pairs):
    colors=['#137e85','#b27d26','#58778e','#805b84','#93a5af']
    total=sum(v for k,v in pairs)
    segments=''.join(f'<span style="background:{c};width:{v/total*100}%">{f"{v/total:.1%}" if v/total>.18 else ""}</span>' for (k,v),c in zip(pairs,colors))
    legend=''.join(f'<span style="border-color:{c}">{k} {v:g}</span>' for (k,v),c in zip(pairs,colors))
    return f'<div class="stack">{segments}</div><div class="stackkey">{legend}</div>'


def lane(title,period,number,metric,pairs,caption,link,action):
    steps=''.join(f'<div><small>{label}</small><b>{v}</b></div>' for label,v in pairs)
    return f"""<article><header><h3>{title}</h3><small>{period}</small></header>
    <strong>{number}</strong> {metric}<div class="conversion">{steps}</div>
    <p>{caption}</p><a href="#s{link}">{action} →</a></article>"""
