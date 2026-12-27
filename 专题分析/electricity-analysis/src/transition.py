"""03 snapshot builder: python3 src/transition.py | node src/transition_book.mjs NEW.xlsx.
Normal HTML builds read the verified Excel snapshot. Rebuild it after updating 01.
"""
import json
from paths import DATA
from transition_detail import detail_tables, NAMES
from xlsx_read import read_workbook

TYPES = ['火电','水电','核电','风电','太阳能','生物质','煤电','风光','可再生','非化石']
CAP, GEN = '装机结构', '发电结构'
AN, MO, YTD = '年度','月度','累计'
CONTRIB = '装机与发电贡献'
YEARS = range(2016,2026)
MONTHS = range(1,12)
def read(n):
    return read_workbook(next(DATA.glob(n+'_*.xlsx')))[0]

def index(w,name):
    return {str(r[0]):r for r in w[name][3:] if r[0]}

def build():
    one,old=read('01'),read('03')
    snap=json.loads((DATA/'03_transition_sources.json').read_text())
    fuel=json.loads((DATA/'01A_fuel.json').read_text())
    fuels={m:v for m,*v in fuel['months']}
    u=snap['urls']
    bio=[10.31,12.14,14.88,17.81,22.54,29.52,37.98,41.32,44.14,45.99,47.43]
    bio_gen=[647,794,906,1111,1326,1637,1824,1980,2083,2247]
    coal=[None,57.3,55.2,53,51.7,49.1,46.7,43.8,39.9,35.7,32.4]
    nf=[None]*5+[44.7,47,49.7,53.9,58.2,61.7]
    sheets=[]
    def tab(name,note,headers,rows,widths=None):
        sheets.append([name,note,headers,rows,widths])
    ref=[]
    def cite(period,kind,note,url):
        ref.append([str(period),kind,note,url])
    headers=['期间','全国',*TYPES,'全国减五类',*[k+'占比%' for k in TYPES],
             '非化石披露%','煤电披露%','非化石分项合成%','取数口径']
    def structure(name,rows,unit):
        for i,row in enumerate(rows,4):
            official,cs,note=row[9:]
            row[9:]=[f'=F{i}+G{i}',f'=D{i}+H{i}+J{i}',f'=E{i}+K{i}',f'=B{i}-SUM(C{i}:G{i})']
            row += [f'={c}{i}/B{i}*100' for c in 'CDEFGHIJKL']
            row += [official,cs,f'=W{i}',note]
            if official is not None:
                row[22]=f'=X{i}'
                row[25]=f'=L{i}/B{i}*100'
        tab(name,unit+'。占比以全国为分母，非化石占比优先采用披露值。L 列为分项合计，Z 列单列合成比例。煤电、生物质不可与火电相加。',headers,rows)
    ca,ga=[],[]
    for y in range(2015,2026):
        j=y-2015;k=str(y);i=j+4
        total=index(one,'全口径发电装机')[k]
        sub=index(one,'分类型发电装机')[k]
        ca.append([k,total[1],*sub[1:6],bio[j],880 if not j else f'=B{i}*Y{i}/100',nf[j],coal[j],
                   '01 年末。煤电按披露占比反推，2015 为约值'])
        cite(k,'装机五类及总量','01 分类型发电装机、全口径发电装机',total[6])
        cite(k,'生物质装机',str(bio[j])+' GW',u[j])
        cite(k,'煤电装机','全国年末占比或装机约数',u[j+11])
        if not j:continue
        sub=index(one,'分类型发电量')[k]
        total=index(one,'全口径发电量')[k][1]
        coal_gen=round(sum(v[0] for m,v in fuels.items() if m.startswith(k)),6)
        ga.append([k,total,*sub[1:6],bio_gen[j-1],coal_gen,
                   {2024:38.8,2025:42.2}.get(y),None,'01 年度。煤电取 01A 月报合计，按火电比重折算的对照值见 00B'])
        cite(k,'生物质发电',str(bio_gen[j-1])+' 亿千瓦时',u[[1,22,23,24,5,25,26,27,9,28][j-1]])
    structure(CAP+AN,ca,'年末 GW，2015 为基期')
    structure(GEN+AN,ga,'全年亿千瓦时')
    cite(2024,'非化石发电占比','38.8%，替代原倒推值 39.5%',u[39])
    cite(2025,'非化石发电占比','42.2%，采用中电联年度报告，替代供需快报 42.9%',u[38])
    cite('2020–25','非化石装机占比','保留原表年度披露序列，分项另按 01 与生物质重算','03 原非化石装机占比工作表')
    cm,gm,ym=[],[],[]
    for year in [2025,2026]:
        now=year==2026
        anchor=[47.43,47.62,47.91,48.18] if now else [45.99,46.27,46.69,46.94]
        for m in MONTHS:
            k=f'{year}-{m:02}';key='2026'+k[4:];i=len(cm)+4
            if m==1:
                vals=[f"=('{CAP+AN}'!{c}{year-2012}+{c}{i+1})/2" for c in 'BCDEFG']
            else:
                total=index(one,'全口径发电装机（月度）')[key]
                sub=index(one,'分类型发电装机（月度）')[key]
                vals=[total[1],*sub[1:6]] if now else [total[3],*sub[11:16]]
                cite(k,'装机','01 月末装机及上年同期',total[6 if now else 7])
            a,b=divmod(m,3)
            bio_m=anchor[a]+(anchor[min(3,a+1)]-anchor[a])*b/3
            # Interpolate quarterly coal capacity in GW. No extrapolated growth beyond Sep.
            cs={3:32,6:31.5,9:31.3}.get(m) if now else {3:34.9}.get(m)
            official={3:62,6:62.4,9:62.6}.get(m) if now else None
            if cs: coal_m=f'=B{i}*Y{i}/100'
            elif now:
                if m>9: coal_m=f'=I{i-m+9}'
                else:
                    start=f'I{i-b}' if a else "'装机结构年度'!I14"
                    coal_m=f'={start}+(I{i+3-b}-{start})*{b}/3'
            else:
                coal_m=f"='装机结构年度'!I13+('装机结构年度'!I14-'装机结构年度'!I13)*{m}/12"
            note='1 月为两端均值估算' if m==1 else '能源局月末' if m==11 else '01 月末'
            cm.append([k,*vals,round(bio_m,5),coal_m,official,cs,note+('，煤电按披露比例' if cs else '，煤电估算')])
            new=snap['ember'][k]
            t=index(one,'全口径发电量（月度）')[key]
            s=index(one,'分类型全口径发电量（月度）')[key]
            c,g=fuels[k][:2]
            bio_weight=new['Bioenergy']/(new['Bioenergy']+new['Other fossil'])
            gen=[t[1] if now else t[3],*(s[1:6] if now else s[11:16]),f'=(C{i}-I{i}-{g})*{bio_weight:.12f}',c]
            gm.append([k,*gen,None,None,'Ember 11 月版估算' if m==11 else '01 与 01A 快照，生物质按新版剩余燃料构成估算'])
            ym.append([k,*[f"=SUM('发电结构月度'!{c}{i-m+1}:{c}{i})" for c in 'BCDEFGHI'],None,None,'当年逐月累计，Ember 估算'])
    for n,rows,unit in [(CAP+MO,cm,'月末 GW'),(GEN+MO,gm,'单月亿千瓦时'),(GEN+YTD,ym,'年初至当月亿千瓦时')]:
        structure(n,rows,unit)
    for j,m in enumerate([3,6,9]):
        cite('2026-%02d'%m,'煤电与非化石装机','沿用季度报告披露的期末占比',u[29+j])
        for y,idx in [(2025,35+j),(2026,[33,32,34][j])]:
            cite(f'{y}-{m:02}','生物质装机','季末存量',u[idx])
    cite('月度','发电估算','全国月报采用同版 Ember，01 取总量与五类发电，01A 取煤气电。剩余火电按生物质与其他化石比例分配。',fuel['url'])
    cite('年度','发电量','2016–25 沿用 01 年度统计，各类之和与总量差额保留。煤电为 01A 比例映射。','01 分类型发电量、全口径发电量及 01A_fuel.json')
    cite('季度','版本处理','2026 前三季度不再用规上乘固定系数。季度末累计值均按月度估算相加后计算。','原快报一季度 40.5%、上半年 44.5% 只备查，原 45.1% 撤销。')
    cite('月度','装机估算','1 月取前一年末与 2 月末中点。生物质与煤电按季度锚点线性插值，10–11 月沿用 9 月容量。','2025 煤电以年末间插值为同期参照，估算仅用于结构分析。')
    tab('口径与来源','年报与月度口径独立，月度数据不替代全年披露。风光为风电加太阳能。可再生含水电、生物质及风光，非化石另含核电。',['期间','指标','处理方法','来源或补充说明'],ref,[16,24,63,94])
    return dict(sheets=sheets,electric=old['终端用能电气化率'],types=TYPES,detail=detail_tables(read('01A')))

def dashboard(tables,one):
    """Check the workbook snapshot against 01 before publishing any shared observations."""
    series={p:[] for p in [AN,MO,YTD]}
    cap={p:index(tables,CAP+p) for p in [AN,MO]}
    gen={p:index(tables,GEN+p) for p in series}
    for p,suffix in [(AN,''),(MO,'（月度）')]:
        for store,tot,mix in [(cap,'全口径发电装机','分类型发电装机'),
                               (gen,'全口径发电量','分类型全口径发电量' if p==MO else '分类型发电量')]:
            totals=index(one,tot+suffix)
            for date,row in index(one,mix+suffix).items():
                base=store[p].get(date)
                if not base or any(abs(x-y)>1e-5 for x,y in zip(base[1:7],[totals[date][1],*row[1:6]])):
                    raise ValueError(f'03 与 01 的 {date} {mix} 不一致，请重新生成 03 底表')
    fields='cap gen gap mean intensity capYoY genYoY add addShare delta deltaShare'.split()
    for r in tables[CONTRIB][3:]:
        p,date,name=r[:3]
        if not series[p] or series[p][-1]['date']!=date:
            end=cap[AN if p==AN else MO][date]
            series[p].append(dict(date=date,total=end[1],output=gen[p][date][1],
                                  disclosed=end[23],reported=gen[p][date][23],sources={}))
        row=series[p][-1]
        j=TYPES.index(name)+2
        values=[end[j],gen[p][date][j],*r[3:14]]
        row['sources'][name]=dict(zip(['gw','kwh',*fields],
            [round(x,7) if isinstance(x,(float,int)) else None for x in values]))
    series['detail']={name:tables[name][3:] for name in NAMES}
    return series

if __name__=='__main__':
    print(json.dumps(build(),ensure_ascii=False))
