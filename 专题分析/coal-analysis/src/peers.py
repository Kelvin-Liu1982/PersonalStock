"""06 同煤种比较。财务金额以亿列报，经营销量以万吨列报。"""
from html import escape
from research import block, chart, sales_margins, table

COLORS=['#087b78','#ae7019','#4969a0']
NAMES=['企业总览','资源产能','成本竞争力','盈利能力','财务现金流','股东回报','估值比较','压力测试']


def metrics(raw):
    x=raw.copy()
    x['growth']=100*(x['profit']/x['previous']-1)
    x['profitRate']=100*x['profit']/x['revenue']
    x['cashRate']=100*x['cash']/x['revenue']
    x['surplus']=x['cash']-x['capex']
    x['rate']=100*x['surplus']/x['revenue']
    x['leverage']=100*x['debt']/x['assets']
    x['annualBalance']=x['annualCash']-x['annualCapex']
    x['cover']=x['annualBalance']/x['dividend']
    if x['income'] and x['volume']:
        x['price']=x['income']*10000/x['volume']
        x['unit']=x['cost']*10000/x['volume']
    if x['price'] and x['unit']:
        x['gross']=x['price']-x['unit']
        x['margin']=100*x['gross']/x['price']
    return x


def compare(group,*rows):
    head=''.join(f'<th style="--ink:{color}">{x["name"]}</th>' for x,color in zip(group,COLORS))
    body=''
    for label,key,*args in rows:
        unit,prefer=(args+['',''])[:2]
        vals=[x.get(key) for x in group]
        best=None
        if prefer and None not in vals:
            best=(max if prefer=='high' else min)(vals)
        cells=''
        for v in vals:
            tag='missing' if v is None else 'best' if v==best else ''
            value='待补' if v is None else escape(v) if isinstance(v,str) else f'{v:,.2f}{unit}'
            cells+=f'<td class="{tag}">{value}</td>'
        body+=f'<tr><th scope="row">{label}</th>{cells}</tr>'
    return f'<table class="peerTable"><thead><tr><th>指标</th>{head}</tr></thead><tbody>{body}</tbody></table>'


def bars(group,key,unit='%'):
    vals=[x[key] for x in group]
    lo=min(0,min(vals))
    span=max(vals)-lo if max(vals)>0 else -lo
    z=-lo/(span or 1)*100
    return '<div class="peerBars">'+''.join(
        f'<div><span>{x["name"]}</span><i><b style="left:{z+min(0,v)/(span or 1)*100}%;width:{abs(v)/(span or 1)*100}%;background:{color}"></b><em style="left:{z}%"></em></i><strong>{v:.2f}{unit}</strong></div>'
        for x,v,color in zip(group,vals,COLORS))+'</div>'


def simulation(group):
    def field(k,label,limits='',val=''):
        return f'<label>{label}<input name="{k}" type="number" step="any" {limits} value="{val}" placeholder="待补"></label>'
    pct='min="0" max="100"'
    common=field('shock','市场价变化（元/吨）','','0')+field('loss','销量降幅（%）',pct,'0')+field('cost','成本增加（元/吨）','min="0"','0')
    cards=''
    for x,color in zip(group,COLORS):
        params=field('vol','受影响外销量（万吨）','min="0"')+field('pass','价格传导（%）',pct)+field('margin','原单位贡献（元/吨）')+field('tax','边际所得税（%）',pct)+field('parent','归母占比（%）',pct)+field('convert','现金转化（%）',pct)
        if x['currency']=='港元':
            params+=field('fx','港元 / 人民币','min="0"')
        params+=field('annual','情景全年归母（亿）','min="0"')+field('market','权益市值（亿）','min="0"')+field('payout','情景分红率（%）','min="0"')
        cards+=f'''<div class="peerCase" style="--ink:{color}" data-profit="{x['profit']}" data-cash="{x['surplus']}">
        <h4>{x['name']} · 亿{x['currency']}</h4><div>{params}</div><output aria-live="polite"></output></div>'''
    return f'''<form class="peerSim"><div class="peerGrid">{common}</div>
    <div class="controls"><button type="button" data-demo="-100">演示跌价 100 元</button><button type="button" data-demo="100">演示涨价 100 元</button><button type="reset">恢复实绩</button></div>
    <p class="demoLabel" hidden>演示采用每家 100 万吨外销量、100% 传导、25% 税率、80% 归母及 90% 现金转化，港元换算假设 1.10。均为假设，编辑后按输入值重算。</p>
    <p>共同冲击作用于上半年外销业务，外销量及传导比例需逐家填写。无冲击时显示实绩。全年情景独立填报，市值与利润使用同一币种。</p>
    <div class="peerGrid">{cards}</div>
    <details><summary>计算方法与假设</summary><p>结算变化 = 不含税市场价变化 × 传导比例。税前变化（亿元）= 外销量 ×［（1 − 降幅）×（结算变化 − 成本增加）− 降幅 × 原单位贡献］÷ 10,000。首钢资源再折成港元。单位贡献按原售价减可变成本计算，仅减量时填写。税后变化分别乘归母占比和现金转化率，假定固定成本、非煤业务、其他税费及资本开支不变。</p>
    <p>情景 PE = 权益市值 ÷ 全年归母，情景股息率 = 全年归母 × 分红率 ÷ 权益市值。全年盈利需另行推演，避免把上半年直接翻倍。</p></details></form>'''


def panels(g,is_coke,d,data):
    def t(*rows):
        return compare(g,*rows)
    def two(*blocks):
        return '<div class="pair">'+''.join(blocks)+'</div>'
    unit='金额为亿元，首钢资源为亿港元' if is_coke else '金额为亿元人民币'
    headline=('首钢资源现金结余占收入比最高，平煤股份购建支出超过经营净流入' if is_coke else
              '陕西煤业归母利润增长最快，中国神华经营现金流占收入比最高')
    summary=('首钢资源的滚动股息率含特别股息。山西焦煤的经营现金流同比减少，需结合回款与营运资金判断。' if is_coke else
             '陕西煤业的利润增幅高于扣非增幅。中煤能源滚动 PE 较低，需同时考虑投资支出和非煤业务。')
    cards=''.join(f'''<article style="--ink:{color}"><h3>{x['name']} <small>{x['code']}</small></h3>
    <p>{x['model']}</p><strong>{x['profitRate']:.2f}%</strong> 归母净利 / 营收
    <div>归母同比 <b>{x['growth']:+.1f}%</b>　滚动 PE <b>{x['pe']:.2f}×</b></div></article>''' for x,color in zip(g,COLORS))
    hero=f'<div class="hero"><h2>{headline}</h2><p>{summary}</p></div><div class="peerGrid peerCards">{cards}</div>'
    yieldrow=('滚动股息率','yield','%')
    debt=('资产负债率','leverage','%','low')
    rate=('结余 / 营收','rate','%','high')
    growth=('归母同比','growth','%','high')
    profit=('归母 / 营收','profitRate','%','high')
    overview=hero+two(block('经营表现 · 2026 上半年','底色标出三家中最高的增速、利润占比、结余占比及最低的负债率',
        t(growth,profit,rate,debt,('披露 ROE','roe','%'))),
        block('股东回报与定价','分红按 2025 财年，估值按 2026 W52 取样。倍数高低不计分。',
        t(('分红率','payout','%'),('结余覆盖','cover','×'),yieldrow,('滚动 PE','pe','×'),('市净率','pb','×'))))
    overview+='<p>企业竞争力与投资吸引力均暂缓评分。分煤种成本、五年 ROIC 和正常化盈利待补。</p>'
    resource=two(block('矿山与产出','储量为 2025 年末，产量为 2026 上半年',
        t(('可采储量·亿吨','reserve'),('产品','product'),('产量·万吨','output'),('权益储量','equityReserve'),('储采比·年','life'))),
        block('产能与煤质','各列均为企业披露范围，资源量不替代可采储量。',
        ('<p>首钢资源三座矿井年末可采储量 4,866 万吨，上半年原焦煤产量 279 万吨，精焦煤产量 195 万吨。正式回收率需核对实际入洗量。</p><p>平煤股份按主要矿区合计，含非焦煤矿。核定产能、利用率及新增投产待补。山西焦煤集团与上市公司范围不同，集团储量未计入。</p>' if is_coke else
         '<p>神华 2026 年中保有可采储量升至 357.7 亿吨，资产范围已变动。陕西煤业陕北矿区贡献商品煤 5,785.24 万吨。中煤能源动力煤产量 5,841 万吨。</p><p>煤矿核定产能、利用率和新增投产计划待补。储采比需匹配同一范围的全年原煤产量。</p>')+
         '<a href="#p01">回看煤种与资源 →</a>'))
    scope=''.join(f'<p><b>{x["name"]}</b>　{x["scope"]}</p>' for x in g)
    price_note=('首钢资源每吨原焦煤生产成本 385 元，精焦煤加工费 47 元/吨，精焦煤含税售价 1,237 元/吨。精煤成本需将入洗原煤成本与洗选费用相加，扣除副产品抵减后除以精煤产量。' if is_coke else
        '神华自产煤生产成本 155 元/吨，陕煤原煤完全成本 282.84 元/吨。二者均不能替代销售成本。中煤售价取整，吨毛利为近似值。')
    cost=two(block('销售价格与成本','2026 上半年 · 元/吨 · 分母和交货地不同，不作成本排名',
        t(('业务范围','business'),('销量·万吨','volume'),('不含税售价','price'),('销售成本','unit'),('吨毛利','gross'),('业务毛利率','margin','%'))),
        block('口径差异','按同一业务的销售收入、成本与销量配对',scope+f'<p>{price_note}</p>'))
    cost+='<details class="evidence"><summary>核对收入与销售成本</summary>'+t(('收入·亿','income'),('成本·亿','cost'))+'<p>'+unit+f'。缺少匹配分母时不推算单位成本。{"首钢资源销量仅指自产精焦煤。" if is_coke else ""}</p>'
    if not is_coke:
        report=data[5]['settlement']['reports'][0]
        values=sales_margins(report,d['sales'])
        cost+=table('神华煤源|百万吨|毛利（亿元）|元/吨',[(name,f'{v:.1f}',f'{(a-b)/100:.2f}',f'{m:.2f}') for name,(v,a,b,m) in zip(['自产','外购','综合'],values)])+'<a href="#s53">核对 05 结算 →</a>'
    cost+='</details>'
    lines=[(x['name'],dict(labels=list(map(str,range(2021,2026))),vals=[round(v/x['annual'][0]*100,1) for v in x['annual']]),c) for x,c in zip(g,COLORS)]
    earnings=two(block('合并利润','2026 上半年 · '+unit,t(('营业收入','revenue'),('归母净利','profit'),('上年同期','previous'),('扣非归母','recurring'),growth,profit,('披露 ROE','roe','%'),('五年 ROIC','roic'))),
        block('五年归母利润走势','2021 年 = 100 · 比较各自变化幅度，受并表范围变动影响',chart(lines,50)+
            ('<p>首钢资源按期内利润及平均总权益披露 ROE，A 股为加权平均归母口径。</p>' if is_coke else '<p>神华的发电、运输和煤化工收益计入合并利润。矿山毛利只解释部分变化。</p>')))
    earnings+='<details class="evidence"><summary>五年归母利润原值 · '+unit+'</summary>'+table('财年|'+'|'.join(x['name'] for x in g),[(y,*[f"{x['annual'][i]:.2f}" for x in g]) for i,y in enumerate(range(2021,2026))])+'</details>'
    cash=two(block('经营现金流与购建支出','2026 上半年 · '+unit,t(('经营净流入','cash'),('上年同期','priorCash'),('购建付现','capex'),('简化结余','surplus'),('经营净流入 / 营收','cashRate','%','high'),debt)),
        block('简化现金结余 / 营收','经营现金流净额扣减购建长期资产付现，再除以收入',bars(g,'rate')+
            '<p>合并结余仍需覆盖债务偿还和少数股东分配。维持与扩张支出拆分、受限资金及净债务 / EBITDA 待补。</p>'+
            ('<p>首钢资源购建付现含设备等 1.84 亿港元及投资物业 0.60 亿港元。</p>' if is_coke else '')))
    dividends=two(block('归属同一财年的分红','2025 年 · '+unit,t(('经营净流入','annualCash'),('购建付现','annualCapex'),('简化结余','annualBalance'),('现金分红','dividend'),('分红率','payout','%'),('结余覆盖','cover','×'))),
        block('分红覆盖倍数','简化结余 ÷ 财年现金分红 · 低于 1 倍表示当年结余不足',bars(g,'cover','×')+
            ('<p>平煤股份结余为负。首钢资源 2025 年每股派 12 港仙，2026 年另派特别股息 27 港仙，不外推到后续年度。</p>' if is_coke else
             '<p>神华当年简化结余低于现金分红。中煤能源按中国准则归母利润计算分红率，国际准则下披露为 35%。</p>')+
            '<p>实际支付跨期，母公司可分配利润、五年分红率及回购待补。</p>'))
    market=two(block('周度估值快照','2026 W52 · 按上市证券取样，税前股息率',t(('滚动 PE','pe','×'),('市净率','pb','×'),yieldrow,('EV/EBITDA','ev'),('FCF收益率','fcfy'),('五年分位','rank'),('正常化 PE','norm'))),
        block('滚动市盈率','单位为倍 · 各市场最近披露的盈利期可能不同',bars(g,'pe','×')+
            ('<p>首钢资源滚动股息率包含特别分派，2025 年度每股股息按该周价格折算为 4.29%。平煤股份市净率较低，但滚动市盈率较高，需要检验利润恢复程度。</p>' if is_coke else
             '<p>中煤能源滚动倍数较低。神华与中煤同时发行 A、H 股，计算企业价值时需要分市场计价并统一汇率。</p>')+
            '<p>正常化盈利需分别设定跨周期量价、成本及非煤利润。五年平均利润只作历史参照。</p>'))
    return [overview,resource,cost,earnings,cash,dividends,market,simulation(g)]


def render(d,data):
    groups=[[metrics(x) for x in d['peers'] if x['group']==i] for i in range(2)]
    content=[panels(g,i,d,data) for i,g in enumerate(groups)]
    html='<div class="peerSwitch"><button data-peer="0" aria-pressed="true">动力煤企业</button><button data-peer="1" aria-pressed="false">炼焦煤企业</button><small>2026 H1 财报　·　W52 估值</small></div>'
    html+='<nav class="subnav" aria-label="企业比较">'+''.join(f'<a href="#s6{i}">{title}</a>' for i,title in enumerate(NAMES))+'</nav>'
    for i,title in enumerate(NAMES):
        heading=f'<h3>{title}</h3>' if i else ''
        html+=f'<section id="s6{i}" class="topic">{heading}<div data-group="0">{content[0][i]}</div><div data-group="1" hidden>{content[1][i]}</div></section>'
        if i==0:
            html+='<details class="evidence peerMethod"><summary>评价权重与公司财报</summary>'+methods(d)+'</details>'
    return html


def methods(d):
    html=block('企业竞争力 · 暂缓评分','拟定权重', '<p>资源 20%　成本 25%　盈利 20%　财务 20%　回报 15%</p><p>待补分煤种同口径成本、权益储量及五年投入资本回报率。</p>')
    html+=block('投资吸引力 · 暂缓评分','拟定权重','<p>竞争力 40%　当前估值 20%　正常化估值 15%　现金收益 15%　下行保护 10%</p><p>待补正常化盈利与下行假设。按历史和行业基准校准，不按三家名次打分。</p>')
    refs=''.join('<div class="citations"><b>'+x['name']+'</b>'+''.join(f'<a href="{escape(url)}" target="_blank" rel="noopener">{name} ↗</a>' for name,url in x['urls'].items())+'</div>' for x in d['peers'])
    return '<div class="pair">'+html+'</div>'+refs
