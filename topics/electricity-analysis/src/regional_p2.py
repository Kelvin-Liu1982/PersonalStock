"""Historical regional diagnostics. Never use forecast rows in 01A."""
from regional_backtest import NAMES
SHEETS={**NAMES,'rates':'分省煤电煤耗','verification':'煤气电披露核验','growth':'分省用电增量贡献','reliance':'电力外部依赖度','thermal':'火电空间与动力煤','risk':'区域供需风险监测','bridge':'火电增量分解','bounds':'风险关注线'}

def extend(add,tables,one,fuel):
    tab={s[0]:s[3] for s in tables}
    base={}
    for sheet in ('年度电量平衡','月度电量平衡'):
        for i,r in enumerate(tab[sheet],4):
            base[tuple(r[:2])]=(sheet,i,r)
    merged={tuple(r[:2]):(i,r) for i,r in enumerate(tab['分省补估'],4)}
    caps={tuple(r[:2]):(i,r) for i,r in enumerate(tab['分省分电源装机'],4)}
    demand={str(r[0]):r[1] for r in one['全社会用电量'][3:] if r[0]}
    demand['2015']=one['全社会用电量'][3][3]
    demand.update({r[0]:r[4] for r in tab['分省补估'] if '-' in r[0]})
    from regional_fuel import panel
    idx,lookup=panel(add,tables,fuel,demand)
    growth=[];risk=[];dep=[];bridge=[]
    for (t,p),(s,i,r) in base.items():
        if t=='2015':continue
        y=t[:4];prev=str(int(y)-1)+t[4:]
        def ref(col,idx=i):return f"'{s}'!{col}{idx}"
        def link(col,idx=i):return '='+ref(col,idx)
        def diff(col,idx):return link(col)+'-'+ref(col,idx)
        prevrow=base.get((prev,p))
        k=idx[t,p]
        j=lookup[t];par="'区域分析参数'!"
        dep_row=len(dep)+4
        hasuse=r[2] is not None
        pair=prevrow and hasuse and prevrow[2][2] is not None
        a=prevrow[1] if prevrow else None
        flow=r[8]!=None and r[9]!=None
        dep.append([t,p,link('C') if hasuse else None,link('D'),f'=D{dep_row}/C{dep_row}*100' if hasuse else None,
            link('I') if flow else None,link('J') if flow else None,f'=F{dep_row}-G{dep_row}' if flow else None,
            f'=H{dep_row}/C{dep_row}*100' if flow else None,f'=F{dep_row}/C{dep_row}*100' if flow else None,
            f'=C{dep_row}-D{dep_row}-H{dep_row}' if flow else None])
        if prevrow:
            b=len(growth)+4
            def use(period,ix):
                if base[period,p][2][2] is not None:return link('C',ix)
                return f"='分省补估'!C{merged[period,p][0]}"
            growth.append([t,p,use(t,i),use(prev,a),f'=C{b}-D{b}',f'={par}D{j}',f'=IF(F{b}=0,"",E{b}/F{b}*100)',f'=E{b}/{par}C{j}*100',
                           '基础' if pair else '含补估',f'=E{b}/D{b}*100'])
            # Utilization uses an average of adjacent period ends, never year-on-year for monthly hours.
            def hours(tt,rr):
                prior=str(int(tt)-1) if '-' not in tt else (str(int(tt[:4])-1) if tt.endswith('-01') else tt[:5]+f'{int(tt[-2:])-1:02}')
                if (prior,p) not in caps:return
                x,u=caps[tt,p];z,v=caps[prior,p]
                if u[4] and v[4]:return f"=({ref('M',rr)}+{ref('N',rr)})*200/('分省分电源装机'!E{x}+'分省分电源装机'!E{z})"
            h0,h1=hours(t,i),hours(prev,a)
            risk.append([t,p,f"='分省用电增量贡献'!J{b}" if pair else None,
                f"='电力外部依赖度'!E{dep_row}" if hasuse else None,f"='电力外部依赖度'!I{dep_row}" if flow else None,
                diff('O',a) if None not in (r[14],prevrow[2][14]) else None,
                f"='火电空间与动力煤'!F{k}",h0,h1,f'=H{b}-I{b}' if h0 and h1 else None,
                f"='火电空间与动力煤'!M{k}" if prev in lookup else None])
        if t in ('2020','2023'):
            first=str(int(t)-3);z=base[first,p][1];b=len(bridge)+4
            bridge.append([t,p,first,diff('C',z),diff('D',z)+'-('+ref('M')+'+'+ref('N')+'-'+ref('M',z)+'-'+ref('N',z)+')',
              diff('I',z)+'-'+ref('J')+'+'+ref('J',z),f'=D{b}-E{b}-F{b}',
              diff('M',z)+'+'+ref('N')+'-'+ref('N',z),f'=H{b}-G{b}'])
    bounds=[['水电增量','亿度','低于',0],['用电同比','%','高于',5],['自给率','%','低于',90],['净依赖度','%','高于',20],
            ['火电增量','亿度','高于',0],['火电小时变化','小时','高于',0],['风电利用率','%','低于',95],['光伏利用率','%','低于',95]]
    add(SHEETS['bounds'],'研究筛查假设，可调整 D 列。高于或低于关注线仅提示复核，不代表实际供电短缺。风光关注线用于看板分区消纳筛查。','监测指标 单位 方向 关注线',bounds,[28,18,18,28])
    for i,row in enumerate(risk,4):
        for n,col in enumerate('FCDEGJ'):
            op='<' if bounds[n][2]=='低于' else '>'
            row.append(f"=IF({col}{i}{op}'风险关注线'!D{n+4},1,0)" if row[ord(col)-65]!=None else None)
    add(SHEETS['growth'],'亿千瓦时。贡献率＝省增量÷全国增量，拉动＝省增量÷全国同期用电。全国和省表修订不同，不强制合计为 100%。任一期缺报均标含补估。','期间 省份 本期用电 同期用电 用电增量 全国增量 贡献率% 拉动百分点 数据范围 用电同比%',growth)
    add(SHEETS['reliance'],'亿千瓦时。净受入为正、净送出为负。依赖度＝矩阵净受入÷用电。仅 2017、2020、2023 有境内矩阵。口径差＝用电－发电－净受入。','期间 省份 用电 发电估算 自给率% 受入 送出 净受入 净依赖度% 受入占比% 口径差',dep)
    add(SHEETS['bridge'],'两期累计变化，亿千瓦时。火电空间＝用电增量－非火电增量－净受入增量。加平衡调整后等于火电代理增量，调整包含版本、跨境和统计差异。','期末 省份 基年 用电增量 非火电增量 净受入增量 火电空间 火电代理增量 平衡调整',bridge)
    add(SHEETS['risk'],'只用基础数据。电量同比增量为亿千瓦时，利用小时按火电代理÷期初期末平均火电装机换算。空白为缺数。负荷纪录和消纳分表展示，关注列 1 为触发，0 为未触发。','期间 省份 用电同比% 自给率% 净依赖度% 水电增量 火电增量 火电小时估算 同期小时估算 小时变化 动力煤增量万吨 水电关注 用电关注 自给关注 外来电关注 火电关注 小时关注',risk)
