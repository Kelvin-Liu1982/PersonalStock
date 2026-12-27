"""03 P1. Rebuild from the publication snapshot and 01A coal assumptions."""
import json
from paths import DATA

NAMES = ['全国风光消纳','分省风光消纳','储能与抽水蓄能','风光替代与动力煤','电力碳排放','国内碳强度','分行业电气化率']

def detail_tables(balance):
    d=json.loads((DATA/'03_p1.json').read_text())
    sheets=[]
    def add(note,headers,rows,widths=None):
        sheets.append([NAMES[len(sheets)],note,headers.split(),rows,widths])
    rows=[]
    for i,(date,w,p,org,source) in enumerate(d['national'],4):
        rows.append([date,w,p,f'=100-B{i}',f'=100-C{i}',org,source])
    add('利用率取补为受限比例，2024 年新规仅计系统原因。26Q3 等季度标签均为年初累计。来源编号见转型数据来源。',
        '期间 风电% 光伏% 风电受限% 光伏受限% 发布及处理 来源',rows,[15,13,13,16,16,46,21])
    rows=[]
    for j,period in enumerate(d['periods']):
        base=len(rows)+4
        for r in d['areas']:
            i=len(rows)+4
            rows.append([period,r[0],*r[1+2*j:3+2*j],f'=C{i}-C${base}',f'=D{i}-D${base}',d['regionalSources'][j]])
    add('监测预警中心累计口径。差值为地区减同表全国，内蒙古按蒙东和蒙西分别列示。全国不取省份均值。',
        '期间 地区 风电% 光伏% 风电差(百分点) 光伏差(百分点) 来源',rows,[20,14,14,14,21,21,22])
    rows=[]
    for i,(date,p,e,h,s) in enumerate(d['storage'],4):
        rows.append([date,p,e,h,f'=B{i}+D{i}',f'=C{i}/B{i}' if e else 2.1,f'=B{i}/E{i}*100',s])
    add('期末在运规模。新型储能时长为能量除功率，2022 年取披露约值。抽蓄仅计功率，合计不可再叠加到全国装机。',
        '期末 新型储能GW 电量规模GWh 抽蓄GW 两类合计GW 新型时长h 新型功率占比% 来源',rows,[15,17,18,14,17,16,20,24])
    hist=balance['煤气电历史'][3:13]
    uses=next(r[1:] for r in balance['累计电量平衡'] if r[0]=='全社会用电增量')
    a,b,src=d['useNov']
    rows=[]
    for j in range(19):
        i=j+4
        annual=j<9
        if annual:
            label=str(hist[j+1][0])
            use=hist[j+1][14]-hist[j][14]
            rate=hist[j+1][10]
            sheet,k,prev='发电结构年度',5+j,4+j
        else:
            label=f'2026-{j-7:02}'
            use=uses[j-9]
            rate=hist[-1][10]
            sheet,k,prev='发电结构累计',j+7,j-4
        delta=lambda col:f"='{sheet}'!{col}{k}-'{sheet}'!{col}{prev}"
        rows.append([label,delta('F'),delta('G'),f'=B{i}+C{i}',use,f'=IF(E{i}>0,D{i}/E{i}*100,"")',
                     delta('I'),rate,50 if j==0 else '=I$4',f'=D{i}*I{i}/100',f'=J{i}*H{i}/100',
                     f'=K{i}*7000/5500','01A'])
    add('电量为亿kWh。2026 为年初累计。I4 可改为 0–100。正值表示情景节煤，煤电同比统一取 01A 月报。煤耗沿用 01A，2026 沿用 2025。',
        '期间 风电增量 光伏增量 风光增量 用电增量 增量覆盖% 煤电同比增量 煤耗gce/kWh 替代假设% 替代煤电 标煤万吨 5500大卡煤万吨 用电来源',rows)
    rows=[]
    for year in range(2016,2026):
        data=[r for r in d['ember'] if r[0].startswith(str(year))]
        assert len(data)==12
        rows.append(['年度',str(year),*[round(sum(r[c] for r in data),3) for c in (1,2)]])
    for y in ['2025','2026']:
        data=[r for r in d['ember'] if r[0].startswith(y)][:11]
        assert len(data)==11
        start=len(rows)+4
        rows.extend([['月度',*r] for r in data])
        rows.extend([['累计',r[0],f'=SUM(C{start}:C{start+j})',f'=SUM(D{start}:D{start+j})'] for j,r in enumerate(data)])
    for i,row in enumerate(rows,4):
        row.extend([f'=D{i}/C{i}*1000','Ember'])
    add('Ember 中国发电生命周期温室气体估算。年度按月求和，强度按总排放除总发电量。2025 月值仅作同期基数。',
        '频率 期间 发电量TWh 排放MtCO₂e 强度gCO₂e/kWh 来源',rows,[16,18,22,22,24,16])
    add('发电侧 CO₂ 强度与全国电力平均排放因子用途不同。后者由 kg 换算为 g。空白表示本次未核实。',
        '年度 单位发电量CO₂克/千瓦时 全国电力平均因子克/千瓦时 来源',d['factors'],[15,35,35,25])
    rows=[]
    for y,*fields in d['sectors']:
        source=fields.pop(4)
        rows.append([y,*fields,*([None]*(12-len(fields))),source or '待核'])
    add('各年报告发布值，单位 %。同比为该版报告披露的可比增幅，单位百分点。2020 及 2023 农村按次年增幅反推。缺项留空。',
        '年度 工业 建筑 交通 农业与乡村居民生活 四大高载能 高技术及装备制造 消费品制造 批零住餐 工业同比 建筑同比 交通同比 农村同比 来源',rows)
    refs=[]
    for name,_,_,rows,_ in sheets:
        for r in rows:
            for key in r[-1].split():
                if key in d['urls'] and (name!='电力碳排放' or r==rows[0]):
                    ref=[name,('2016–2026' if key=='Ember' else r[0]),key,d['urls'][key]]
                    if ref not in refs: refs.append(ref)
    refs.append(['风光替代与动力煤','2017–2026','01A','01A 煤气电历史、累计电量平衡。2026 年 1–11 月用电增量为 98162 减 94602 亿千瓦时。'])
    sheets.append(['转型数据来源','编号对应各表来源列。分省表为监测预警中心，国内碳强度表先列发电量强度来源，再列电力平均因子来源。',
                   ['工作表','期间','编号','公开资料或底表'],refs,[25,20,16,100]])
    return sheets
