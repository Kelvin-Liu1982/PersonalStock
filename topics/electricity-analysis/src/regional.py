"""Build 06 from the reviewed extract and the preserved pre-migration workbook.
python3 src/regional.py | node src/regional_book.mjs <staging-directory>
The HTML build reads only 06 for regional business data.
"""
import json
from collections import defaultdict
from paths import DATA
from xlsx_read import read_workbook
from transition import read

STAGES=['商运','在建','核准待建']
NUC='核电厂清单'
STAMP='2026-09-30'
def nuclear(old):
    # CNEA 2026 Q3, tables 1 and 3. Blocks follow the original project's unit order.
    generation={
        '秦山':[22.22,43.44,39.74,38.46,43.28,45.98,43.21,69.40,70.21],
        '大亚湾':[66.64,66.69,58.39,53.38,62.50,68.66],
        '田湾':[55.30,67.93,63.86,61.01,70.37,69.20],
        '红沿河':[68.73,58.51,57.48,58.24,69.05,63.26],
        '宁德':[61.50,70.29,69.34,59.24],'福清':[70.99,61.16,60.27,52.56,50.93,71.92],
        '阳江':[70.93,65.30,61.49,70.50,64.76,63.20],'三门':[77.39,77.48],'海阳':[71.47,71.35],
        '台山':[59.73,44.96],'昌江':[32,39.81,3.04],'防城港':[53.78,58.91,74.35,71.53],
        '漳州':[57.03,77.23],'太平岭':[44.94,16.67],'三澳':[44.18]}
    events={'漳州2':('2020-09-04','2025-11-22','2026-01-01'),'太平岭1':('2019-12-26','2026-02-13','2026-04-20'),
            '太平岭2':('2020-10-15','2026-07-04','2026-08-03'),'三澳1':('2020-12-31','2026-03-12','2026-04-29'),
            '昌江3':('2021-03-31','2026-08-01','2026-09-17')}
    starts={'徐圩1':'2026-01-16','金七门2':'2026-04','太平岭4':'2026-05-10','招远2':'2026-09-05','白龙2':'2026-09-27'}
    lastyear='陆丰1 石岛湾2 太平岭3 金七门1 三澳3 招远1 宁德6 陆丰2 白龙1'.split()
    raw=[r[:] for r in old[NUC][1:]]
    for site,proj,nums,cap,tech,group in [
          ('石岛湾','国和一号（CAP1400）示范工程','2',1534,'国和一号','国家电投'),
          ('徐圩','徐圩一期','2',1200,'华龙一号','中核集团'),('徐圩','徐圩高温堆','3',600,'高温堆','中核集团'),
          ('三门','三门三期','56',1200,'华龙一号','中核集团'),('海阳','海阳三期','56',1250,'CAP1000','国家电投'),
          ('台山','台山二期','34',1200,'华龙一号','中广核'),('防城港','防城港三期','56',1200,'华龙一号','中广核'),
          ('陆丰','陆丰一期','12',1250,'CAP1000','中广核'),('霞浦','霞浦华能项目','12',1200,'华龙一号','华能')]:
        base,_,_,prov=next((r[:4] for r in raw if site in r[0]),['福建霞浦核电厂','','','福建'])
        for num in nums:
            raw.append([base,proj,num+'号',prov,group,None,None,None,None,'商运' if site=='石岛湾' else '核准','2025' if site=='石岛湾' else None,None,tech,cap])
    result=[]
    for r in raw:
        base,proj,no,prov,group,operator,listed,relation,pct,status,date,plan,tech,mw=r[:14]
        site=base.split('核电')[0].split('核能')[0].split('·')[0].removeprefix(prov)
        n=int(no[0]);key=site+no[0]
        if '国和一号' in proj:
            group='国家电投'
            key='国和'+no[0]
        elif site=='石岛湾':group='华能'
        if '玲龙' in proj:key='小堆1'
        if site=='大亚湾' and mw==984:mw=1026
        if site=='石岛湾' and '高温' in proj:no='0号'
        if site=='秦山' and n==2 and mw==670:mw=708
        if site=='石岛湾' and mw==211:mw=150
        if site=='三门' and n<3:mw=1251
        if site=='太平岭' and n<=2:mw=1202
        if site=='三澳' and n<=2:mw=1208
        if key in events:date=events[key][2];status='商运';plan=None
        stage='商运' if status=='商运' else '在建' if (key in starts or key in lastyear or key in ('田湾8','三澳2') or status=='FCD') else '核准待建'
        if stage!='商运':
            if site in ('海阳','三门') and n in (3,4):mw=1250
            if site=='徐大堡':mw=1250 if n<3 else 1274
            if site=='田湾':mw=1265
            if site in ('漳州','三澳','招远') or (site=='太平岭' and n in (3,4)):mw=1200
        fcd,grid,_=events.get(key,(starts.get(key,'2025' if key in lastyear else None),None,None))
        gen=generation[site].pop(0) if site in generation and stage=='商运' else None
        src='核协Q3' if stage=='商运' else '核报25'
        if key in starts:src={'徐圩1':'核协Q1','金七门2':'金七门','太平岭4':'核协Q2'}.get(key,'核协Q3')
        if site in ('庄河','莱阳') or (site=='金七门' and n>2) or (site=='太平岭' and n>4):src='核准26'
        result.append([base,proj,no,prov,group,stage,mw,fcd,grid,date,plan,tech,operator,listed,relation,pct,gen,STAMP,src])
    assert not any(generation.values())
    return result

def summarize(units):
    bases=defaultdict(list)
    for r in units:bases[r[0]].append(r)
    for b,rows in bases.items():
        yield [b,rows[0][3],*sum(([len(a),round(sum(r[6] for r in a),3)] for a in [[r for r in rows if r[5]==k] for k in STAGES]),[])]

REG=['年度电量平衡','月度电量平衡']
CAP='分省分电源装机'
BASE='电源基地坐标'
GEO='通道示意'
def work():
    old=read_workbook(DATA/'_archive/06_电力规模和分布_P0前.xlsx')[0]
    provinces,refs,raw=json.loads((DATA/'06_sources.json').read_text())
    data={(t,p):r for t,p,*r in raw}
    tables=[]
    def add(name,note,headers,rows,widths=None):
        tables.append([name,note,headers.split() if isinstance(headers,str) else headers,rows,widths])
    from provincial_rates import CEC,GZ
    refs0=[
      ['分省煤耗','中电联统计年鉴表2-41，2019–2023年，火电发电煤耗代理',CEC],
      ['贵州煤耗','贵州省能源局，2016年统调煤电厂发电煤耗302.28克，非供电煤耗',GZ],
      ['年鉴16','2015、2016 年用电量，表 9-14，亿千瓦时','https://www.stats.gov.cn/sj/ndsj/2017/html/CH0914.jpg'],
      ['年鉴17','2017 年分地区电力消费量，表 9-14','https://www.stats.gov.cn/sj/ndsj/2019/html/C0914.jpg'],
      ['年鉴18','2018 年用电量，表 9-14','https://www.stats.gov.cn/sj/ndsj/2020/html/C0914.jpg'],
      ['电统用电','2019–2023 年分地区全社会用电量，表 3-1','https://pdf.dfcfw.com/pdf/H3_AP202512311811775347_1.pdf#page=85'],
      ['电统反推','2018 部分总量由 2019 年装机及表 2-2 同比反推，存在舍入差异','https://pdf.dfcfw.com/pdf/H3_AP202512311811775347_1.pdf#page=30'],
      ['装机差估','无核省份个别无法辨认的太阳能容量按总量减水火风近似，含其他电源差异','https://pdf.dfcfw.com/pdf/H3_AP202512311811775347_1.pdf#page=37'],
      ['输电矩阵17/20','Zhang, Pengfei。31 省范围，受端为行，送端为列。万度转亿度','https://doi.org/10.5281/zenodo.10206180'],
      ['输电矩阵23','Xiong, Ruoxi 等。31 省范围，送端为行，受端为列。TWh 乘 10','https://zenodo.org/records/24670785'],
      ['年鉴25','2024、2025 年用电量，表 9-14','https://www.stats.gov.cn/sj/ndsj/2026/html/C09-14.jpg'],
      ['电统24','装机表 2-1 至 2-9，另列发电量表 2-11，万千瓦除以 100 转 GW','https://pdf.dfcfw.com/pdf/H3_AP202512311811775347_1.pdf#page=29'],
      ['Ember','China Electricity Data，分省发电量统一估算序列，TWh 乘 10。2026-12-23 版','https://ember-energy.org/data/china-electricity-data/'],
      ['分燃料年报','Ember 原始年报作对照。全国约束取 01A 月报合计。','https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_yearly.csv'],
      ['分燃料月报','Ember 省级模型估算。按煤电和气电分别校准，其他化石保留月报。','https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_monthly.csv'],
      ['方法','1、2 月含拆分，分布式光伏含估算，省合计与全国可能不同','https://storage.googleapis.com/emb-prod-bkt-publicdata/public-downloads/ember_china_generation_methodology.pdf'],
      ['地方月报','WattForesight 汇编的地方全社会用电量，优先当月值，其次相邻累计差分','https://wattforesight.com/data/provinces/'],
      ['地方年报','地方统计公报装机。安徽燃煤装机不作火电总量','https://wattforesight.com/data/provinces/'],
      ['版图2024','中国电力版图，按各电源披露的省份录入','https://www.gdshe.org/article/23719.html'],
      ['版图2025','中国电力版图，按各电源披露的省份录入','https://www.gdshe.org/article/26935.html'],
      ['核报25','中国核电发展报告 2026，表 3-1 和附件 2。核准待建单列','https://henb.nea.gov.cn/hdhy/zlxz/202611/P020261102596393583478.pdf#page=49'],
      ['核协Q1','2026 年 1–3 月建设进度','https://www.china-nea.cn/site/content/53382.html'],
      ['核协Q2','2026 年 1–6 月建设进度','https://www.china-nea.cn/site/content/53856.html'],
      ['核协Q3','2026 年 1–9 月机组表，商运日期及容量以表 1、表 3 为准','https://www.china-nea.cn/site/content/54295.html'],
      ['金七门','2 号机组核岛开工','https://static.cninfo.com.cn/finalpage/2026-04-07/1225080860.PDF'],
      ['核准26','庄河、金七门','https://static.cninfo.com.cn/finalpage/2026-08-01/1225452408.PDF'],
      ['核准26','莱阳','https://disc.static.szse.cn/disc/disk03/finalpage/2026-08-01/e749c0f8-3fb8-42f0-aa88-dbec842322ca.PDF'],
      ['核准26','惠州太平岭','https://disc.static.szse.cn/disc/disk03/finalpage/2026-08-01/fd449944-14e9-4ac8-b6b1-a509092764f1.PDF']]
    refs0.extend([p+'反推' if p in ['天津','吉林'] else p+'披露',{'天津':'1484 万千瓦 ÷ 44.59%，约数','吉林':'2770.32 万千瓦 ÷ 53.5%，约数','湖南':'湖南电网口径','四川':'地方披露口径'}.get(p,'2025 省级电源装机，地方披露口径'),url] for p,x,url in refs)
    actual=json.loads((DATA/'06_local.json').read_text())
    for t,p,d,c,url,gen in actual:
        if gen:data[t,p][9]=gen
        if d:data[t,p][:2]=[d,p+t]
        if c:data[t,p][10]=c;data[t,p][16]=p+t
        refs0.append([p+t,'地方电力运行通报，期末装机 GW 及当月用电和发电',url])
    flows=json.loads((DATA/'06_flows.json').read_text())
    pv={};bounds={};extra={}
    for t,p,j,v,key,url in json.loads((DATA/'06_capacity.json').read_text()):
        tag=key.replace('p1/','能源局').replace('末海南','海南占比反推').replace('末江西','江西月报')
        extra[tag]=[tag,{'海南占比反推':'新能源 1271 万千瓦占 50.1%，反推总量','末青海':'2025 年装机超过 84 GW，仅作补估下限','末重庆':'2025 年装机突破 42 GW，仅作补估下限'}.get(tag,t+' 装机，万千瓦转 GW'),url]
        if j==7:bounds[p]=v
        elif j==6:
            pv[t,p]=[v,tag]
            if t=='2025':pv['2025-12',p]=[v,tag]
        else:
            data[t,p][10+j]=v
            data[t,p][16+j]=tag
    refs0.extend(extra.values())
    # December and year-end share the same reference date. Preserve independent
    # monthly bulletins where available, including local scope differences.
    for p in provinces:
        year,dec=data['2025',p],data['2025-12',p]
        for j in range(10,16):
            if dec[j] is None and year[j] is not None:
                dec[j],dec[j+6]=year[j],year[j+6]
    refs0.append(['年末衔接','2025 年 12 月装机优先用地方月报，缺项取同日年度表。河南月报 165.57 GW，年度版图 162.69 GW，保留来源差异。','分省分电源装机'])
    coverage=[];caps=[]
    for mode,name in enumerate(REG):
        rows=[]
        for t in sorted(set(t for t,p in data if ('-' in t)==mode)):
            cnt=[0]*4
            for p in provinces:
                v=data[t,p];d,source,g,*_=v
                if not mode:source={'2015':'年鉴16','2017':'年鉴17','2018':'年鉴18','2016':'年鉴16','2024':'年鉴25','2025':'年鉴25'}.get(t,'电统用电')
                i=len(rows)+4
                has=(str(int(t[:4])-1)+t[4:],p) in data
                previous=i-(372 if mode else 31)
                def yoy(col):
                    return f'=IF(AND(ISNUMBER({col}{i}),{col}{previous}>0),({col}{i}/{col}{previous}-1)*100,"")' if has else None
                rows.append([t,p,d,g,f'=IF(C{i}>0,D{i}-C{i},"")',f'=IF(C{i}>0,D{i}/C{i}*100,"")',yoy('C'),yoy('D'),*flows.get(t,{}).get(p,[None,None]),source,'Ember',*v[3:10],f'=IF(COUNT(I{i}:J{i})=2,I{i}-J{i},"")',f'=IF(AND(ISNUMBER(S{i}),C{i}>0),S{i}-C{i},"")',f'=IF(AND(ISNUMBER(S{i}),C{i}>0),S{i}/C{i}*100,"")'])
                cap=v[10:16];sources=v[16:22]
                j=len(caps)+4
                cap_prev=j-(372 if mode else 31)
                caps.append([t,p,*cap,*sources,f'=IF(AND(ISNUMBER(C{j}),C{cap_prev}>0),(C{j}/C{cap_prev}-1)*100,"")' if has else None,*pv.get((t,p),[None,None])])
                for j,x in enumerate([d,g,cap[0],d and g]):cnt[j]+=int(x!=None)
            coverage.append([t,*cnt,31-cnt[0],31-cnt[2]])
        add(name,'电量亿千瓦时。D 列及 M–R 为 Ember 估算，S 列为独立年鉴或地方通报对照。差额＝发电－用电。I、J 取 2017、2020、2023 省际输电矩阵，不含境外。'+('1、2 月发电含拆分。' if mode else '2015 仅供同比。'),
            '期间 省份 用电量 发电估算 电量差额 自给率% 用电同比% 发电同比% 矩阵受入 矩阵送出 用电来源 发电来源 化石 生物质 水电 核电 风电 太阳能 统计发电量 矩阵净受电 统计差额 统计自给率%',rows)
    add(CAP,'期末 GW。总装机取独立披露，分项缺失留空。天津、吉林 2025 年按当地新能源占比反推。光伏并网单列，与太阳能不可相加。2024 新疆含兵团。海南 2026 年 6 月按占比反推。地方与全国范围不同。','期间 省份 总装机 水电 火电 核电 风电 太阳能 总量来源 水电来源 火电来源 核电来源 风电来源 太阳能来源 总量同比% 光伏并网GW 光伏来源',caps)
    add('数据覆盖','导入时各指标覆盖的省份数，满样本 31 省。估算与统计值的差异详见来源。','期间 用电 发电估算 总装机 可算平衡 缺用电 缺总装机',coverage)
    add('省份字典','省级行政区简称与 Ember 省码。区域仅用于研究分组。','省份 省码 区域',[[p,c,next(a for a,b in [('华北',5),('东北',8),('华东',15),('中南',21),('西南',26),('西北',31)] if i<b)] for i,(p,c) in enumerate(zip(provinces,'BJ TJ HE SX NM LN JL HL SH JS ZJ AH FJ JX SD HA HB HN GD GX HI CQ SC GZ YN XZ SN GS QH NX XJ'.split()))],[22,22,36])
    areas={a[0]:a[2] for a in tables[4][3]}
    u=[r[:4]+[areas[r[3]]]+r[5:12]+r[16:] for r in nuclear(old)]
    add(NUC,'截至 2026-09-30，额定容量 MW。以核岛开工为在建起点。预计商运沿用旧档，待公告复核。Q3 发电为前三季度累计，未核实不填。','基地 项目 机号 省份 区域 状态 容量MW 核岛开工 首次并网 商运日期 原计划待核 堆型 前三季亿度 状态截点 来源',u,[28,34,10,12,25,16,14,17,17,17,18,28,18,19,24])
    add('基地汇总','机组状态按同一截止日归集。商运、已开工、核准待建互斥。','基地 省份 商运台数 商运MW 在建台数 在建MW 待建台数 待建MW',list(summarize(u)),[30])
    geo=json.loads((DATA/'geo_power_bases.json').read_text())
    sites=[[s['name'],s['cat'],s['lat'],s['lng']] for s in geo['sites'] if s['cat']!='nuclear']
    coords={s['name']:[s['lat'],s['lng']] for s in geo['nuclear']['plants']}
    for b,*_ in summarize(u):
        if b not in coords:
            coords[b]=next(pt for name,pt in {'金七门':[29.2,121.9],'廉江':[21.6,109.8],'白龙':[21.5,108.2],'招远':[37.5,120.4],'徐圩':[34.5,119.6],'庄河':[39.7,122.9],'莱阳':[36.6,120.8],'霞浦':[26.9,120]}.items() if name in b)
        sites.append([b,'nuclear',*coords[b]])
    add(BASE,'规划基地与核电厂址示意，城市、流域或厂址附近坐标，不能用于测距或定位。','名称 类别 纬度 经度',sites,[42,20,20,20])
    add(GEO,'路径按顺序连接，仅示意方向，不表示工程容量或实际送电量。','通道 色值 分支 顺序 纬度 经度',[[c['name'],c['color'],j,k,*pt] for c in geo['corridors'] for j,path in enumerate(c['paths']) for k,pt in enumerate(path)],[28])
    from regional_p1 import extend
    one=read('01')
    extend(add,provinces,data,one,read('03')['分省风光消纳'][3:],refs0,bounds)
    add('口径与数据源','跨省净受入＝受入－送出。差额不等于实际外送。空白表示未核实，不作零值。','索引 项目 来源',refs0+[['地图','规划基地、线路走向示意',geo['sources']]], [21,61,85])
    demand={str(r[0]):r[1] for r in one['全社会用电量'][3:]}
    output={str(r[0]):r[1] for r in one['全口径发电量'][3:]}
    check=[]
    for y in range(2016,2026):
        t=str(y);i=y-2012
        start=4+31*(y-2015);end=start+30
        check.append([t,demand[t],f"=SUM('年度电量平衡'!C{start}:C{end})",f'=C{i}-B{i}',output[t],f"=SUM('年度电量平衡'!D{start}:D{end})",f'=F{i}-E{i}',f"=SUM('年度电量平衡'!T{start}:T{end})" if t in flows else None])
    import regional_p2
    regional_p2.extend(add,tables,one,read('01A'))
    add('年度对账','亿千瓦时。全国值取 01，省级值为独立版本，不强制调平。年度修订与发电估算会造成差异。国内省际送受电应抵消。','年度 全国用电 省级用电合计 用电差 全国全口径发电 省级发电估算 发电差 省际净额',check)
    return [tables[3],tables[-1],*tables[:3],*tables[4:-1]]

if __name__=='__main__':
    print(json.dumps(work(),ensure_ascii=False))

def dashboard(w):
    def body(k):return w[k][3:]
    provinces=[r[0] for r in body('省份字典')]
    units=body(NUC)
    sites=body(BASE)
    assert len(provinces)==len(set(provinces))==31
    assert len({tuple(r[:3]) for r in units})==len(units)
    assert {r[0] for r in units}=={s[0] for s in sites if s[1]=='nuclear'}
    assert all(r[5] in STAGES and r[6]>0 and (r[5]=='商运')==bool(r[9]) for r in units)
    lines={}
    for name,color,branch,seq,lat,lng in body(GEO):
        o=lines.setdefault(name,dict(name=name,color=color,paths=[]))
        if seq==0:o['paths'].append([])
        o['paths'][branch].append([lat,lng])
    caps={tuple(r[:2]):r[2:] for r in body(CAP)}
    series={}
    for sheet in REG:
        for r in body(sheet):
            t,p,d,g=r[:4]
            k=tuple(r[:2])
            c=caps.get(k,[None]*12)
            if p not in provinces or k in series:raise ValueError(k)
            diff=round(g-d,4) if d and g is not None else None
            pct=round(g*100/d,4) if diff!=None else None
            actual=r[8]-r[9] if None not in r[8:10] else None
            series[k]=[g,d,diff,pct,c[0],*r[12:18],actual,r[18],*c[1:6],r[10],c[6]]
    def periods():
        data={}
        for t in sorted(set(t for t,p in series)):
            if t=='2015':continue
            group=[]
            for p in provinces:
                row=series[t,p]
                prev=series.get((str(int(t[:4])-1)+t[4:],p),[None]*20)
                changes=[round((row[j]/prev[j]-1)*100,4) if row[j]!=None and prev[j] else None for j in [0,1,4]]
                sd=row[12]-row[1] if row[12] is not None and row[1] else None
                group.append(row+changes+[sd,row[12]*100/row[1] if sd!=None else None,*caps[t,p][13:15]])
            data[t]=group
        return data
    raw=periods()
    for t,p,d,c,*_ in body('分省补估'):
        r=series[t,p]
        if d is not None and r[1] is None:
            r[1]=d
            r[2]=round(r[0]-d,6)
            r[3]=round(r[0]*100/d,6)
            r[18]='模型补估'
        if c is not None and r[4] is None:
            r[4]=c
            r[19]='模型补估'
    from regional_p2 import SHEETS
    return dict(analysis={k:body(v) for k,v in SHEETS.items()},params=body("区域分析参数"),provinces=provinces,units=units,sites=sites,corridors=list(lines.values()),periods=raw,
                stages=STAGES,stamp=units[0][13],filled=periods(),plants=body('电站样本'),
                projects=body('重点电源基地'),routes=body('跨区输电工程'),flows=body('省际电量流向'),
                total=body('全国输电'),peaks=body('负荷纪录'),green=body('分区风光消纳'),reserve=body('区域保供情景'))
