"""煤炭研究专题。图形按容器定位，标签用 HTML 保持字号。"""
from datetime import date
from html import escape
from math import ceil
import re


def table(head, rows):
    headers = ''.join(f'<th scope="col">{escape(x)}</th>' for x in head.split('|'))
    body = ''.join('<tr>'+''.join(f'<td>{escape(str(x))}</td>' for x in row)+'</tr>' for row in rows)
    return f'<div class="scrolltable" tabindex="0"><table><thead><tr>{headers}</tr></thead><tbody>{body}</tbody></table></div>'


def trend(series, step, color='#117d83', gap=None, unit='', label_all=False):
    return chart([('观测值',series,color)],step,gap,unit,label_all)


def chart(lines,step,gap=None,unit='',all_labels=False):
    import json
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


def group(anchor, title, blocks, data, keys):
    more = []
    for key in keys.split():
        item=data[key]
        more.append(table('指标|数值|期间与定义',[(t['k'],t['v']+' '+t['u'],t['sn']) for t in item['tiles']]))
        if key=='yield':
            more.append(table('股息率样本|12 月 24 日',[(r['name'],f'{r["val"]}%') for r in item['bars']]))
        more.append('<p>' +escape(item['note'])+'</p>')
    return (f'<section id="{anchor}" class="topic"><h3>{title}</h3><div class="pair">'+''.join(blocks)+
            '</div><details class="evidence"><summary>查看数据明细与口径</summary>'+''.join(more)+'</details></section>')


def weekly_change(tile):
    # 只取原始样本中紧随“周”或“周环比”的绝对变化，排除括号里的同比或百分比。
    match=re.search(r'周(?:环比)?\s*([+−-]?[0-9.]+)(?=pct|（|\s|$)',tile['sn'])
    if not match:
        raise ValueError(f'{tile["k"]} 缺少周变化量')
    return float(match[1].replace('−','-'))


def subnav(n, names, anchors=None):
    anchors = range(len(names)) if anchors is None else anchors
    nav=''.join(f'<a href="#s{n}{i}">{name}</a>' for i,name in zip(anchors,names))
    return f'<nav class="subnav" aria-label="专题导航">{nav}</nav>'


def lead(n, names, headline, note, metrics, *, anchors=None):
    facts=''.join(f'<a href="#s{n}{i}"><span>{name}</span><strong>{value}</strong><small>{desc}　↘</small></a>' for i,name,value,desc in metrics)
    return (subnav(n,names,anchors)+
            f'<div id="s{n}0" class="hero"><h2>{headline}</h2><p>{note}</p></div>'+
            (f'<div class="facts">{facts}</div>' if facts else ''))


def range_plot(lo,hi,mid,baseline,caption):
    left,right = min(lo,baseline),max(hi,baseline)
    scale=lambda v: 10+80*(v-left)/(right-left)
    return f'''<div class="interval">
    <div class="rail"></div><div class="band" style="left:{scale(lo)}%;width:{scale(hi)-scale(lo)}%"></div>
    <span class="bound" style="left:{scale(lo)}%">{lo:g}</span>
    <span class="bound" style="left:{scale(hi)}%">{hi:g}</span>
    <span class="reference" style="left:{scale(baseline)}%">{caption}</span>
    <b style="left:{scale(mid)}%">{mid:g}</b></div>'''


def settlement(report):
    volumes,prices=report['volumes'],report['prices']
    if len(volumes)!=len(prices) or not report['volume'] or abs(sum(volumes)-report['volume'])>1e-6:
        raise ValueError('煤源销量或分项范围不匹配')
    weights=[v/report['volume'] for v in volumes]
    actual=report['income']/report['volume']
    check=sum(w*p for w,p in zip(weights,prices))
    return actual,check,weights


def price_effects(current,previous):
    now,_,weights=settlement(current)
    before,_,base=settlement(previous)
    change=sum(w*(p-q) for w,p,q in zip(base,current['prices'],previous['prices']))
    mix=sum((w-b)*p for w,b,p in zip(weights,base,current['prices']))
    return change,mix,now-before-change-mix


def settlement_panel(data):
    current,previous=data['reports']
    effect,mix,other=price_effects(current,previous)
    delta=settlement(current)[0]-settlement(previous)[0]
    html='''<section class="topic" id="s53"><div class="balancehead"><h3>中国神华 · 从销售收入核对实现售价</h3>
    <div class="controls">'''
    for i,r in enumerate(data['reports']):
        html+=f'<button data-report="{i}" aria-pressed="{str(i==0).lower()}">{r["period"]}</button>'
    html+='</div></div>'
    for i,r in enumerate(data['reports']):
        now,check,weights=settlement(r)
        rows=[(label,f'{v:.1f}',f'{w:.1%}',p) for label,v,w,p in zip(data['labels'],r['volumes'],weights,r['prices'])]
        html+=f'<div class="pair" data-statement="{i}"{ " hidden" if i else ""}>'
        html+=block('不含税实现售价',r['period']+' · 煤炭业务包含内部销售',
            f'<div class="realprice">{now:.2f} <small>元/吨</small></div>'+
            f'<p>销售收入 {r["income"]:,} 百万元 ÷ 销量 {r["volume"]:.1f} 百万吨。报告披露均价 {r["reported"]} 元/吨。</p>'+
            table('复核项目|元/吨',[('分煤源加权均价',f'{check:.2f}'),('收入回算减分项加权',f'{now-check:+.2f}')]))
        html+=block('销量与分煤源售价','销量为百万吨，价格为不含税元/吨。四项互不重叠。',
            table('煤源|销量|占比|均价',rows)+'<p>其他自产动力煤不能全部归为现货。分项销量及单价有取整，差额保留。</p>')+'</div>'
    html+=block('两期均价变化 · 2026 上半年对比上年重述同期','元/吨 · 按上期销量结构计算价格影响，再按本期价格计算结构影响',
        table('分项价格变化|销量结构变化|未解释差额变化|实际均价变化',[[f'{x:+.2f}' for x in (effect,mix,other,delta)]])+
        f'<p>按未取整数据计算后分别显示。分项价格含煤质、交付地与合同组合变化，不能归因于秦港现货单一因素。<a href="{data["source"]}" target="_blank" rel="noopener">半年报原表 ↗</a>　<a href="#s62" data-peer-target="0">查看吨煤成本与毛利 →</a></p>',True)
    return html+'</section>'


def price(d,all_data):
    from sectors import lane,topic,readings,stack,value
    lp,sp=d['longpro']['series'],d['spot']['series']
    contract,spot=lp['vals'][-1],sp['vals'][-1]
    upper,lower=[r['val'] for r in d['policy']['bars'][1:]]
    gz,_,ship=[r['val'] for r in d['south']['bars']]
    port=spot
    net=gz-port-ship
    lo,hi=[v-port-ship for v in d['south']['quote']]
    assert lo<=net<=hi
    coal=all_data[1]['coaldist']
    ratio=coal['ratio']
    border=coal['imports']['weekly_proxy']
    hot=all_data[3]['steel']['hotmetal']
    stock=all_data[4]['stock']['coking']['tiles']
    coke=all_data[6]['coke']
    main=ratio['coking_price']
    change=main-ratio['prev_coking']
    auction=d['auction']
    def links(sources):
        return '<div class="citations">'+''.join(f'<a href="{escape(url)}" target="_blank" rel="noopener">{name} ↗</a>' for name,url in sources.items())+'</div>'
    html=lead(5,['价格判断','动力煤','焦煤与焦炭','企业结算','区域价差','指数与采购','政策范围'],
        f'秦港动力煤周变化 {spot-sp["vals"][-2]:+} 元/吨，京唐港主焦煤周变化 {change:+} 元/吨',
        '动力煤看合同调价和实际兑现量，炼焦煤看配煤成本与焦化利润。两港报价反映市场变化，企业收入按同一业务范围的销售额和销量核对。',[])
    html+='<div class="pair coalroutes">'+lane('动力煤 · 现货与长协','W52 · 秦港 Q5500',f'{spot-contract:+,} 元/吨','现货减 12 月年度长协',
        [('现货平仓',f'{spot:,}'),('长协月价',f'{contract:,}'),('现货溢价',f'{spot/contract-1:.1%}')],
        f'单位为元/吨。长协月价环比 {contract-lp["vals"][-2]:+} 元/吨，实际销量中长协占比越高，短期现货变化的直接影响通常越小。',53,'核对企业实现售价')+lane(
        '炼焦煤 · 主焦煤报价','W52 · 京唐港山西煤',f'{main:,} 元/吨','港口主焦煤报价',
        [('上周报价',f'{ratio["prev_coking"]:,}'),('本周变化',f'{change:+}'),('吨焦利润',coke['tiles'][0]['v'])],
        '单位为元/吨。吨焦利润来自独立焦企样本，按吨焦计。港口牌价与焦企采购成本的差异受配比、运费和结算期影响。',52,'查看焦化采购与成交')+'</div>'
    html+=topic(51,'动力煤 · 区分现货变化和合同调价',[
        block('秦皇岛港现货平仓价','山西产 Q5500 · 周五收市 · 元/吨',trend(sp,25,label_all=True)+
            f'<p>W49 至 W52，现货减当月长协由 {sp["vals"][0]-contract} 扩至 {spot-contract} 元/吨。按大同证券周报核对，节假日取当周最后有效报价。<a target="_blank" rel="noopener" href="{escape(d["spot"]["source"])}">{escape(d["spot"]["source_label"])}</a>。</p>'),
        block('年度长协逐月执行价','秦港 Q5500 · 2026 年 · 元/吨',trend(lp,10,'#a36d12')+
            f'<p>年内区间 {min(lp["vals"])}–{max(lp["vals"])} 元/吨。年度合同逐月调价，另签的月度合同价格与实际兑现量待补。</p>'),
        block('签约、履约和已售结构','比例的分母不同，不能互相替代',
            table('指标|观察值|统计分母',[('中煤能源 · 2026 签约','75%','自有资源'),('行业 · 2026 前三季度履约','≥95%（待核）','应履约量范围待核'),('神华 · 2026 上半年电煤中长期','68.9%','全部煤炭销量'),('神华 · 2026 三季度电煤中长期','79.29%','自产煤销量')])+
            '<p>传导到收入需核对每批交付地、煤质调整、实际结算数量和确认月份。全国履约率不能代入企业售价。</p>',True)],
        d['spot']['tiles'][:1],d['gap']['tiles'],d['share']['tiles'][:2],d['company']['tiles'])
    html+=topic(52,'炼焦煤 · 从竞拍成交到焦化利润',[
        block('主焦、配煤与进口报价','各品级、币种与交付点分列，不直接相减',
            table('品种|地点与条款|价格',[
                ('山西主焦煤','W52 京唐港',f'{main:,} 元/吨'),*d['blend']['rows'],
                ('蒙 5 原煤','W51 甘其毛都',border['price']+' 元/吨'),('澳洲峰景主焦','W52 海运 CFR',value(all_data[4]['imports']['cfr'][2]))])+
            '<p>同一可行配煤方案下，按干基配比加权到厂价，再乘吨焦耗干煤量。灰硫、黏结性、洗选回收率及签单到货批次待核。<a href="#s45">试算到厂成本 →</a></p>'),
        block('独立焦企吨焦利润','元/吨焦 · Mysteel 全国独立焦化厂周度样本',trend(coke['series'],50,'#a36d12',label_all=True)+
            '<p>W51 河北、山东湿熄焦和干熄焦分别提涨 50、55 元/吨。样本利润还受原料成本影响，不能将利润变化全部归于提涨。</p>'),
        block('山西线上竞拍','W52 周内一次观测 · 12 月 23 日上午 · 万吨',
            table('挂牌|成交|未成交|流拍率',[[auction['offered'],auction['sold'],f'{auction["offered"]-auction["sold"]:.1f}',f'{1-auction["sold"]/auction["offered"]:.1%}']])+
            '<p>仅反映该次统计截点。分煤种成交价、实际到货和结算周待补。</p>'+links({'Mysteel 竞拍统计':auction['source']})),
        block('下游采购验证','W52 · 钢厂盈利率为样本中盈利钢厂占比',
            readings([hot[0],hot[-1],stock[0],stock[1]])+
            '<p>焦企补库与钢厂库存基本持平同时出现，尚不能判断全行业同步补库。<a href="#s41">查看节点库存 →</a></p>')],
        hot,stock,coke['tiles'][:2],d['blend']['note'],more=links({'配煤出厂规格及报价':d['blend']['source']}))
    html+=settlement_panel(d['settlement'])
    reg=d['region']
    html+=topic(54,'区域价差 · 运输费用能否覆盖',[
        block('秦港至广州港 · 扣海运后','W52 · Q5500 · 元/吨 · 色带表示报价范围',
            range_plot(lo,hi,net,0,'零点')+f'<p>广州港中值 {gz:,} − 秦港 {port:,} − 海运 {ship} ＝ {net:+.1f} 元/吨。秦港取 12 月 25 日，广州港和海运费取 12 月 24 日。周内异日价差不代表可交易利润。</p>'),
        block('进口投标与内贸到岸','W52 · 华南 · 元/吨 · 进口减内贸',
            table('热值|进口投标|内贸到岸|报价差',[(r['name'],r['imp'],r['dom'],r['imp']-r['dom']) for r in d['imspread']['rows']])+
            '<p>动力煤投标价低于内贸到岸价，到厂税费和交期待核。此价差不能用于判断进口焦煤能否替代。<a href="#s44">核对报价条款 →</a></p>'),
        block('坑口到秦港 · 未扣运输','W52 · 坑口 12-24，秦港 12-25 · 榆林按 5,500 ÷ 5,800 折价 · 元/吨',table('来源|坑口原价|折至 Q5500|秦港减折算价',[
            (r['name'],r['val'],f'{r["val"]*5500/q:.1f}',f'{spot-r["val"]*5500/q:+.1f}') for r,q in zip(reg['levels'][1:],[5800,5500,5500])])+
            '<p>热值折算未覆盖硫分、灰分、运力和税基差异。完整运杂费待补。</p>',True)],
        d['south']['tiles'],reg['tiles'],d['imspread']['tiles'][:2])
    index_spot=[d['index']['bars'][1]['val'],d['cci']['bars'][0]['dom'],d['cci']['bars'][0]['imp']]
    bspi=d['index']['bars'][2]['val']
    html+=topic(55,'指数与采购 · 先核对样本和权重',[
        block('Q5500 的不同价格','W52 · 元/吨 · 同周取样日不同',
            table('口径|报价|用途',[('秦港现货平仓',spot,'港口市场'),('CCTD 环渤海',index_spot[1],'现货参考'),('CCI',index_spot[2],'现货参考'),('BSPI 现货分项',index_spot[0],'指数分项'),('BSPI 综合',bspi,'含长协')])+
            f'<p>三项现货指数极差 {max(index_spot)-min(index_spot)} 元/吨。本期 BSPI 综合价＝{index_spot[0]:,} × 10% ＋ {contract} × 90%。权重属于指数编制规则。</p>'),
        block('CECI 沿海采购结构','W51 · 电厂采购样本 · 占采购量比例',stack([(r['name'],r['val']) for r in d['ceci']['bars']])+
            '<p>沿海 Q5500 综合 819 元/吨，现货 1,029 元/吨。采购结构不能作为煤企销售结构。NCEI 下水 Q5500 另取 W50，777 元/吨。</p>'),
        block('同热值指数对照','W52 · 元/吨',table('热值|CCI|CCTD|CCI 减 CCTD',[(r['name'],r['imp'],r['dom'],r['imp']-r['dom']) for r in d['cci']['bars']])+
            '<p>Q5500 与 Q5000 的 CCTD 价差为 111 元/吨。<a href="#s11">查看等热值折算 →</a></p>'),
        block('国际动力煤参考','美元/吨 · 各报价不作直接排名',readings([d['intl']['tiles'][i] for i in (0,1,3)])+'<p>NEWC 和 ICI 取 W51，俄罗斯报价取 W52。比较前须统一热值、海运、保险及汇率。</p>')],
        d['cci']['tiles'],d['ceci']['tiles'],d['heat']['tiles'])
    html+=topic(56,'政策范围 · 品种、地点与合同期限',[
        block('国产动力煤中长期交易','发改价格〔2022〕303 号 · 2022 年 5 月起 · 含税元/吨',
            table('交付点|热值|合理区间',[('秦皇岛港下水','Q5500','570–770'),('山西出矿','Q5500','370–570'),('陕西出矿','Q5500','320–520'),('蒙西出矿','Q5500','260–460'),('蒙东出矿','Q3500','200–300')])+
            '<p>区间按对应交付点适用。进口煤与炼焦煤不套用这组区间。</p>'),
        block('秦港 Q5500 · 合同与现货分开看','色带为中长期交易区间 · 元/吨',
            range_plot(lower,upper,contract,spot,'现货参考')+
            f'<p>12 月长协距上沿 {upper-contract} 元/吨。W52 现货较中长期上沿高 {spot/upper-1:.1%}，只作比较。</p><p>2022 年第 4 号公告另列现货交易情形。需核实实际售价是否超上沿 50%、是否有正当理由等条件，单笔报价不足以判断合规。</p>'),
        block('履约、进口与来源国政策','文件生效期与观察期分列，具体合同和税号须单独核对',
            table('时间|适用对象|跟踪事项',[
            ('2026 年 1 月起','中国进口关税','按原产地、税号及协定核定，具体税率待补'),
            ('2026 年 8 月','印尼出口税表态','当年暂缓，后续提议不计入已发生成本'),
            ('2026 年 12 月起','能源保供中长期合同','第 50 号令施行，区分签订与实际履行'),
            ('2027 合同年度','电煤供需双方','需求方原则上 ≥ 核定需求量 80%，供应方原则上 ≥ 自有资源量 75%')])+
            links(d['rules']),True)],d['contract']['tiles'][:2],('现货均价相对中长期上沿|一季度|二季度|三季度|四季度',[['2026 年']+[f'{v:+.1f}%' for v in d['deviation']['series']['vals'][:3]]+['未结束，待核']]))
    return html


def sales_margins(report, sales):
    settlement(report)
    own,trade=sales[report['period']]
    if own[0]+trade[0]!=report['income'] or len(report['volumes'])!=4:
        raise ValueError('销售收入或煤源分类与 05 不一致')
    volumes=report['volumes']
    rows=[]
    for volume,(income,cost) in zip([sum(volumes[:3]),volumes[3],report['volume']],
                                    [own,trade,(report['income'],own[1]+trade[1])]):
        if volume<=0 or income<=0:
            raise ValueError('销量或收入缺失')
        rows.append((volume,income,cost,(income-cost)/volume))
    return rows


