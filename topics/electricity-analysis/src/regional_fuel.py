"""06 fuel reconciliation. Keys are (calendar period, province); national targets from 01A."""
import json
from provincial_rates import estimate,sheets
from paths import DATA

RAW='分省分燃料原始'
FACTORS='煤气电月度校准'
TABLE='火电空间与动力煤'
AUDIT='分省年度月度对账'

def panel(add,tables,fuel,demand):
    source=json.loads((DATA/'06_fuel.json').read_text())
    raw={tuple(r[:2]):r for r in source}
    provinces=[r[0] for table in tables if table[0]=='省份字典' for r in table[3]]
    monthly={r[0]:r for r in fuel['燃料月报'][3:]}
    annual={str(r[0]):r for r in fuel['煤气电历史'][3:] if isinstance(r[0],int)}
    periods=sorted(annual)+sorted(monthly)
    keys=[(t,p) for t in periods for p in provinces]
    if len(provinces)!=31 or len(raw)!=len(source) or set(keys)!=set(raw):
        raise ValueError('分燃料期间或省份与 01A 不一致，检查 06_fuel.json')
    for r in source:
        if min(r[2:])<0 or abs(r[2]-sum(r[4:]))>.011:raise ValueError(r)
    index={k:i for i,k in enumerate(keys,4)}
    add(RAW,'Ember 中国分省估算 · 亿千瓦时，TWh × 10。原始年报和月报分别保留，零值为来源值，非无机组证明。1–2 月有拆分。','期间 省份 化石合计 生物质 煤电 气电 其他化石',[raw[k] for k in keys])
    for tab in tables:
        if tab[0] in ('年度电量平衡','月度电量平衡'):
            tab[2].extend(['煤电原始','气电原始','其他化石原始'])
            for r in tab[3]:
                v=raw.get(tuple(r[:2]))
                if v and any(abs(a-b)>.001 for a,b in zip(r[12:14],v[2:4])):raise ValueError('06 原始版本不一致 '+str(r[:2]))
                r.extend(v[4:7] if v else [None]*3)
    standard,heat=[fuel['动力煤需求'][j][1] for j in (7,8)]
    levels,details,prov,normal=estimate(raw,provinces,monthly,annual)
    sheets(add,details,prov)
    params=[];factors=[];rows=[];audit=[]
    lookup={t:i for i,t in enumerate(periods,4)}
    for t in periods:
        j=lookup[t];a=annual.get(t) or monthly[t]
        y=t[:4];prev=str(int(y)-1)+t[4:]
        start=index[t,provinces[0]];end=start+30
        rate=annual.get(y,annual[max(annual)])[10]
        def total(sheet,col):
            return f"=SUM('{sheet}'!{col}{start}:{col}{end})"
        params.append([t,demand.get(t),demand.get(prev),f'=B{j}-C{j}' if t in demand and prev in demand else None,
                       total(RAW,'C'),a[1],a[2],rate,standard,heat])
        factors.append([t,total(RAW,'E'),total(RAW,'F'),total(RAW,'G'),f"='区域分析参数'!F{j}",f"='区域分析参数'!G{j}",
                        f'=E{j}/B{j}' if t in monthly else None,f'=F{j}/C{j}' if t in monthly else None,
                        total(TABLE,'G'),total(TABLE,'H'),f'=I{j}-E{j}',f'=J{j}-F{j}',total(TABLE,'Q'),total(TABLE,'L'),normal.get(t)])
        for p in provinces:
            i=index[t,p];prior=index.get((prev,p))
            def delta(c):return f'={c}{i}-{c}{prior}' if prior else None
            def summed(c,prefix=''):
                refs=','.join(prefix+c+str(index[f'{y}-{m:02}',p]) for m in range(1,13))
                return f'=SUM({refs})'
            c,g,intensity,c0,g0=levels[t,p]
            if t in monthly:
                coal=c
                gas=g
                other=f"='{RAW}'!G{i}"
            else:
                coal,gas,other=map(summed,'GHO')
                b=len(audit)+4
                audit.append([t,p,*[f"='{TABLE}'!{col}{i}" for col in 'GHOL'],
                              *[summed(col,f"'{TABLE}'!") for col in 'GHOL'],
                              *[f'={c}{b}-{d}{b}' for c,d in zip('CDEF','GHIJ')]])
            rows.append([t,p,raw[t,p][2],raw[t,p][3],f'=C{i}+D{i}',delta('E'),coal,gas,
                         f'=E{i}-G{i}-H{i}',intensity if c else None,f'=G{i}*J{i}/100' if c else 0,
                         f"=K{i}*'区域分析参数'!I{j}/'区域分析参数'!J{j}",delta('L'),delta('G'),other,delta('H'),
                         f'=C{i}-G{i}-H{i}-O{i}',delta('O'),c0,g0,
                         f"=S{i}*'区域分析参数'!H{j}/100*'区域分析参数'!I{j}/'区域分析参数'!J{j}",
                         delta('U'),f'=M{i}-V{i}' if prior else None,
                         f"=G{i}*'区域分析参数'!H{j}/100*'区域分析参数'!I{j}/'区域分析参数'!J{j}",
                         f'=X{i}-X{prior}-V{i}' if prior else None,f'=W{i}-Y{i}' if prior else None])
    add('区域分析参数','全国煤气电、发电煤耗和热值来自 01A，最新年沿用上年煤耗。历史缺少分省用电的月份仅用于燃料核算。','期间 全国用电 上年同期 全国增量 分省化石合计 全国煤电 全国气电 克标煤每度 标煤千卡每kg 动力煤千卡每kg',params)
    add(FACTORS,'亿千瓦时。原系数为披露校准前全国量与省合计之比。按披露时段锁定省份后分配余量。煤耗系数用于月度总用煤对齐。年度取月度校准结果合计，不做第二次校准。化石差额单列，不摊入其他化石。','期间 原煤电合计 原气电合计 原其他化石 目标煤电 目标气电 原煤电系数 原气电系数 校准煤电 校准气电 煤电差 气电差 化石差额 动力煤万吨 煤耗系数',factors)
    add(TABLE,'电量亿千瓦时。校准煤电、气电与其他化石按月汇总。火电代理取原化石加生物质。同比增量缺基期留空。发电用煤按分省估算煤耗折算，原模型使用全国煤耗。先校准电量再调整煤耗，两项对同比增量的影响合计为修正额。未含供热。','期间 省份 化石 生物质 火电代理 火电增量 校准煤电 校准气电 生物质及其他与差额 克标煤每度 标煤万吨 动力煤万吨 动力煤增量万吨 煤电增量 其他化石 气电增量 化石校准差 其他化石增量 原煤电 原气电 原动力煤万吨 原增量万吨 增量修正万吨 仅调电量用煤万吨 电量修正万吨 煤耗修正万吨',rows)
    add(AUDIT,'年度减逐月加总。发电量单位亿千瓦时，动力煤单位万吨。差值应为零，微小浮点差忽略。','年度 省份 年煤电 年气电 年其他化石 年动力煤 月和煤电 月和气电 月和其他化石 月和动力煤 煤电差 气电差 其他差 动力煤差',audit)
    from regional_backtest import extend
    extend(add,provinces,annual,levels,standard/heat,index)
    return index,lookup

def audit(book,model,check):
    """Recompute independently of Excel's formula cache, including provincial distribution."""
    from collections import defaultdict
    source={(r[0],r[1]):r for r in book[RAW][3:]}
    values={(r[0],r[1]):r for r in book[TABLE][3:]}
    places=[r[0] for r in book['省份字典'][3:]]
    targets={r[0]:r for r in model['燃料月报'][3:]}
    years={str(r[0]):r for r in model['煤气电历史'][3:] if isinstance(r[0],int)}
    std,heat=[model['动力煤需求'][j][1] for j in (7,8)]
    expected={(t,p) for t in [*years,*targets] for p in places}
    check('06 分燃料覆盖',max(targets),len(expected),len(expected & source.keys() & values.keys()),'省期',0)
    check('06 分燃料重复及多余行',max(targets),2*len(expected),len(book[RAW])+len(book[TABLE])-6,'行',0)
    if source.keys()!=expected or values.keys()!=expected:return []
    levels,details,proxies,norm=estimate(source,places,targets,years)
    check('06 省级煤耗参数复核',max(targets),1,int(book['分省煤电煤耗'][3:]==proxies),'一致',0)
    from provincial_rates import load
    observed=[[p,*[float(v) if v else None for v in r]] for p,*r in load('cec_rates')]
    check('中电联煤耗原表复核',max(targets),1,int([r[:6] for r in book['煤耗披露原表'][3:]]==observed),'一致',0)
    actual=book['煤气电披露核验'][3:]
    check('06 披露记录',max(targets),len(details),len(actual),'条',0)
    for row,exp in zip(actual,details):
        t,p,f,scope,policy,value,old,new=row[:8]
        check(p+f+'披露源值及范围',t,1,int(row[:6]==exp[:6] and row[10:]==exp[10:]),'一致',0)
        ix=6 if f=='煤电' else 7
        measured=sum(values[u,p][ix] for u in targets if u[:4]==t[:4] and u<=t)
        check(p+f+'校准前后复算',t,0,max(abs(old-exp[6]),abs(new-measured),abs(new-exp[7]),abs(new-value-row[9])),'亿度')
        if policy=='下限核验':check(p+scope+f+'下限',t,0,max(0,value-measured),'亿度')
        elif policy!='只比较':check(p+f+policy,t,value,measured,'亿度')
    report=[];annual=defaultdict(lambda:[0.]*4)
    for t in sorted(targets)+sorted(years):
        target=targets[t] if t in targets else years[t]
        rate=years.get(t[:4],years[max(years)])[10]
        prior=str(int(t[:4])-1)+t[4:]
        raw=[sum(source[t,p][j] for p in places) for j in (4,5,6)]
        totals=[sum(values[t,p][j] for p in places) for j in (6,7,14,11,16)]
        for j,label in enumerate(('煤电','气电')):
            check('01A→分省'+label+'合计',t,target[j+1],totals[j],'亿度')
        check('01A→分省发电用煤',t,target[1]*rate/100*std/heat,totals[3],'万吨')
        gaps=[0.,0.,0.,0.]
        rate_error=0
        for p in places:
            a=source[t,p];r=values[t,p]
            c,g,intensity,oldc,oldg=levels[t,p]
            rate_error=max(rate_error,abs((r[9] or 0)-((intensity or 0) if c else 0)),abs(r[23]-c*rate/100*std/heat),abs(oldc-r[18]),abs(oldg-r[19]),abs(oldc*rate/100*std/heat-r[20]))
            if t in targets:
                o=a[6]
                for j,v in enumerate((c,g,o,r[11])):
                    annual[t[:4],p][j]+=v
            else:
                c,g,o,total=annual[t,p]
                gaps[1]=max(gaps[1],abs(total-r[11]))
            gaps[0]=max(gaps[0],abs(r[6]-c),abs(r[7]-g),abs(r[14]-o),abs(r[2]-c-g-o-r[16]))
            gaps[1]=max(gaps[1],abs(r[11]-c*(intensity or 0)/100*std/heat),abs(r[10]-c*(intensity or 0)/100))
            gaps[2]=max(gaps[2],abs(a[2]-sum(a[4:7])))
            if (prior,p) in values:
                gaps[3]=max(gaps[3],abs(r[12]-r[21]-r[22]),abs(r[22]-r[24]-r[25]),abs(r[23]-values[prior,p][23]-r[21]-r[24]))
                for idx,j in [(20,21),(6,13),(7,15),(14,17),(11,12)]:
                    gaps[3]=max(gaps[3],abs(r[idx]-values[prior,p][idx]-r[j]))
        check('逐省独立校准最大差' if t in targets else '分省年度与月度最大差',t,0,gaps[0],'亿度')
        check('分省煤耗及原模型复核',t,0,rate_error,'各自单位')
        check('逐省折煤最大差',t,0,gaps[1],'万吨')
        check('化石原始分项舍入',t,0,gaps[2],'亿度',.011)
        if prior in targets or prior in years:check('分省同比增量复算',t,0,gaps[3],'各自单位')
        report.append([t,*raw,*totals,*gaps])
    return report
