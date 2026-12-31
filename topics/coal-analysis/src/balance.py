"""00 全国商品煤月度平衡与周度样本。缺失值不填零，海关原量只参与代理表。"""
from html import escape
import annual
from linkage import periods, monthly_signal, review_months, verdict
from components import subnav, table, block
from weekly import assess
from weekly_history import evaluate, LIMITS, NAMES, AUX, WEEK, WINDOW


def difference(a, b):
    return None if a is None or b is None else a-b


def total(*values):
    return None if None in values else sum(values)


def series(raw):
    # 只有两个累计值之间恰好缺一个月时才还原。月报修订差异不分摊到已披露月份。
    rows={i:dict(raw['monthly'].get(str(i),{})) for i in range(1,13)}
    ytd={int(k):v for k,v in raw['ytd'].items()}
    for key in ('supply','use','domestic','imports','export_tonnes','all_exports'):
        start,base=0,0
        for end,entry in sorted(ytd.items()):
            if entry.get(key) is None:
                continue
            interval=range(start+1,end+1)
            missing=[i for i in interval if rows[i].get(key) is None]
            if len(missing)==1:
                row=rows[missing[0]]
                amount=entry[key]-base-sum(rows[i][key] for i in interval if i!=missing[0])
                if amount>=0:
                    row[key]=round(amount,5)
                    row.setdefault('derived',[]).append(key)
            start,base=end,entry[key]
    return rows


def calculate(r, kind):
    """industry 是发布口径，严格核算另需直接精煤贸易量、损耗和全范围库存。"""
    exports=r.get('export_tonnes')
    exports=None if exports is None else exports/10000
    trade=difference(r.get('imports'),exports)
    supply=r.get('supply') if kind=='thermal' else total(r.get('domestic'),trade)
    gap=difference(supply,r.get('use'))
    strict=total(r.get("domestic"),trade)
    if kind=='coking':
        strict=total(r.get('domestic'),difference(r.get('clean_imports'),r.get('clean_exports')))
    theory=difference(difference(strict,r.get('use')),r.get('loss'))
    actual=difference(r.get('end'),r.get('start')) if r.get('full_scope') else None
    return dict(r,exports=exports,trade=trade,supply=supply,gap=gap,strict=strict,
                theory=theory,actual=actual,residual=difference(theory,actual))


def weekly(w):
    stock=w.get('inventory')
    days=w.get('days')
    if days is None and stock is not None and w.get('avg_burn'):
        days=stock/w['avg_burn']
    # 将本周末库存作为下周起点。只有同期预测齐备后才计算采购缺口。
    need=None
    if None not in (w.get('next_week_use'),w.get('target_days'),w.get('secured'),stock):
        need=max(0,w['next_week_use']*(1+w.get('target_days')/7)-stock-w.get('secured'))
    return dict(w,days=days,previous=difference(stock,w.get('stock_change')),
                need=need,gap=difference(need,w.get('available')))


def fmt(v,sign=False):
    if v is None:
        return '待补'
    return format(v,'+,.2f' if sign else ',.2f').rstrip('0').rstrip('.').replace('-','−')


def split_reference(rows, combined):
    """按公布的整数万吨和两位小数环比反推。估算值不进入月度实绩。"""
    rates=rows[3].get('mom_percent',{})
    if any(rows[m].get(k) is not None for m in (1,2) for k in ('domestic','use')):
        return {}
    split={1:{},2:{}}
    for k in ('domestic','use'):
        rate=rates.get(k)
        march=rows[3].get(k)
        if rate is None or rate<=-100 or not march or combined.get(k) is None:
            return {}
        feb=round(march/(1+rate/100))
        if not 0<feb<=combined[k] or round((march/feb-1)*100,2)!=rate:
            return {}
        split[2][k]=feb
        split[1][k]=combined[k]-feb
    return {m:calculate(dict(rows[m],**values),'coking') for m,values in split.items()}


def models(book,imports):
    thermal,coking=series(book['thermal']),series(book['coking'])
    for key,rows in [('thermal',thermal),('coking',coking)]:
        for m,v in zip(imports['months'],imports[key]):
            rows[int(m[:-1])].setdefault('imports',v)
    for m,row in thermal.items():
        # 海关宽口径。全煤出口按万吨取整，差额仅能作为近似值。
        if row.get('all_exports') is not None and coking[m].get('export_tonnes') is not None:
            row['export_tonnes']=row['all_exports']*10000-coking[m]['export_tonnes']
    for m,ref in split_reference(coking,book['coking']['ytd'].get('2',{})).items():
        coking[m]['estimate']=ref
    return {kind:{m:calculate(row,kind) for m,row in rows.items()}
            for kind,rows in [('thermal',thermal),('coking',coking)]}


def history(rows,label):
    peak=max([1]+[abs(r['gap']) for r in rows.values() if r['gap'] is not None])
    parts=[]
    for m,r in rows.items():
        v=r['gap']
        height=0 if v is None else abs(v)/peak*43
        css='absent' if v is None else ('surplus' if v>=0 else 'deficit')
        title=f'{label} {m}月 · {fmt(v,True)}'+(' 万吨' if v is not None else '')
        parts.append(f'<button type="button" data-month="{m}" class="{css}" aria-label="{title}" title="{title}"><i style="height:{height:.2f}px"></i><span>{m}</span></button>')
    return '<div class="balancebars">'+''.join(parts)+'</div>'


def line(title,amount,signed=False):
    return f'<div><dt>{title}</dt><dd class="{"missing" if amount is None else ""}">{fmt(amount,signed)}</dd></div>'


def panel(kind,m,r,ytd):
    thermal=kind=='thermal'
    name='动力煤' if thermal else '炼焦煤'
    label='总供应 − 总消费' if thermal else '国内供应 ＋ 海关净进口 − 消耗'
    label+=' · 累计差分' if r.get('derived') else ''
    note='行业总供应已包含进口，扣出口后的估算另列。' if thermal else '海关进口未折算为精煤，表观差不能认定为精煤结余。'
    amount=fmt(r['gap'],True)
    fields=[('总供应' if thermal else '表观供应',r['supply']),('总消费' if thermal else '消耗量',r.get('use'))]
    cumulative=calculate(ytd,kind)['gap']
    if m>1 and cumulative is not None:
        fields.append((f'1–{m} 月累计'+('供需差' if thermal else '表观差'),cumulative))
    details=[('国内商品供应',r.get('domestic')),('进口',r.get('imports')),('出口',r['exports']),('净进口',r['trade'])]
    if thermal:
        details[1:]=[('非炼焦煤进口',r.get('imports')),('非炼焦煤出口（约）',r['exports']),('非炼焦煤净进口（约）',r['trade']),('扣出口后可供量（约）',r['strict'])]
    else:
        details += [('直接进口精煤',r.get('clean_imports')),('直接出口精煤',r.get('clean_exports')),('精煤可供量',r['strict'])]
    details += [('运输与储存损耗',r.get('loss')),('理论库存变化',r['theory']),('同范围期初库存',r.get('start')),('同范围期末库存',r.get('end')),('实际库存变化',r['actual']),('未解释差额',r['residual'])]
    names={'supply':'总供应','domestic':'国内供应','imports':'进口','export_tonnes':'出口','use':'消费','all_exports':'煤及褐煤出口'}
    derived='、'.join(names[k] for k in r.get('derived',[]))
    extra=f'<p>{derived}由相邻累计区间扣除已知月份还原。</p>' if derived else ''
    if r['gap'] is None:
        note='缺少'+ '、'.join(k for k,v in (fields[:2] if thermal else details[:3]+fields[1:2]) if v is None)+'，本月不推算差额。'
        if m==12:
            note='12 月尚未结束。'
        if r.get('reference'):
            note+=r['reference']+'口径未确认，单列参考。'
    if r['gap'] is None and r['trade'] is not None:
        fields.extend(details[:3])
    elif thermal and r.get('domestic') is not None:
        fields.append(details[0])
    if r.get('estimate'):
        e=r['estimate']
        note+=f' 单月估算仅供参考：国内供应约 {fmt(e["domestic"])}、消耗约 {fmt(e["use"])}、表观差约 {fmt(e["gap"],True)} 万吨。'
    if m<=11:
        fields.append(('非炼焦煤净进口（约）' if thermal else '炼焦煤净进口',r['trade']))
    return f'''<div class="monthview" data-period="{m}">
    <div class="balancehead"><b>{name} · {m} 月</b><span>{"行业口径" if thermal else "表观代理"}</span></div>
    <div class="balnum">{amount}<small>{" 万吨" if r["gap"] is not None else " · 尚不能计算"}</small></div>
    <div class="sub">{label}</div><dl class="readings">{''.join(line(k,v,"累计" in k) for k,v in fields)}</dl>
    <p>{note}</p><details class="evidence"><summary>拆分供应与核对库存</summary>
    <dl class="readings">{''.join(line(k,v) for k,v in details)}</dl>{extra}</details></div>'''


def weekly_evidence(kind,metrics):
    labels=(*NAMES[kind],*AUX[kind])
    rows=[]
    for key,label in zip(LIMITS[kind],labels):
        e=metrics[key]
        change=fmt(e.change,True)+e.unit if e.change is not None else '待补'
        threshold=f'{e.limit:g}{e.unit}'
        status={None:'待补',1:'上升',-1:'下降',0:'平稳'}[e.direction]
        if e.direction==0 and e.change:
            status='已过滤'
        elif e.direction and abs(e.change)<e.limit:
            status+='（趋势）'
        trend={1:'连升',-1:'连降',0:'未形成',None:f'待补 {e.weeks}/4'}[e.trend]
        rank=f'P{e.rank:.1f} · {e.count} 周' if e.rank is not None else f'待补 {e.count}/26'
        rows.append([label,change,threshold,status,trend,rank])
    return table('指标|周变化|阈值|判定|连续三周|历史分位',rows)


def weekly_archive(book,anchor):
    weeks=[(anchor-WEEK*n).strftime('%G-W%V') for n in range(1,WINDOW+1)]
    tables=[]
    total=0
    for kind,name,units in [
        ('thermal','动力煤',['%','万吨/日','万吨','元/吨','天','万吨']),
        ('coking','炼焦煤',['万吨/日','万吨/日','万吨','元/吨','元/吨','%'])]:
        series=book.get('history',{}).get(kind,{})
        sources=book.get('weekly_sources',{}).get(kind,{})
        heads=['统计周']
        for key,label,unit in zip(LIMITS[kind],(*NAMES[kind],*AUX[kind]),units):
            count=sum(series.get(key,{}).get(w) is not None for w in weeks)
            total+=count
            heads.append(f'{label}<small>{unit} · {count}/{WINDOW}</small>')
        rows=[]
        for w in weeks:
            cells=[]
            for key in LIMITS[kind]:
                v=series.get(key,{}).get(w)
                source=sources.get(key,{}).get(w,{})
                label='<span>待补</span>' if v is None else fmt(v)
                if v is not None and source.get('value')==v and source.get('url','').startswith('https://'):
                    url=escape(source['url'])
                    method=source['method']
                    hint=escape(source['date']+' · '+method)
                    mark={'反算':'*','上周栏':'·前','计算':'·算','周环比反算':'·推'}.get(method,'')
                    if method=='周环比反算':
                        hint+=escape(f" · 次周 {source['next']} 万吨，周环比 {source['pct']:+.2f}%")
                    label=f'<a target="_blank" rel="noopener noreferrer" href="{url}" title="{hint}">{label}{mark}</a>'
                cells.append(f'<td>{label}</td>')
            rows.append(f'<tr><th scope="row">{w}</th>{"".join(cells)}</tr>')
        header=''.join(f'<th scope="col">{h}</th>' for h in heads)
        tables.append(f'<h4>{name}</h4><div class="weekScroll" tabindex="0"><table aria-label="{name}历史周值"><thead><tr>{header}</tr></thead><tbody>{"".join(rows)}</tbody></table></div>')
    capacity=WINDOW*sum(map(len,LIMITS.values()))
    return f"""<details class="evidence weekArchive"><summary>此前 {WINDOW} 周明细　已收录 {total}/{capacity} · 待补 {capacity-total}</summary>
    <p>{weeks[-1]} 至 {weeks[0]}，不含本周。点击带下划线的数值查原文，悬停查看依据日期。“前”取自周报上周栏，* 按同一周报绝对增减量或持平说明反算，“算”按同日库存与日耗计算。缺周不插值。</p>
    <p>动力煤取 462 家煤矿、沿海八省电厂、秦港 5500 大卡现货平仓价和不含黄骅的北方三港。炼焦煤取 523 家矿山、247 家钢厂、独立焦企全样本库存、京唐港山西产主焦煤库提价及全国独立焦化厂吨焦利润。</p>
    <p>秦港统一取山西产 5500 大卡周五现货平仓价，节假日取当周最后有效报价，按大同证券煤炭周报复核。吨焦利润按 Mysteel 全国 30 家独立焦化厂周度调研衔接，<a target="_blank" href="https://www.citicsf.com/e-futures/content/000501/824047" rel="noopener">7 月 9 日样本核对 ↗</a>。</p><p>北方三港取周四库存。“推”表示按次周库存及披露至小数点后两位的周环比反算，仅保留唯一匹配的整数万吨值。反算值参与分位和趋势计算，历史分位仅代表有效周次。</p>
    {''.join(tables)}</details>"""


def weekly_view(book,data,monthly=None):
    stamp,target=periods(book,book['signals'][0])
    year=book.get('year',stamp.year)
    anchor,thermal,coking=book['signals']
    week=anchor.strftime('%G-W%V')

    def card(kind,name,line,rows):
        metrics=evaluate(kind,line,anchor,book.get('history',{}).get(kind,{}))
        title,note,watch=assess(kind,line,anchor,metrics)
        ranks=sum(e.rank is not None for e in metrics.values())
        trends=sum(e.trend is not None for e in metrics.values())
        def coverage(count):
            return '齐全' if count==len(metrics) else f'{len(metrics)-count} 项待补'
        links=[]
        for key,label,unit,change_unit,dest in rows:
            r=line[key]
            available=r.week==anchor and r.value is not None
            value='待补'
            if available:
                num=f'{r.value:.1f}' if key=='days' else fmt(r.value,key=='profit')
                value=num+('' if unit=='%' else ' ')+unit
            change='待补' if r.direction(anchor) is None else (
                fmt(r.delta,True)+('' if change_unit=='%' else ' ')+change_unit if r.delta else '持平')
            links.append(f'<a href="#s{dest}"><span>{label}</span><b>{value}</b><small>{change} ↗</small></a>')
        actual=[r for r in book.get('annual',{}).get(name,[]) if not r['forecast'] and r['year']<stamp.year]
        last=max(actual,key=lambda r:r['year'],default=None)
        gap=last['gap'] if last else None
        annual_text='实际差额待补'
        if gap is not None:
            state='盈余' if gap>0 else '短缺' if gap<0 else '平衡'
            annual_text=f'{last["year"]} 年实际　{fmt(gap,True)} 万吨 · {state}'
        series=(monthly or {}).get(kind,{})
        m,status,change=monthly_signal(year,series,target)
        scope='行业差额' if kind=='thermal' else '表观差额'
        month_text=f'{target:%Y-%m}　{scope}待补'
        if m:
            month_text=f'{year}-{m:02}　{scope} {fmt(series[m]["gap"],True)} 万吨'
        missing=review_months(year,series,target)
        if missing:
            review=f'待补 {missing}的{scope}，再核对最近两个月的变化。'
        else:
            review=f'上月{scope} {fmt(series[m-1]["gap"],True)} 万吨，需结合季节性复核。'
        badge,headline=verdict(gap if last and last['year']==stamp.year-1 else None,change,metrics)
        return f'''<article><header><b>{name}</b><span>{badge}</span></header>
        <h3>{headline}</h3>
        <div class="cycleRows">
        <a class="cycle" href="#s08"><b>年度</b><span>{annual_text}</span></a>
        <a class="cycle" href="#s01"><b>月度</b><span>{month_text} <em class="{'pending' if change is None else ''}">{status if m else '暂无实绩'}</em></span></a>
        <a class="cycle" href="#s02"><b>周度</b><span>{week}　{title}</span></a>
        </div>
        <footer><b>下周观察</b><span>{watch}</span><b>月度复核</b><span>{review}</span></footer>
        <details class="weekAudit"><summary>周度判断依据与指标<span>趋势 {coverage(trends)}　分位 {coverage(ranks)}</span></summary>
        <p>{note}</p><div class="weekRows">{''.join(links)}</div>
        {weekly_evidence(kind,metrics)}
        <p>待补项显示已有周数 / 最少周数。趋势需连续 4 个周值，分位需此前 52 周内至少 26 个周值。</p></details></article>'''

    count=data[2]['output']['sample']['count']
    coal=card('thermal','动力煤',thermal,[
        ('days','沿海八省电厂可用天数','天','天','35'),
        ('port','北方三港库存','万吨','%','41'),
        ('supply',f'{count} 家煤矿产能利用率','%','个百分点','22')])
    steel=card('coking','炼焦煤',coking,[
        ('profit','独立焦企吨焦利润','元/吨','元/吨','52'),
        ('mills','247 家钢厂盈利率','%','个百分点','33'),
        ('supply','523 家矿山日均精煤产量','万吨','万吨','22')])
    return f'''<section id="s00" class="weeklyView">
    <header><h2>综合判断</h2><span>快照 {stamp}　·　最近完整月 {target:%Y-%m}　·　点击各周期查看明细</span></header>
    <div class="pair">{coal}{steel}</div>
    {weekly_archive(book,anchor)}
    <details class="evidence"><summary>三个周期如何衔接</summary>
    <p>年度取上年实际差额，正值为盈余，负值为短缺。更早实绩只作历史参考，机构预测不参与判断。</p>
    <p>月度用快照日前最近结束的自然月与其上月比较。差额下降表示趋紧，上升表示趋松，仍有盈余时也可能趋紧。炼焦煤采用表观差额，需复核进口折算和季节性。滞后、断月或仅有拆分估算时，暂停月度验证。</p>
    <p>周度去库涨价或累库降价，且供需方向不冲突，才与月度交叉验证。月周一致时再对照上年背景，分歧时优先核查补库和运输。仅有周度信号时不推断全国缺口或年度反转。下方历史选择不改变快照判断。</p>
    <p>动力煤看煤矿利用率、电厂耗煤、沿海八省电厂存煤和秦港现货价。炼焦煤看精煤产量、钢厂铁水、独立焦企库存和京唐港主焦煤价。顶部保留原始周变化，判断使用过滤后的方向。</p>
    <p>波动过滤　周变化绝对值达到表内阈值才计入方向。百分比以上周值为基数，利用率和盈利率用百分点。阈值是初始研究参数，尚未回测校准。</p>
    <p>连续趋势　连续三次周变化同向且累计幅度达到周阈值的两倍，可确认趋势，即使最后一周幅度偏小。周值不足时只看可核验的单周变化。</p>
    <p>历史分位　以本周水平对比此前 52 周，至少 26 个有效周值，同值按一半计入。达到 P80 视为高位，P20 及以下视为低位。分位用于识别持续变化或反转风险，不单独触发涨跌判断。</p>
    <p>供应下降或需求上升，另一项平稳或支持同一方向，提示趋紧。反向变化提示趋松。供需同步增减时不比较不同样本的变化幅度。再用去库与涨价、累库与降价核对，若信号相反则优先跟踪分歧。样本变化不能推算全国供需缺口。</p>
    <p>四项中有缺值、更新周次不一致或价格缺少上周报价，该煤种暂停判断。电厂可用天数、港口库存及钢焦利润用于解释采购压力。</p></details></section>'''


def render(book,data,series_by_kind):
    year=book['year']
    _,target=periods(book,book['signals'][0])
    latest={k:monthly_signal(year,rows,target)[0] or target.month for k,rows in series_by_kind.items()}
    html=subnav(0,['综合判断','年度平衡','月度平衡','周度库存','动力煤','炼焦煤','月度趋势','企业对比','长期情景'],
                [0,8,1,2,3,4,5,6,7])
    html+=weekly_view(book,data,series_by_kind)
    html+=annual.render(book['annual'])
    # 明细可追踪到最新贸易月，供需差额允许滞后。
    through=0
    for m in range(1,13):
        if any(rows[m]['trade'] is None for rows in series_by_kind.values()):
            break
        through=m
    end=max(1,min(12,12*(target.year-year)+target.month))
    trade_status=f'1–{through} 月两种煤进出口均已覆盖' if through else '进出口数据尚未连续覆盖'
    def coverage(kind):
        rows=series_by_kind[kind]
        groups=[]
        for m in range(1,end+1):
            r=rows[m]
            if r['gap'] is not None:
                continue
            if r.get('estimate'):
                missing='仅披露合计'
            elif kind=='thermal':
                missing='待补'+ '和'.join(name for key,name in [('supply','同口径总供应'),('use','消费')] if r.get(key) is None)
            else:
                missing='待补'+ '和'.join(name for key,name in [('domestic','国内供应'),('use','消耗'),('trade','净进口')] if r.get(key) is None)
            if groups and groups[-1][1]==m-1 and groups[-1][2]==missing:
                groups[-1][1]=m
            else:
                groups.append([m,m,missing])
        return '，'.join((f'{a}–{b}' if a!=b else str(a))+' 月'+reason for a,b,reason in groups) or '各月可算'
    options=''.join(f'<option value="{m}" {"selected" if m==end else ""}>{m} 月</option>' for m in range(12,0,-1))
    html+=f'''<section id="s01" class="topic"><div class="balancehead"><h3>全国月度供需平衡 · 已披露数据</h3>
    <label>{year} 年　<select id="period" aria-label="选择平衡月份"><option value="latest">各自最新可算月</option>{options}</select></label></div>
    <div class="coverage0">{trade_status}。动力煤 {coverage('thermal')}。炼焦煤 {coverage('coking')}。</div>
    <div class="balancehint">单位为万吨实物量 · 点击月份同步查看两种煤 · 两图刻度独立，柱高仅在同品种内比较　 <b>■ 供应高于消费</b>　<em>■ 供应低于消费</em>　— 待补</div><div class="pair">'''
    for kind,name in [('thermal','动力煤'),('coking','炼焦煤')]:
        rows=series_by_kind[kind]
        views=''.join(panel(kind,m,r,book[kind]["ytd"].get(str(m),{})) for m,r in rows.items())
        html+=f'<article class="box ledger" data-latest="{latest[kind]}">{views}{history(rows,name)}</article>'
    html+='</div>'
    html+='''<details class="evidence"><summary>查看完整月表、还原方法与数据来源</summary>
    <p>动力煤采用煤炭资源网总供应与总消费。炼焦煤国内供应不含兰炭用煤，进出口采用海关炼焦煤实物量，不能排除部分进口原煤入洗后与国内精煤重复。出口由吨换算成万吨，先计算再四舍五入。</p>'''
    for kind in ('thermal','coking'):
        thermal=kind=='thermal'
        hist=[]
        for m in range(1,end+1):
            r=series_by_kind[kind][m]
            hist.append([f'{m} 月',fmt(r.get('domestic')),fmt(r.get('imports')),fmt(r['exports']),
                         fmt(r['trade']),fmt(r['supply']),fmt(r.get('use')),fmt(r['gap'],True)])
        if thermal:
            html+='<h4>动力煤 · 万吨</h4>'+table('月份|国内供应|进口|出口≈|净进口≈|行业总供应|消费|行业差额',hist)
            html+='''<p>贸易按非炼焦煤统计，包含无烟煤。出口约等于煤及褐煤出口减炼焦煤出口，全煤数据仅精确到万吨。1 月进口和全煤出口由 1–2 月累计扣除 2 月。行业差额沿用月报总供应减消费，未另扣出口。5–7 月国内供应加进口与月报总供应接近，展开月卡可看扣出口后的可供量估算。1 月和 4 月总供应及总消费由累计数还原。4 月国内供应取自分省供应统计，与月报总供应分列。</p>'''
            html+='<p>'+' '.join(f'{m} 月'+r['reference'] for m,r in series_by_kind[kind].items() if r.get('reference'))+'一般烟煤与原动力煤范围尚未核实，未并入总供应。</p>'
        else:
            html+='<h4>炼焦煤 · 万吨</h4>'+table('月份|国内供应|进口|出口|净进口|表观供应|消耗|表观差',hist)
            combined=calculate(book['coking']['ytd']['2'],kind)
            html+=f'<p>1–2 月合计国内供应 {fmt(combined["domestic"])}、消耗 {fmt(combined["use"])}、表观差 {fmt(combined["gap"],True)} 万吨。3 月进口按海关数据修正为 1,242.36 万吨。4 月和 7 月采用中焦协披露的单月值。11 月海关确认出口为零。</p>'
            estimates=[(m,r['estimate']) for m,r in series_by_kind[kind].items() if r.get('estimate')]
            if estimates:
                html+='<h4>炼焦煤 · 1–2 月拆分估算（不计入实绩）</h4>'+table('估算月份|国内供应≈|消耗≈|表观差≈',
                    [(f'{m} 月',fmt(e['domestic']),fmt(e['use']),fmt(e['gap'],True)) for m,e in estimates])
                html+='<p>中焦协披露 3 月国内供应、消耗分别环比增长 18.64%、11.34%。用 3 月数量除以对应增长系数，四舍五入至整数万吨得到 2 月估算，再从 1–2 月合计扣减得到 1 月估算。环比及贸易数据取整可能造成误差。</p>'
    html+='''<p>缺失分项不填零，缺少供应或消费时不计算差额。</p>
    <p>全国跨区流量抵销。严格口径下，理论库存变化＝同品种可供量 − 实耗 − 损耗。实际库存变化＝同范围期末 − 期初。未解释差额＝理论变化 − 实际变化。样本库存不代替全国库存。</p><div class="citations">'''
    html+=''.join(f'<a href="{escape(url)}" target="_blank" rel="noopener">{escape(title)} ↗</a>' for title,url in book['sources'].values())
    html+='</div></details></section>'
    packs=[]
    for key,link in [('thermal','35'),('coking','41')]:
        w=weekly(book['weekly'][key])
        fields=[('上周库存（反推）',w['previous']),('本周库存',w.get('inventory')),('库存周变化',w.get('stock_change')),('库存可用天数',w['days'])]
        missing=[('下一周预计实耗',w.get('next_week_use')),('目标库存天数',w.get('target_days')),('已锁定到货',w.get('secured')),('可交付未锁定货源',w.get('available'))]
        pending='、'.join(k for k,v in missing if v is None)
        packs.append(block(('动力煤' if key=='thermal' else '炼焦煤')+' · '+w['sample'],w['week']+' · 万吨、天 · 同样本环比',
              '<dl class="readings">'+''.join(line(k,v,k=='库存周变化') for k,v in fields)+line('待采购量',w['need'])+line('现货采购缺口',w['gap'],True)+'</dl>'+
              (f'<p>待补项　{pending}</p>' if pending else '')+f'<a href="#s{link}">查看样本与来源 ↗</a>'))
    return html+'''<section id="s02" class="topic"><h3>周度库存与采购验证</h3><div class="pair">'''+''.join(packs)+'''</div>
    <p>以本周库存为下周起点。待采购量＝预计周耗＋目标期末库存−本周库存−已锁定到货，最低取零。再抵扣同品级、同交货地、同周可交付的未锁定货源。缺项保留“待补”，不按零计算。</p></section>'''
