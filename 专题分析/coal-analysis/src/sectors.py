"""行业总览及煤炭专题。所有专题共用明细、图表和页内导航。"""
from html import escape
from datetime import date
from research import block, table, trend, chart, lead, outlook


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


def bars(labels,values,unit='',digits=1):
    top=max(values)
    assert min(values)>=0 and top>0
    return '<div class="columns">'+''.join(
        f'<div><strong>{v:,.{digits}f}{unit}</strong><i style="height:{v/top*105}px"></i><span>{k}</span></div>'
        for k,v in zip(labels,values))+'</div>'


def stack(pairs):
    colors=['#137e85','#b27d26','#58778e','#805b84','#93a5af']
    total=sum(v for k,v in pairs)
    segments=''.join(f'<span style="background:{c};width:{v/total*100}%">{f"{v/total:.1%}" if v/total>.18 else ""}</span>' for (k,v),c in zip(pairs,colors))
    legend=''.join(f'<span style="border-color:{c}">{k} {v:g}</span>' for (k,v),c in zip(pairs,colors))
    return f'<div class="stack">{segments}</div><div class="stackkey">{legend}</div>'


def growth(items):
    bound=max(abs(v) for k,v in items)
    return '<div class="growth">'+''.join(
        f'<div><span>{name}</span><i><b style="left:{50+min(0,v)*48/bound}%;width:{abs(v)*48/bound}%;background:var(--{"down" if v<0 else "up"})"></b></i><strong>{v:+.1f}%</strong></div>'
        for name,v in items)+'</div>'


def heat_equivalent(price, heat, target=5500):
    return price*target/heat


def lane(title,period,number,metric,pairs,caption,link,action):
    steps=''.join(f'<div><small>{label}</small><b>{v}</b></div>' for label,v in pairs)
    return f"""<article><header><h3>{title}</h3><small>{period}</small></header>
    <strong>{number}</strong> {metric}<div class="conversion">{steps}</div>
    <p>{caption}</p><a href="#s{link}">{action} →</a></article>"""


def price_ratio_rows(ratio,prices):
    rows=[]
    for prefix,field in [('prev_','prev_coking'),('','coking_price')]:
        week=date.fromisoformat(ratio[prefix+'date']).strftime('%G-W%V')
        thermal=prices.get(week)
        coke=ratio[field]
        rows.append((week,f'{coke:,}',f'{thermal:,.0f}' if thermal else '待补',
                     f'{coke/thermal:.2f}' if thermal else '待补'))
    return rows


def resource(d,prices):
    a,b,q,m=[d[k] for k in ('reserves','coaldist','quality','mining')]
    p,imp,ratio=b['production'],b['imports'],b['ratio']
    cm=b['coking_clean_monthly']
    sample=cm['sample']
    sl=sample['latest']
    sp=q['spread']
    weekly={}
    for stamp,h,l in sorted(zip(sp['labels'],sp['q5500'],sp['q5000'])):
        week=date.fromisoformat(d['meta']['updated'][:4]+'-'+stamp).strftime('W%V')
        weekly[week]=(h,l)
    weeks=list(weekly)
    hi,lo=weekly[weeks[-1]]
    premium=hi-heat_equivalent(lo,5000)
    raw,clean=p['coking_raw'][-1],p['coking_clean'][-1]
    html=lead(1,['商品边界','动力煤','炼焦煤','洗选核算','资源接续','开采条件'],
        f'每吨 Q5000 折合 {5000/7000:.3f} 吨标准煤，炼焦原煤的可售产出仍待核实',
        '动力煤按收到基低位热值比较单位能量成本。炼焦煤先核对入洗量和各产品去向，再按灰硫、挥发分与黏结性判断配煤价值。',[])
    html+='<div class="pair coalroutes">'+lane('动力煤 · 等热值比价',f'CCTD 环渤海 · {weeks[-1]}',
        f'{premium:+.1f} 元','每吨 Q5500 的等热值溢价',
        [('Q5000 原价',f'{lo:,}'),('折至 Q5500',f'{heat_equivalent(lo,5000):,.1f}'),('Q5500 原价',f'{hi:,}')],
        f'每实物吨价差 {hi-lo} 元。扣除热值差异后，高热值煤相对溢价 {hi/heat_equivalent(lo,5000)-1:.2%}，未计运费和锅炉效率。',11,'查看周度价差')+lane(
        '炼焦煤 · 原煤与精煤',f'{p["years"][-1]} 年 · 全国',f'{clean/raw:.1%}','精煤产量占炼焦原煤产量',
        [('炼焦原煤',f'{raw:.2f} 亿吨'),('实际入洗量','待补'),('炼焦精煤',f'{clean:.2f} 亿吨')],
        '两项全国产量之比仅供观察。计算回收率还需同批次入洗量，核算可售量还需中煤、煤泥等产品去向。',13,'核对洗选物量')+'</div>'
    heatrows=[(w,f'{h:,}',f'{l:,}',h-l,f'{heat_equivalent(l,5000):,.1f}',f'{h-heat_equivalent(l,5000):+.1f}') for w,(h,l) in weekly.items()]
    def series(vals):
        return dict(labels=weeks,vals=vals)
    html+=topic(11,'动力煤 · 每吨煤买到多少热量',[
        block('同一市场的两档报价','环渤海现货参考价 · 元/实物吨 · 缺周断开',chart([
            ('Q5500',series([v[0] for v in weekly.values()]),'#137e85'),
            ('Q5000',series([v[1] for v in weekly.values()]),'#ac721a')],40,7)),
        block('剔除热值差异后的价差','元/吨 · 正值表示 Q5500 更贵，负值表示更便宜',
            trend(series([round(h-heat_equivalent(l,5000),2) for h,l in weekly.values()]),4,gap=7)),
        block('折算到同一热值','按标称收到基低位热值折算 · 仅比较燃料价格',
            table('品级|吨标煤/实物吨|元/吨标煤|元/Q5500 等价吨',[(f'Q{k}',f'{k/7000:.3f}',f'{heat_equivalent(v,k,7000):,.1f}',f'{heat_equivalent(v,k):,.1f}') for k,v in [(5500,hi),(5000,lo)]])+
            f'<p>资源口径硫分 {q["sulfur"]["thermal_s"]}%、灰分 {q["sulfur"]["thermal_ash"]}%，具体批次需另取化验值。</p><p>标准煤量＝实物量 × 热值 ÷ 7,000 千卡/千克。热值以 MJ/kg 表示时，分母改为 29.3076。到厂采购还需考虑水分、灰硫约束及单位热量运费。 <a href="#p05">查看价格政策 →</a></p>'),
        block('商品煤历史热值','全国历史均值 · MJ/kg · 2022 年起待补',
            trend(dict(labels=q['calorific']['years'],vals=q['calorific']['vals']),.1)+
            f'<p>2021 年为 {q["calorific"]["vals"][-1]} MJ/kg，折标约 {q["calorific"]["vals"][-1]/29.3076:.3f} 吨/吨，仅作历史参考。</p>')],
        
        '每周取最后一组配对报价。等热值价差＝Q5500 报价 − Q5000 报价 × 5,500 ÷ 5,000。W49 缺数。',('采样周|Q5500|Q5000|原价差|低卡折算价|等热值价差',heatrows))
    html+=topic(12,'炼焦煤 · 精煤供给与配煤约束',[
        block('全国炼焦精煤产量','汾渭 / iFinD · 万吨 · 11 月待补',table('期间|产量|同比',[(cm[t+'label'],f'{cm[v]:,}',f'{cm[y]:+.1f}%') for t,v,y in [('prev_','prev','prev_yoy'),('month_','value','yoy'),('cum_','cum','cum_yoy')]])+
            '<p>此处跟踪产量。00 使用中焦协国内供应量，两组累计值存在取整或统计差异，各自保留原值。</p>'),
        block('矿山样本的周度变化','523 家矿山 · 周内日均精煤产量，万吨/日',
            trend(dict(labels=sample['labels'],vals=sample['daily']),.4,gap=7)+
            f'<p>W52 较上周 {sl["wow"]:+.1f} 万吨/日，利用率 {sl["util"]}%（{sl["util_chg"]:+.1f} 个百分点）。样本不外推全国。</p>'),
        block('配煤需要哪些品质数据','资源平均值只能作背景，比较商品需同品级、同检测基准',
            table('指标|已有参考|商品煤待补项',[('硫分',f'{q["sulfur"]["coking_s"]}% · 资源','全硫及基准'),('灰分','待补','干基灰分'),('挥发分','待补','干燥无灰基挥发分'),('黏结性','待补','黏结指数 G')])+
            '<p>喷吹煤用于高炉喷吹，单列用途。主焦煤在配煤中的替代比例不能由热值换算。</p>'),
        block('跨品种价格观察','京唐港主焦煤与秦港 Q5500 · 元/吨',table('采样周|主焦煤|Q5500|比价',price_ratio_rows(ratio,prices))+
            '<p>秦港取 05 同周平仓报价，环渤海参考价仅用于热值比较。比价只反映相对价格，不能解释为配煤替代率。</p>')],d['caveats'][5],d['caveats'][7])
    html+=topic(13,'洗选核算 · 从原煤到出厂商品',[
        block('原煤按用途分组','2025 年 · 亿吨 · 其他原煤包含多种用途',stack([('炼焦原煤',raw),('其他原煤',p['thermal_other'][-1])])+table('年度|全部原煤|炼焦原煤|精煤产出',zip(p['years'],p['total'],p['coking_raw'],p['coking_clean']))+'<p>精煤由洗选产生，不能与原煤相加。2024 年炼焦原煤、精煤按同比反推。</p>'),
        block('洗选物量核对','2025 年全国全部煤种 · 同一批次按统一水分基准核算',
            table('环节|已有数据或待补项',[('全部原煤入洗',f'约 {q["wash"]["tons"]} 亿吨 · 入洗率 {q["wash"]["rate"]}%'),('炼焦原煤入洗','待补 · 分煤种入洗量'),('洗选产物','待补 · 精煤、中煤、煤泥、矸石及损耗'),('可售商品','待补 · 直销原煤和各可售产品量')])+
            '<p>入洗率＝入洗量 ÷ 原煤量。精煤回收率＝精煤量 ÷ 对应入洗量。全煤种入洗率不能代入炼焦煤回收率。</p>'),
        block('进口按海关煤种拆分','2026 年 · 万吨 · 非炼焦煤包含无烟煤，炼焦煤包含可能需再洗选的原煤',
            table('月份|非炼焦煤|炼焦煤|煤及褐煤合计',[(mo,f'{t:,.2f}',f'{c:,.2f}',f'{v:,.1f}') for mo,t,c,v in zip(imp['months'],imp['thermal'],imp['coking'],imp['total'])])+
            '<p>非炼焦煤只能作为动力煤进口代理，喷吹及其他用途拆分待补。进口原煤洗出的精煤若已计入国内供应，需剔除重复部分。 <a href="#s01">查看月度平衡 →</a></p>',True)],d['caveats'][4],d['caveats'][9])
    ck=b['coking']
    total=sum(v for k,v in b['reserve_structure'])
    html+=topic(14,'资源接续 · 储量可以支持多大开采规模',[
        block('查明资源与储量','自然资源部 · 2024 年末 · 两项不可相加',readings(a['tiles'])+
            '<p>2,070 亿吨储量 ÷ 47.8 亿吨规上原煤产量 ≈ 43.3 年。分母为规上产量，属于静态近似。储量变化含统计调整，不能据此推断矿山剩余寿命。</p>'),
        block('区域集中与勘查进展','2025 年末 · 山西、陕西、内蒙古、新疆',readings(a['extra'])+
            '<p>新增查明吨数及分省同范围储量、产量待补。新发现矿数仅反映勘查进展。</p><a href="#p02">查看供给产能 →</a>'),
        block('煤阶分类待核','行业保有储量 · 含资源量',table('煤类|原表占比',[(k,f'{v:.2f}%') for k,v in b['reserve_structure']])+f'<p>原表合计 {total:.2f}%，分母待核。保留原值，不归一化。</p>'),
        block('炼焦煤资源','行业研究 · 与自然资源部储量统计分列',table('指标|原表读数',[('保有储量',ck['reserve']+' 亿吨'),('可采储量',ck['recoverable']+' 亿吨'),('占煤炭保有储量',ck['share']+'%'),('骨架煤占炼焦煤',ck['skeleton_share']+'%')]))],a)
    depth=m['depth']
    html+=topic(15,'开采条件 · 短期停产与长期接续',[
        block('露天与井工','2024 年产量占比 · %',stack([('露天',m['open_pit']),('井工',m['underground'])])+f'<p>平均开采回采率约 {m["recovery"]["value"]}%，指地下资源开采环节，与洗选回收率分开。</p>'),
        block('井工开采约束','2025 年末 · 埋深分组存在包含关系',table('指标|读数',[('平均深度',f'约 {depth["avg"]} 米'),('800 米以上',f'超过 {depth["over800"]} 处'),('其中千米深井',f'超过 {depth["over1000"]} 处'),('瓦斯等级及安全投入','分矿待补')])),
        block('成本如何影响供给','短期看停复产，长期看资源接续',table('决策|需核对的成本|现有数据',[('短期停复产','可避免现金支出、停复产费用、合同及运费','分矿待补'),('长期接续','维持性资本支出、资源取得及安全投入','分矿待补')])+'<p>企业年报成本定义不同，不能据此排序矿井退出顺序。<a href="#p06">查看企业成本与估值 →</a></p>',True)],m['open_note'],d['caveats'][-2],('企业|成本定义（元/吨）|2024|2025|同企同比',[(name,kind,v,w,f'{w/v-1:+.1%}') for name,v,w,kind in m['cost']['rows']]))
    return html


def supply(d, resource_data):
    from calendar import monthrange
    c,o,s,k=[d[i] for i in ('capacity','output','safety','concentration')]
    latest,sm,pv=o['latest'],o['sample'],o['prov1_11']
    sd=s['shutdown']
    coal=resource_data['coaldist']['coking_clean_monthly']['sample']['latest']
    year=int(latest['month'][:4])
    def week(stamp):
        return date.fromisoformat(f'{year}-{stamp}').strftime('W%V')
    thermal_week=date.fromisoformat(sm['date'][:10]).strftime('W%V')
    coke_week=week(coal['label'])
    prev,now=o['tonnes_10k'][-2:]
    html=lead(2,['供给判断','产出节奏','矿山开工','可运行产能','停产与复产','产区与外运'],
        f'11 月原煤产量环比增加 {now-prev:,} 万吨，日均产量回升 {latest["daily_pct"]:.1f}%',
        f'全国规上原煤产量 {now:,} 万吨，同比 {latest["yoy"]:+.1f}%。1–11 月累计 {latest["cum"]} 亿吨，同比 {latest["cum_yoy"]:+.1f}%。以下周度样本反映后续开工变化，不能直接推算全国商品煤增量。',[])
    html+='<div class="pair coalroutes">'+lane('动力煤 · 矿山开工',f'Mysteel · {thermal_week} · {sm["count"]} 家',
        f'{sm["value"]:.1f}%','样本产能利用率',
        [('上周',f'{sm["prev"]:.1f}%'),('本周',f'{sm["value"]:.1f}%'),('周变化',f'{sm["chg"]:+.1f} 个百分点')],
        f'陕西样本较上周 {sm["shaanxi_chg"]:+.1f} 个百分点，内蒙古 {sm["neimenggu_chg"]:+.1f} 个百分点。分热值可售量待补。',22,'对照产区开工')+lane(
        '炼焦煤 · 精煤产出',f'Mysteel · {coke_week} · 523 家',f'{coal["daily"]:.1f} 万吨/日','样本周内日均精煤产量',
        [('上周日均',f'{coal["daily"]-coal["wow"]:.1f}'),('本周日均',f'{coal["daily"]:.1f}'),('变化量',f'{coal["wow"]:+.1f} 万吨/日')],
        f'样本利用率 {coal["util"]}%，周变化 {coal["util_chg"]:+.1f} 个百分点。另据山西停产统计，{week(sd["labels"][-1])} 有 {sd["firms"][-1]} 座矿停产，净损失待核。',24,'核对停复产影响')+'</div>'
    periods=[]
    for month,amount,yoy,avg in zip(o['months'],o['tonnes_10k'],o['yoy'],o['daily']):
        days=monthrange(year,int(month[:-1]))[1]
        periods.append((month,f'{amount:,}',f'{yoy:+.1f}%',days,f'{avg:,}'))
    links=''.join(f'<a target="_blank" rel="noopener" href="{escape(url)}">{label} ↗</a>' for label,url in zip(['1–2月']+o['months'],o['sources']))
    html+=topic(21,'全国原煤 · 月产量和生产节奏',[
        block('月内日均产量','万吨/日 · 当月规上原煤产量 ÷ 日历天数',trend(dict(labels=o['months'],vals=o['daily']),100)+
            f'<p>10 月有 31 天，11 月有 30 天。按月报日均数，生产节奏由 {o["daily"][-2]:,} 升至 {o["daily"][-1]:,} 万吨/日。</p>'),
        block('月产量同比','% · 同上年同月比较，零线以下为减产',trend(dict(labels=o['months'],vals=o['yoy']),2,'#ab7116',unit='%')+
            f'<p>11 月总量环比 {now/prev-1:+.1%}，同比降幅较 10 月扩大 {o["yoy"][-2]-o["yoy"][-1]:.1f} 个百分点。环比回升与同比减产同时存在。</p>')],
        ('2026 年|原煤（万吨）|同比|日历天数|日均（万吨）',[('1–2月合计',f'{o["jan_feb"]["tonnes_10k"]:,}',f'{o["jan_feb"]["yoy"]:+.1f}%',59,f'{o["jan_feb"]["tonnes_10k"]/59:,.0f}')]+periods),
        '1–2 月合并发布，月图从 3 月开始。全国累计取统计局公布值，月报可能修订，不用累计差替代单月产量。',more=f'<div class="citations">国家统计局工业生产表　{links}</div>')
    rows=[]
    for name,key,delta in [('动力煤 · 全样本','value','chg'),('其中陕西','shaanxi','shaanxi_chg'),('其中内蒙古','neimenggu','neimenggu_chg')]:
        rows.append((name,f'{sm[key]-sm[delta]:.1f}%',f'{sm[key]:.1f}%',f'{sm[delta]:+.1f}'))
    html+=topic(22,'矿山开工 · 分煤种跟踪可售量',[
        block('动力煤矿山 · 利用率','462 家 · 周变化单位为百分点',table('样本|上周|本周|变化',rows)+
            '<p>地区数据为子样本，缺少各矿权重，不能用两地平均值代表全样本。还需直销原煤、洗选商品和分热值可售量。</p>'),
        block('炼焦煤矿山 · 原煤与精煤','523 家 · 周内日均产量，万吨/日',table('环节|上周|本周|变化',[(k,f'{coal[v]-coal[ch]:.1f}',f'{coal[v]:.1f}',f'{coal[ch]:+.1f}') for k,v,ch in [('原煤','raw','raw_wow'),('精煤','daily','wow')]])+
            '<p>精煤是洗选产出，不与原煤相加。入洗量、精煤回收率及配煤品质待补。<a href="#s13">查看洗选核算 →</a></p>')],
        '同组样本按周比较，上期可由本期减周变化还原。两组样本覆盖范围不同，利用率不横向排名，也不乘全国吨位产能。')
    html+=topic(23,'产能状态 · 哪些矿井具备生产条件',[
        block('全国矿井状态','亿吨/年 · 在籍与在建为不同时点的背景数据',
            table('环节|规模|核算条件',[('2025 在籍',c['tiles'][0]['v'],'地区占比反推'),('2026 在建',c['extra'][0]['v'],'不计当前供应'),('核定在产','待补','逐矿核准与验收'),('不可用能力','待补','停产、检修、退出去重'),('可运行产能','待补','按生效周核对')])+
            '<p>在籍与在建不能直接相减。只有验收、核增或复产已生效，且存在实际生产余量，才可计入新增能力。</p>'),
        block('新投产能逐年变化','亿吨/年 · 已投产项目，按年份统计',bars(c['invest']['labels'],c['invest']['vals'],digits=2)+
            '<p>核准、投产和达产对应不同阶段。项目投产后仍需跟踪爬坡进度。</p>'),
        block('建设与储备','按项目状态列示 · 规模不可相加',table('阶段|期间|万吨/年',[
            ('预计投产',str(2026+i),f'{v:,}') for i,v in enumerate(c['schedule'])]+[('在建进度不明','2026–2028','约 10,200'),('新确定储备','2026 前三季度','2,260')])+
            '<p>计划投产量须经逐矿验收确认。储备释放可能与核增、接续项目重叠。</p>'),
        block('行业利用率 · 产值口径','国家统计局 · 煤炭开采和洗选业',readings(c['tiles'][1:])+
            '<p>工业总产值口径用于观察行业景气。不能与矿山样本实物利用率相减，也不能乘以吨位产能估算产量。</p>')],
        c['tiles'],c['extra'],c['invest']['note'],[c['guizhou']],s['reserve'])
    forecast=sd['expected']
    html+=topic(24,'停产与复产 · 从涉及产能到净损失',[
        block('山西炼焦煤矿 · 停产规模','Mysteel · 非连续采样周，涉及产能按年计',
            table('采样周|停产矿井|万吨/年',[(week(day),f'{n} 座',f'{v:,}') for day,n,v in zip(sd['labels'],sd['firms'],sd['capacity'])])+
            f'<p>{forecast["month"]}预计可复产 {forecast["mines"]} 座，涉及 {forecast["capacity"]:,} 万吨/年。实际复产周及恢复产量待核。</p>'),
        block('本周净损失 · 待补','万吨/周 · 同矿同周只计一次，分煤种核算',
            table('核算项|需要补充的数据',[('停产前基准','同矿正常周产量及生产天数'),('停复产实际','停复产周、实际产量及爬坡进度'),('其他矿替代','同煤种可替代增量及交付条件')])+
            '<p>净损失＝受影响矿井基准产量合计 − 实际产量合计 − 其他矿替代增量。已计入实际产量的减产，不在供需表再次扣除。</p>')],
        sd['note'],s['accidents'],s['enforcement'])
    top=k['top10']
    html+=topic(25,'供给集中度 · 增量能否运到需求地',[
        block('晋陕蒙新占全国原煤产量 '+f'{k["share"][-1]:.2f}%','2026 年 1–11 月累计 · 四省区合计 34.44 亿吨',
            table('产地|亿吨|全国占比约|同比',[(name,f'{v:.2f}',f'{v/float(latest["cum"]):.1%}',f'{y:+.1f}%') for name,v,y in zip(pv['labels'],pv['vals'],pv['yoy'])])+
            f'<p>占比按同期全国规上产量计算，分项存在取整尾差。<a href="{pv["source"]}" target="_blank" rel="noopener">分省数据来源 ↗</a></p>'),
        block('四省区产量同比','2026 年 1–11 月 · 右增左减',growth(list(zip(pv['labels'],pv['yoy'])))+
            '<p>内蒙古、陕西增产，山西降幅最大。替代能力还受煤质、铁路余量和到达成本限制。</p><a href="#s42">铁路与海运 →</a>　<a href="#s43">疆煤外运 →</a>'),
        block('企业集中度 · 前十家占 49.3%',top['label']+' · 占同期规上产量',table('企业|原煤产量（亿吨）',top['rows'][:5])+'<p>表中列示前五家，完整名单见明细。企业与产区为交叉分类。</p>'),
        block('矿井规模与智能化','2025 年 · 产量、产能和矿井数分别统计',readings(k['large_modern']['tiles'][:2]+k['structure']['tiles'][:2]+s['smart']['tiles'][:1])+'<p>大型矿井的产量占比不能代表备用产能。按矿井和外运通道匹配的可调度余量待补。<a href="#p03">查看需求耗煤 →</a></p>')],
        ('企业|原煤产量（亿吨）',top['rows']),top['note'],k['structure'],k['large_modern'],s['smart'])
    return html


def demand(d):
    p,st,b,se,chem,cc=[d[k] for k in ('power','steel','build','season','chemicals','chemicals_coal')]
    rows=d['industry']
    monthly=rows[1:]
    current=rows[-1]
    def yoy(key):
        return dict(labels=[r['period'] for r in monthly],vals=[r[key][1] for r in monthly])
    def pairplot(key,name,key2,name2,step):
        return chart([(name,yoy(key),'#127b84'),(name2,yoy(key2),'#a16a0d')],step,unit='%')
    def pct(row,key):
        return f'{row[key][1]:+.1f}%'
    def links(sources):
        return '<div class="citations">'+''.join(f'<a href="{escape(url)}" target="_blank" rel="noopener">{name} ↗</a>' for name,url in sources)+'</div>'
    html=lead(3,['需求判断','行业对照','煤电与供热','焦化与钢铁','建材与化工','周度验证','耗煤核算'],
        f'11 月火电同比转正，焦炭和水泥产量降幅扩大',
        '火电发电量同比增长 2.9%，焦炭和水泥产量分别下降 8.5% 和 11.9%。这些变化反映生产节奏，实际耗煤还取决于燃料种类、工艺和单耗。',[])
    options=''.join(f'<option value="{r["period"]}">{r["period"]}</option>' for r in reversed(rows))
    html+=f'<section id="s31" class="topic demandboard"><div class="balancehead"><h3>两条主线 · 行业产出</h3><label>2026 年　<select id="demand-period" aria-label="行业产出期间">{options}</select></label></div>'
    for row in rows:
        period=row['period']
        power=row['thermal'][0]
        coke=row['coke'][0]
        html+=f'<div class="pair coalroutes" data-demand="{period}"{"" if row is current else " hidden"}>'+lane(
            '动力煤 · 火电与非电',period+' · 规上工业',pct(row,'thermal'),'火电发电量同比',
            [('火电 · 亿千瓦时',f'{power:,}'),('水电同比',pct(row,'hydro')),('水泥同比',pct(row,'cement'))],
            '火电包含燃气等其他电源。水电用于观察替代压力，水泥用于跟踪建材需求。',32,'核对电煤口径')+lane(
            '炼焦煤 · 焦化与高炉',period+' · 规上工业',pct(row,'coke'),'焦炭产量同比',
            [('焦炭 · 万吨',f'{coke:,}'),('生铁 · 万吨',f'{row["iron"][0]:,}'),('生铁同比',pct(row,'iron'))],
            '焦炭产量用于跟踪入炉煤需求，生铁产量用于核对下游耗焦。高炉喷吹煤单列。',33,'查看焦化核算')+'</div>'
    html+='<div class="pair">'+block('动力煤相关行业','2026 年 3–11 月 · 产出同比，%',pairplot('thermal','火电','cement','水泥',5))+block(
        '炼焦煤相关行业','2026 年 3–11 月 · 产出同比，%',pairplot('coke','焦炭','iron','生铁',2))+'</div>'
    html+='<details class="evidence"><summary>查看各月产出与国家统计局原表</summary><p>电量为亿千瓦时，工业品为万吨。1–2 月合并发布，未拆为单月。括号内为同比。</p>'+table(
        '期间|火电|水电|风电|太阳能|核电|焦炭|生铁|水泥',[[r['period']]+[f'{r[key][0]:,}（{pct(r,key)}）' for key in ('thermal','hydro','wind','solar','nuclear','coke','iron','cement')] for r in rows])+links((r['period'],r['source']) for r in rows)+'</details></section>'
    html+=topic(32,'动力煤 · 匹配煤电电量与煤耗',[
        block('用电增长与电源结构','11 月同比 · 全社会用电与规上发电分列',growth([('全社会用电',p['use_yoy']['vals'][-1])]+[(label,current[key][1]) for label,key in [('火电','thermal'),('水电','hydro'),('风电','wind'),('太阳能','solar'),('核电','nuclear')]])+
            '<p>全社会用电 8,720 亿千瓦时，规上发电 8,079 亿千瓦时。两者统计范围不同，不能直接相减推算煤电量。</p>'),
        block('供电煤耗与供热原煤','国家能源局 · 2026 年 1–11 月累计',readings(p['coal_tiles'][:3])+
            '<p>供热原煤已有实物统计。热电联产燃料分摊和煤种归属仍待核实，暂不并入发电耗煤。</p>'),
        block('煤电实耗 · 待补','发电和供电两种算法择一，煤耗与电量须覆盖同一期间、同一批机组',
            table('核算步骤|输入|缺口',[('发电口径','煤电发电量 × 发电煤耗','煤电分项、发电煤耗'),('供电口径','煤电供电量 × 供电煤耗','煤电供电量及配套煤耗'),('折实物量','标煤量 × 7,000 ÷ 入炉热值','收到基低位热值')])+
            '<p>电量（亿千瓦时）× 煤耗（克标煤/千瓦时）÷ 100 万＝亿吨标煤。入炉热值用千卡/千克。全国供电平均值仅作参照。</p>',True)],
        p['use_tiles'],p['coal_tiles'],p['noncoal']['tiles'],more=links(p['sources'].items()))
    html+=topic(33,'炼焦煤 · 焦化入炉与高炉耗焦分开核算',[
        block('全国生铁与焦炭','2026 年 · 万吨 · 当月与累计分列',readings(st['tiles'])+
            '<p>焦炭统计量需先核实含水率、兰炭等产品范围，再换算干焦。焦企原料补库进入库存变化。</p>'),
        block('高炉生产与利润','W52 · Mysteel 247 家钢厂 · 同样本周度观察',readings(st['hotmetal'])+
            '<p>钢厂铁水样本用于观察生产节奏，不直接放大全国产量。</p>'),
        block('三项核算分别使用哪些数据','入炉煤是需求主项，耗焦用于核对，喷吹煤另计',
            table('用途|算法|尚缺数据',[('入炉干煤','干焦产量 × 吨焦耗干煤量','干焦量、单耗和实际配比'),('焦炭产量核对','铁水 × 焦比 ＋ 其他耗焦 ＋ 净出口 ＋ 库存增加','同范围焦比、贸易及库存'),('喷吹煤','铁水量 × 喷煤比','同范围铁水量和喷煤比')])+
            '<p>焦比、喷煤比若为千克/吨，乘铁水吨数后需除以 1,000 得吨。焦炭核对结果不与入炉煤加总。<a href="#s41">核对焦企库存 →</a></p>',True)],
        st['hotmetal'],st['ratio'])
    html+=topic(34,'非电需求 · 建材与煤化工',[
        block('熟料窑线开工','274 家样本 · 两个连续统计周',readings(b['cement_util']['tiles'][:2]+b['tiles'])+
            '<p>按熟料产量 × 单位熟料实际耗煤量计算，另核玻璃、石灰等用煤。水泥产量和窑线利用率只能判断生产方向。</p>'),
        block('煤化工装置开工','各取样周不同 · 周变化为百分点',table('工艺|取样周|开工率|周变化',[(name,w,value(chem[key][0]),change) for name,key,w,change in [('煤制甲醇','methanol','W49','+0.36'),('煤经甲醇制烯烃','olefin','W51','+3.03'),('尿素行业','urea','W52','−1.41')]])+
            '<p>尿素需拆出煤头工艺。自产甲醇转烯烃按全流程或分段净投入计算一次，外采甲醇不重复计上游用煤。</p>'),
        block('化工产品耗煤 · 历史序列','亿吨 · 较窄产品范围',bars(cc['series']['labels'],cc['series']['vals'],digits=2)),
        block('化工用煤 · 行业范围','2025 年 · 与产品统计存在重叠',readings(cc['tiles'][:2])+
            '<p>分工艺产量、实际单耗及原料煤与燃料煤拆分待补。年度用煤不平均分摊到各月。</p>')],
        b['cement_util'],chem,cc)
    t=se['tiles']
    samples=[('沿海八省',0),('内陆17省',3)]
    html+=topic(35,'周度验证 · 消耗、库存与采购',[
        block('电厂库存可用天数','W52 · 周度取样日耗为万吨/日，库存为万吨',
            table('样本|日均耗煤|库存|可用天数',[(name,t[i]['v'],t[i+1]['v'],t[i+2]['v']) for name,i in samples])+
            '<p>同样本库存 ÷ 日均耗煤得到可用天数。全国统调口径另列，省级样本不相加外推。</p>'),
        block('电厂耗煤与存煤变化','W52 较上周 · 可用天数变化以天计',
            table('样本|日耗变化|库存变化|天数变化',[(name,f'{burn:+.2f}%',f'{stock:+.2f}%',f'{days:+.1f}') if None not in (burn,stock,days) else (name,'待补','待补','待补') for (name,_),(burn,stock,days) in zip(samples,se['changes'])])+
            '<p>沿海八省库存下降，覆盖天数缩短。采购缺口还取决于目标库存与已锁定到货。<a href="#s02">查看周度采购 →</a></p>'),
        block('水电与季节因素','三峡出库流量 · 立方米/秒 · 每周一次取样',table('采样周|W50|W51|W52',[['出库流量']+[item['v'] for item in reversed(se['three_gorges']['tiles'])]])+
            '<p>单库出流受调度影响，不代表全国来水。气温和同样本往年同期数据待补。</p>'),
        block('全国统调电厂','国家发改委 · W51 取样',readings(se['allocation']['tiles'][:1])+
            '<p>可用 28 天。观察时点与省级样本不同，不作同期覆盖天数排名。<a href="#p04">查看库存运输 →</a></p>')],se['tiles'],se['allocation'],se['three_gorges']['tiles'])
    html+=topic(36,'耗煤核算 · 哪些数量可以进入平衡表',[
        block('分项覆盖情况','核算全国月度实物量时，只有期间、煤种和范围均匹配的分项才能加总',
            table('分项|现有数据|入表条件',[('煤电','火电量、全国供电煤耗','待补煤电分项及热值'),('供热','1–11 月原煤 31,869 万吨','待核联产分摊与煤种'),('焦化','焦炭产量','待补干基单耗及配比'),('高炉喷吹','铁水及喷煤比样本','待补同期全国数据'),('建材','水泥产量、熟料窑线开工','待补熟料量及单耗'),('煤化工','装置开工、历史用煤','待补分工艺净投入'),('其他工业及民用','待补','独立采集实耗')])+
            '<p>本页暂不输出全国耗煤合计。缺项不填零，也不用供需差额反推其他消费。<a href="#s01">查看 00 行业平衡 →</a></p>',True)])
    return html


def port_balance(flow):
    """各项须属于同一组港口及同一统计周，流量为周内日均，其他项为周总量。"""
    net=round((flow['in']-flow['out'])*flow['days'],2)
    if any(flow.get(k) is None for k in ('opening','closing','local_use','loss')):
        return net,None
    expected=flow['opening']+net-flow['local_use']-flow['loss']
    return net,round(flow['closing']-expected,2)


def inventory_plot(rows,scale):
    bars_html=[]
    for label,amount,pct in rows:
        width=min(50,abs(pct)*50/scale)
        left=50-width if pct<0 else 50
        color='#ac751e' if pct<0 else '#117e82'
        bars_html.append(f'<div><span>{label}</span><i><b style="left:{left}%;width:{width}%;background:{color}"></b></i><strong>{pct:+.2f}%</strong></div>')
    return '<div class="growth stockplot">'+''.join(bars_html)+'</div>'


def logistics(d,season,border):
    stock,tr,j,im=[d[k] for k in ('stock','transport','jiangmei','imports')]
    ports=stock['ports']
    mines,coke=stock['mines']['tiles'],stock['coking']['tiles']
    plant=season['tiles']
    changes=season['changes']
    week=stock['week']
    plant_week=date.fromisoformat(plant[0]['sn'][:10]).strftime('%G-W%V')
    def node(label,tile):
        v=float(tile['v'])
        return label,v,100*tile['delta']/(v-tile['delta'])
    thermal=[node('动力煤矿原煤',mines[0]),('北方三港',sum(r['val'] for r in ports),stock['port_pct'])]
    for n,label in enumerate(('沿海八省电厂','内陆17省电厂')):
        if plant_week==week and changes[n][1] is not None:
            thermal.append((label,float(plant[3*n+1]['v'].replace(',','')),changes[n][1]))
    coking=[node(name,t) for name,t in zip(('焦煤矿精煤','洗煤厂精煤','16 港进口煤','独立焦企','247 家钢厂'),[mines[2],mines[3],coke[2],coke[0],coke[1]])]
    scale=max(1,int(max(abs(r[2]) for r in thermal+coking))+1)
    html=lead(4,['库存判断','节点库存','铁路与海运','疆煤外运','进口与口岸','到厂试算'],
        '北方三港与沿海电厂同步去库，可用天数下降',
        f'{week} · 三港库存较上周下降 {abs(stock["port_pct"]):.2f}%。{plant_week} 沿海八省电厂库存变化 {changes[0][1]:+.2f}%，日耗增长 {changes[0][0]:.2f}%。独立焦企补库，钢厂炼焦煤库存基本持平。',[])
    html+='<div class="pair coalroutes">'+lane('动力煤 · 终端保障',plant_week+' · 沿海八省',value(plant[2]),'电厂库存可用天数',
        [('煤矿原煤',mines[0]['v'] if week==plant_week else '异周'),('北方三港',f'{thermal[1][1]:,}' if week==plant_week else '异周'),('沿海电厂',plant[1]['v'])],
        '单位为万吨。三港不含黄骅，电厂和矿山覆盖范围不同。库存变化不能证明同一批煤从港口转移到了电厂。',41,'核对节点变化')+lane(
        '炼焦煤 · 焦钢补库',week+' · 独立焦企',f'{coke[0]["days"]} 天','焦企原料可用天数',
        [('16 港进口煤',coke[2]['v']),('独立焦企',coke[0]['v']),('247 家钢厂',coke[1]['v'])],
        f'单位为万吨。焦企周增 {coke[0]["delta"]} 万吨，钢厂周减 {abs(coke[1]["delta"])} 万吨。进口港存不含在途，焦炭成品另列。',41,'核对焦煤库存')+'</div>'
    def panel(title,sub,rows):
        detail=table('节点|库存（万吨）|周变化率',[(label,f'{amount:,.2f}'.rstrip('0').rstrip('.'),f'{pct:+.2f}%') for label,amount,pct in rows])
        return block(title,sub,'<div data-stock-view="change">'+inventory_plot(rows,scale)+'</div><div data-stock-view="amount" hidden>'+detail+'</div>')
    html+=f'''<section class="topic" id="s41"><div class="balancehead"><h3>同周库存 · 各节点独立比较</h3>
    <div class="controls"><button data-stock="change" aria-pressed="true">周变化率</button><button data-stock="amount" aria-pressed="false">库存明细</button></div></div>
    <div class="pair">'''
    html+=panel('动力煤链条','462 家矿山 · 三港煤炭总量作参考 · '+('两组电厂样本' if week==plant_week else '电厂异周，未纳入'),thermal)
    html+=panel('炼焦煤链条','523 家矿山 · 314 家洗煤厂 · 进口港与焦钢样本',coking)
    html+=f'</div><p>两图共用 ±{scale}% 刻度，左侧为去库，右侧为累库。周变化率按同一样本计算，库存不跨节点加总。<a href="#s35">查看电厂耗煤与库存覆盖 →</a></p>'
    flow=tr['weekly_flow'][-1]
    net,residual=port_balance(flow)
    check='待补' if residual is None else f'{residual:+.2f} 万吨'
    html+='<div class="pair portcheck">'+block('北方三港库存分布','W52 · 万吨 · 秦皇岛已包含在三港合计中',
        stack([(r['name'],r['val']) for r in ports])+table('港区|库存|占比',[(r['name'],f'{r["val"]:,}',r['share']) for r in ports]))+block(
        '港口流量核对',f'{flow["week"]} · {flow["scope"]} · 与三港库存范围不同',
        table('日均调入|日均调出|全周净调入',[(f'{flow["in"]} 万吨',f'{flow["out"]} 万吨',f'{net:+.2f} 万吨')])+
        f'<p>未解释差额　{check}。理论期末库存＝期初库存＋全周净调入−本地消耗−损耗。需同周同港期初、期末库存及消耗损耗才能核对。</p><p>在途、待通关和已锁定数量待补，不能把账面库存全部算作可售现货。</p>')+'</div>'
    html+='<details class="evidence"><summary>查看原始样本、周变化量与来源</summary>'+evidence(stock['tiles']+mines+coke)+evidence(plant)+evidence(tr['flow_note'])+'<div class="citations">'+''.join(f'<a href="{url}" target="_blank" rel="noopener">{name} ↗</a>' for name,url in stock['sources'].items())+'</div></details></section>'
    html+=topic(42,'铁路与海运 · 发运量和剩余运力',[
        block('铁路发运','2026 年 11 月 · 线路运量与全国发煤量分列',readings([tr['rail'][0]]+tr['daqin'][:3])+
            '<p>大秦线运量已包含在相关运输统计中，国内调运只影响区域净调入，不增加全国供应。</p>'),
        block('运价与排队','沿海运费 · 元/吨 · 船型按载重吨区分',table('航线与船型|采样周|运费',[(r['name'],r['share'],r['val']) for r in tr['routes']])+
            '<p>W52 秦唐沧锚地约 150 艘。到船集中或封航也会造成排队，仅凭船数和运价不能认定运力不足。</p>'),
        block('交付窗口 · 待补','同一路径按最紧张的环节确定可交付上限，共享能力只分配一次',
            table('路径|已知信息|待补数据',[('大秦线','月度运量','可用车次、锁定运量'),('朔黄、瓦日、浩吉','通道已列入跟踪','分线发运量及余量'),('装船与接卸','锚地船数、部分航线运价','等泊、装卸余量及预计到厂周')])+
            '<p>签约、装运、到港、接卸和到厂按周分别记录。区域调入以实际到货为准。</p>',True)],
        tr['daqin'],tr['rail'],tr['anchorage'],tr['freight'])
    costs=j['cost']['rows']
    max_gap=max(1,max(r['dom']-r['imp'] for r in costs))
    html+=topic(43,'疆煤外运 · 到达成本与可替代范围',[
        block('历年疆煤外运总量','铁路与公路合计 · 全年 · 万吨',bars(j['series']['labels'],j['series']['vals'],digits=0)),
        block('铁路进度与通道状态','2026 年 · 铁路累计同比 +10.9%',table('指标|期间|亿吨',[('新疆原煤产量','1–11 月',j['tiles'][0]['v']),('疆煤铁路外运','年初至 W51',j['tiles'][1]['v'])])+
            '<p>铁路累计与全年全方式外运量分列。兰新为既有主轴，临哈扩能属于规划能力，红淖支线与主通道可能共享区段，不能直接加总。</p>'),
        block('哈密 Q5500 相对晋陕蒙代表煤源','2026 年 1–11 月行业测算 · 元/吨 · 负值表示哈密更低',
            table('目的地|哈密|晋陕蒙|哈密减对照',[(r['name'],r['imp'],r['dom'],f'{r["imp"]-r["dom"]:+d}') for r in costs])),
        block('每吨可承受的额外费用','元/吨 · 仅表示估算价差可覆盖的费用上限',
            '<div class="costroom">'+''.join(f'<div><span>{r["name"]}</span><i style="width:{max(0,r["dom"]-r["imp"])/max_gap*100}%"></i><b>{max(0,r["dom"]-r["imp"])}</b></div>' for r in costs)+'</div>'+
            '<p>逐段核对坑口、短倒、铁路、换装、港杂及必要海运，统一税基、热值与品质。剩余运力和到货周未确认前，不计入可替代量。</p>')],j['tiles'],j['capacity']['tiles'],j['cost']['note'])
    html+=topic(44,'进口与口岸 · 海运和陆运分列',[
        block('海运动力煤 · 华南报价','W52 · 元/吨 · 同热值进口投标减内贸到岸',
            table('热值|进口投标|内贸到岸|报价差',[(r['name'],r['imp'],r['dom'],r['imp']-r['dom']) for r in im['spread']])+
            '<p>最低投标与内贸到岸价存在条款差异，尚未核实成交及到厂费用。<a href="#p05">查看价格政策 →</a></p>'),
        block('炼焦煤 · 海运与蒙古陆运','澳洲主焦取 W52，甘其毛都口岸取 W51',
            table('环节|报价或通关量',[('澳洲峰景主焦 CFR',value(im['cfr'][2])),('蒙 5 原煤',border['price']+' 元/吨'),('口岸样本日均通关',f'{border["trucks"]:,} 车')])+
            '<p>陆路需核实交货点，再补短倒、洗选及内运。通关车辆不等于到厂精煤量。两种品级与币种不可直接比较。</p>'),
        block('煤及褐煤进口来源','1–10 月 · 万吨 · 含海陆各方式',table('来源|进口量|占比',[(r['name'],f'{r["val"]:,.1f}',r['share']) for r in im['countries']])),
        block('进出口累计','2026 年 1–11 月 · 海关总量与行业分类分列',readings(im['tiles'])+
            '<p>本表动力煤分项与 01 非炼焦煤范围不同，不用两分项倒推进口总量。海运签单、口岸通关与到厂不能重复计入全国供应。</p>')],
        im['tiles'],im['cfr'],im['freight']['tiles'],im['freight']['note'])
    return html+freight_trial()


def freight_trial():
    return """<section id="s45" class="topic"><h3>海运到厂成本试算</h3>
    <p>选择合同条款，只补报价未含的费用。请使用同一目的地、品质、含税口径和交货期的数据。试算不写入平衡表。</p>
    <form id="landed" class="pair">
    <article class="box"><h4>合同与海运</h4><div class="freightfields">
    <label>报价条款<select name="term"><option>FOB</option><option>CFR</option><option>CIF</option></select></label>
    <label>报价（美元/吨）<input type="number" name="quote" min="0" step="any" required></label>
    <label>海运（美元/吨）<input type="number" name="sea" min="0" step="any" required></label>
    <label>保险（美元/吨）<input type="number" name="insurance" min="0" step="any" required></label>
    </div><p id="term-note"></p></article>
    <article class="box"><h4>汇率与境内费用</h4><div class="freightfields">
    <label>人民币/美元<input type="number" name="fx" min="0" step="any" required></label>
    <label>税费（元/吨）<input type="number" name="tax" min="0" step="any" required></label>
    <label>清关港杂（元/吨）<input type="number" name="handling" min="0" step="any" required></label>
    <label>内运（元/吨）<input type="number" name="inland" min="0" step="any" required></label>
    </div></article>
    <div class="wide controls">到厂成本 <output aria-live="polite">待补</output><button type="reset">清空</button></div>
    </form><p>缺项保留待补，确认无费用时填 0。实际可交付量仍取决于货权、运力与交期。</p></section>"""


def overview(data,book):
    import balance, peers
    resource,supply,demand,logistics,price,finance,longterm=[data[n] for n in range(1,8)]
    o,p=supply['output'],demand['power']
    season=demand['season']['tiles']
    spot=price['spot']['series']
    lp=price['longpro']['series']
    imports=resource['coaldist']['imports']
    sample=resource['coaldist']['coking_clean_monthly']['sample']
    stock=logistics['stock']
    monthly=balance.models(book,imports)
    html=balance.render(book,data,monthly)
    rows=[]
    def add(kind,title,link,labels,values,fmt):
        lookup=dict(zip(labels,values))
        cells=[]
        for m in range(1,13):
            v=lookup.get(f'{m}月')
            color=('up' if v>0 else 'down') if v and '%' in title else ''
            text=fmt.format(v) if v is not None else '—'
            cells.append(f'<td class="{color if v is not None else "empty"}">{text}</td>')
        rows.append(f'<tr data-kind="{kind}"><th><a href="#s{link}">{title} ↗</a></th>'+''.join(cells)+'</tr>')
    for title,key,fmt in [('原煤产量 · 亿吨','output','{:.2f}'),('原煤产量同比 · %','yoy','{:+.1f}'),('原煤日均 · 万吨','daily','{:,}')]:
        add('供给',title,21,o['months'],o[key],fmt)
    add('需求','用电量同比 · %',32,p['use_yoy']['labels'],p['use_yoy']['vals'],'{:+.1f}')
    industrial=[r for r in demand['industry'] if '–' not in r['period']]
    for title,key in [('火电','thermal'),('生铁','iron'),('焦炭','coke'),('水泥','cement')]:
        add('需求',title+'同比 · %',31,[r['period'] for r in industrial],[r[key][1] for r in industrial],'{:+.1f}')
    for category,key,titles,fmt in [
        ('进口','imports',['非炼焦煤进口','炼焦煤进口'],'{:,.1f}'),
        ('平衡','gap',['动力煤行业差','炼焦煤表观差'],'{:+,.1f}')]:
        for kind,title in zip(['thermal','coking'],titles):
            series=monthly[kind]
            add(category,title+' · 万吨','01',[f'{m}月' for m in series],[r.get(key) for r in series.values()],fmt)
    add('价格','Q5500 长协 · 元/吨',51,lp['labels'],lp['vals'],'{:,}')
    filters=''.join(f'<button data-filter="{x}" aria-pressed="{str(x=="全部").lower()}">{x}</button>' for x in ['全部','供给','需求','进口','平衡','价格'])
    months=''.join(f'<th>{m}月</th>' for m in range(1,13))
    html+=topic('03','动力煤 · 从日耗到港口价格',[
        block('电厂补库能否跟上消耗','2026-W52 · 周度取样日耗、库存、可用天数',table('样本|万吨/日|库存·万吨|天',[(name,season[i]['v'],season[i+1]['v'],season[i+2]['v']) for name,i in [('沿海八省',0),('内陆17省',3)]])+'<p>沿海八省电厂日耗上升、库存下降，内陆样本待补。</p><a href="#s35">查看电厂样本 ↗</a>'),
        block('秦港 Q5500 现货平仓价','12 月每周五 · 元/吨',trend(spot,25,label_all=True)+'<a href="#s51">对照现货与长协 ↗</a>'),
        block('北方三港库存','第 52 周取样 · 万吨 · 不含黄骅港',stack([(x['name'],x['val']) for x in stock['ports']])+'<a href="#s41">查看港口调入与调出 ↗</a>'),
        block('进口投标与内贸报价','W52 · 华南到岸 · 元/吨',table('热值|进口投标|内贸|差额',[(r['name'],r['imp'],r['dom'],r['gap']) for r in price['imspread']['rows']])+'<a href="#s54">查看到岸价格与运费 ↗</a>')])
    html+=topic('04','炼焦煤 · 从铁水到矿山供给',[
        block('钢厂开工与铁水产量','12 月 25 日当周 · 247 家钢厂',readings(demand['steel']['hotmetal'])+'<a href="#s33">查看钢铁需求 ↗</a>'),
        block('炼焦精煤日均产量','523 家矿山 · 万吨/日 · 缺周断开',trend(dict(labels=sample['labels'],vals=sample['daily']),1,gap=7)+'<a href="#s22">查看矿山开工 ↗</a>　<a href="#s12">核对煤种与精煤供给 ↗</a>'),
        block('焦企和钢厂库存',stock['week']+' · 各样本独立统计',readings(stock['coking']['tiles'])+'<a href="#s41">查看样本周变化 ↗</a>'),
        block('独立焦企吨焦利润','12 月周度取样 · 元/吨',trend(finance['coke']['series'],100,label_all=True)+'<a href="#s52">查看配煤成本与焦化利润 ↗</a>')])
    html+=f'''<section id="s05" class="topic"><h3>2026 年月度趋势</h3><div class="controls">{filters}
    <small>— 为待补或仅有合计，非炼焦煤进口含无烟煤。点击指标查看专题</small></div>
    <div class="scrolltable matrix" tabindex="0"><table><thead><tr><th>指标与单位</th>{months}</tr></thead>
    <tbody>{''.join(rows)}</tbody></table></div></section>'''
    def companies(group,label):
        g=[peers.metrics(x) for x in finance['peers'] if x['group']==group]
        return block(label,'2026 上半年 · 归母利润同比、简化现金结余占营收比，估值取 W52',
            table('公司|归母同比|结余 / 营收|滚动 PE',[(x['name'],f'{x["growth"]:+.1f}%',f'{x["rate"]:.1f}%',f'{x["pe"]:.2f}×') for x in g])+
            f'<a href="#s60" data-peer-target="{group}">查看{label}经营与估值 →</a>')
    html+=topic('06','同类企业 · 盈利增速、现金结余与估值',[
        companies(0,'动力煤组'),companies(1,'炼焦煤组')])
    buttons=''.join(f'<button type="button" data-open-case="{i}">{name} ↗</button>' for i,name in enumerate(longterm['scenarios']))
    html+=topic('07','长期情景 · 供给退出与需求替代',[
        block('2030 年供需差额较 2025 年的变化','07 预设试算 · 万吨/年 · 正值转松，负值转紧',
              '<div id="overviewCases"></div><p>差额变化 = 可供量变化 − 消费变化。基年绝对差额待补。选择预设进入 07 调整参数。</p>'+
              f'<div class="controls">{buttons}</div>'),
        block('煤炭占一次能源消费比重','实线为历史统计，虚线为两家机构的独立情景',outlook(longterm['consume'])+
              '<a href="#s71">查看逐年供需变化与达峰情景 →</a>')])
    return html
