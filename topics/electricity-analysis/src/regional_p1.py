"""06 regional estimates, transmission and plant samples."""
import json
from paths import DATA

def extend(add,P,data,one,green,refs,bounds):
    def load(k):return json.loads((DATA/('06_'+k+'.json')).read_text())
    plants,shape=load('geography')
    src=load('projects')
    refs.extend([
        ['WRI 1.3','Global Power Plant Database v1.3.0，WRI，CC BY 4.0。筛选中国五类电源，坐标匹配省界，气电取百兆瓦及以上样本。','https://datasets.wri.org/datasets/global-power-plant-database'],
        ['线路附表','Wu & Kan，2022 年线路附表，合并吉泉重复项，白鹤滩按线路名称校正受端。2018 负荷曲线折算分月权重与年利用小时。CC BY 4.0','https://zenodo.org/records/8322210'],
        ['价22','宁绍、祁韶、锡泰，输电价及核定损耗','https://www.ndrc.gov.cn/xwdt/tzgg/202204/t20220412_1321939_ext.html'],
        ['价23','白鹤滩两线临时价格，含线损','https://www.ndrc.gov.cn/xwdt/tzgg/202305/t20230515_1355752_ext.html'],
        ['跨区25','中电联 2025 年全国跨区、跨省输电量','https://chinapower.org.cn/detail/460068.html'],
        ['全国约束','全国用电和装机取 01 同名年度与月度表，含 11 月。','01 工作簿'],
        ['消纳','按原分区保留蒙东、蒙西及全国，来源码见 03。','03 工作簿 · 分省风光消纳']])
    refs.extend([[k,'国家能源局 11 月',url] for k,url in zip(['用电26','用电25','装机26','装机25'],src['nat'])])
    add('电站样本','WRI 1.3 历史样本，省份按坐标匹配。含旧容量、项目阶段差异，不能据此计算当前在运规模。','省份 电源 英文名称 编号 MW 纬度 经度 投运年参考 来源',sorted(plants),[14,14,62,22])
    add('重点电源基地','项目规模按各自披露，位置为示意。与历史样本可能重叠，禁止合计。','省份 电源 项目 MW 纬度 经度 范围 来源',src['projects'],[13,12,32,14,14,14,23,70])
    add('全国输电','跨区与跨省有重叠，禁止加总。跨省为约数。','年度 范围 亿千瓦时 同比% 来源',[['2025','跨区',9984,8,'跨区25'],['2025','跨省约',21000,6.3,'跨区25']],[20]*5)
    add('省际电量流向','研究矩阵非零记录，限境内 31 省。按送端 → 受端读取。来源见输电矩阵17/20及输电矩阵23。','年度 送端 受端 亿千瓦时',load('network'),[22]*4)
    lines=[]
    for i,r in enumerate(src['routes'],4):
        lines.append(r+['价23' if r[0].startswith('白鹤滩') else '价22' if r[7] else None,
                        f'=G{i}*10000/(D{i}*8760)' if r[6] and r[5]=='存量' else None])
    add('跨区输电工程','直流工程样本。金上送端涉及川藏。青豫电量约数。利用率＝2025 输电量÷额定容量÷8760，年内投运不算。电价为历史文件值。','工程 送端 受端 GW ±kV 进度 2025亿度 元每MWh 线损% 工程来源 电量来源 价源 利用率%',lines,[24,12,12,10,10,16,16,15,12,54,54,12,18])
    add('负荷纪录','各地报道的阶段高点，时点和调度范围不同，不等同于同口径年度最大负荷。','省份 观测期 GW 范围 来源',src['peaks'],[14,20,16,25,78])
    add('分区风光消纳','03 分省风光消纳，百分点差为当地减全国。缺数留空。','期间 地区 风电利用率% 光伏利用率% 风电差pp 光伏差pp 来源码',[r[:7] for r in green if r[0]],[21,18,21,21,17,17,20])
    add('负荷曲线参数','2018 年模拟小时负荷，各月电量占全年比重（0–1），等效小时＝全年电量÷峰值。来源见线路附表。','省份 '+' '.join(str(i)+'月' for i in range(1,13))+' 等效小时',[[p,*shape[p]] for p in P])
    use={k:v[0] for k,v in data.items() if v[0]}
    cap={k:v[10] for k,v in data.items() if v[10]}
    def monthly(name):
        a={}
        for t,v,_,prev,*rest in one[name+'（月度）'][3:]:
            if t:a[t]=v;a['2025'+t[4:]]=prev
        return a
    demand=monthly('全社会用电量')
    demand['2025-12']=sum(use['2025',p] for p in P)-sum(v for t,v in demand.items() if t.startswith('2025'))
    national={str(r[0]):r[1] for r in one['全口径发电装机'][3:] if r[0]}
    national.update(monthly('全口径发电装机'))
    national['2025-12']=national['2025']
    for y in ['2025','2026']:national[y+'-01']=(national[str(int(y)-1)]+national[y+'-02'])/2
    def distribute(a,t,total,weight):
        missing=[p for p in P if (t,p) not in a]
        if not missing:return
        rest=total-sum(a.get((t,p),0) for p in P)
        denom=sum(weight(p) for p in missing)
        assert rest>0 and denom>0,t
        for p in missing:a[t,p]=rest*weight(p)/denom
    # Anchor unreported year ends to growth in the national series. Local
    # definitions differ, so forcing additivity can breach reported minima.
    for t in ['2016','2017','2024','2025']:
        ref='2018' if t<'2018' else '2023'
        for p in P:
            estimate=cap[ref,p]*national[t]/national[ref]
            floor=max(bounds.get(p,0) if t=='2025' else 0,sum(x or 0 for x in data[t,p][11:16]))
            cap.setdefault((t,p),max(estimate,floor))
    for t in sorted(demand):
        for p in P:
            if t.startswith('2025'):
                w=(national[t]-national['2024'])/(national['2025']-national['2024'])
                estimate=cap['2024',p]*(1-w)+cap['2025',p]*w
            else:estimate=cap['2025',p]*national[t]/national['2025']
            cap.setdefault((t,p),estimate)
    add('装机补估核对','GW。全国与省级统计范围存在差异，补估后保留总量差。青海、重庆披露下限仅作约束，不属于精确值。','期间 全国装机 合并省级值 省级减全国 补估省数',
        [[t,national[t],round(sum(cap[t,p] for p in P),5),f'=C{i}-B{i}',sum(data[t,p][10] is None for p in P)] for i,t in enumerate(sorted(x for x in national if x>'2015'),4)],[21]*5)
    # Scale the unfixed cells only. Complete provincial series retain rounding differences.
    ts=sorted(t for t in demand if t.startswith('2025'))
    free={(t,p):shape[p][i] for p in P for i,t in enumerate(ts) if (t,p) not in use}
    for _ in range(35):
        for t in ts:
            distribute(use,t,demand[t],lambda p:free[t,p])
        for p in P:
            keys=[(t,p) for t in ts if (t,p) in free]
            if not keys:continue
            factor=(use['2025',p]-sum(use[t,p] for t in ts if (t,p) not in free))/sum(use[k] for k in keys)
            assert factor>0,p
            for k in keys:free[k]=use.pop(k)*factor
    use.update(free)
    for t in demand:
        if t.startswith('2026'):distribute(use,t,demand[t],lambda p:use['2025'+t[4:],p])
    rows=[]
    for k,v in sorted(data.items()):
        t,p=k
        if t=='2015':continue
        i=len(rows)+4
        rows.append([t,p,round(use[k],6) if not v[0] else None,round(cap[k],6) if not v[10] else None,
                     demand.get(t),national[t],round(use[k],6),round(cap[k],6),v[2],f'=I{i}-G{i}',f'=I{i}/G{i}*100'])
    add('分省补估','仅 C、D 为缺口模型值。G、H 合并基础表和补估，I 为 Ember。全国约束重复列示不可加总。默认看板关闭补估。','期间 省份 补估用电亿度 补估装机GW 全国用电约束 全国装机GW 合并用电亿度 合并装机GW 发电亿度 差额亿度 自给率%',rows)
    add('区域保供情景','2025 期末装机含补估。负荷按 2018 曲线推演，非实测。蓝本假设仅用于压力测试，不代表实际可靠出力。','省份 年用电亿度 等效小时 推演峰值GW 装机GW 可用比例% 受入GW 外送GW 备用目标% 备用率% 目标余量GW',
        [[p,use['2025',p],shape[p][-1],f'=B{i}*100/C{i}',round(cap['2025',p],6),50,0,0,15,f'=(E{i}*F{i}/100+G{i}-H{i})/D{i}*100-100',f'=E{i}*F{i}/100+G{i}-H{i}-D{i}*(1+I{i}/100)'] for i,p in enumerate(P,4)])
    add('补估方法','模型仅用于敏感性分析，不能替代披露值。','指标 计算方法',[
        ['2025 用电','用 2018 负荷曲线作初始权重。锁定已知月份，按省年度与全国月份交替缩放 35 轮。完整省份保留舍入差。12 月为省年度合计扣除前 11 月。'],
        ['2026 用电','全国月度扣已知省份，余量按上年同期合并用电占比分配。两年 1–2 月全国值使用两月均值。同比含机械分摊影响。'],
        ['年度装机','2016–17 以 2018 为基期，2024–25 以 2023 为基期，按全国装机增幅缩放。已知分项和、2025 青海 84 GW 与重庆 42 GW 作为下限。'],
        ['月度装机','2025 按全国装机变化进度在两年末值间插值，2026 按全国较 2025 年末增幅缩放。1 月全国装机取上年末与 2 月末均值。分项不推算。'],
        ['保供情景','可用电力＝期末装机×假设可用比例＋可靠受入－外送承诺。目标余量＝可用电力－推演峰值×（1＋备用目标）。不考虑检修、网架约束及同时率。']],[24,113])
