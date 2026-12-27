"""Run before publishing. Cross-check independently saved worksheets and publish the audit trail."""
import json,os,subprocess,tempfile
from pathlib import Path
from transition import read
from paths import DATA,SRC

# Stable IDs are independent from the labels displayed by the page.
SPEC="""USE|全社会用电量|01|全社会用电量|亿千瓦时|官方|全年，增速采用发布同比
USE_M|全社会用电量|01|全社会用电量（月度）|亿千瓦时|官方|单月，1–2 月合并发布时展示均值
USE_Y|全社会用电量累计|01|全社会用电量累计|亿千瓦时|官方|以能源局累计公告为准，单月加总差异不回摊
SECTOR|分产业用电|01|分产业用电量（月度）|亿千瓦时|官方|三次产业及城乡居民，工业属于第二产业
IND|工业用电|01|工业用电量（月度）|亿千瓦时|官方|含高技术制造业，不与第二产业相加
DIGITAL|充换电及互联网|01|互联网与充换电（月度）|亿千瓦时|官方|同期缺值时按发布增速反推
GEN|全口径发电量|01|全口径发电量|亿千瓦时|统计|全国年度，五类之和保留统计差
GEN_M|全口径发电量|01|全口径发电量（月度）|亿千瓦时|估算|Ember 月报，同期同版，累计按月相加
NBS|规上工业发电量|01|规上发电量（月度）|亿千瓦时|官方|规上工业企业，增速用统计局可比口径
MIX|分电源发电量|01|分类型发电量|亿千瓦时|统计|年度火水核风光，煤电不可叠加到火电
MIX_M|分电源发电量|01|分类型全口径发电量（月度）|亿千瓦时|估算|化石与生物质合计作火电
MIX_N|规上分电源发电量|01|分类型规上发电量（月度）|亿千瓦时|官方|上年原值不用于替换发布增速
CAP|全口径装机|01|全口径发电装机（月度）|GW|官方|月末存量，1 GW＝100 万千瓦
CAP_MIX|分电源装机|01|分类型发电装机（月度）|GW|官方|净增为期末差，1–2 月合并
HOURS|设备利用小时|01|全国发电设备平均利用小时（月度）|小时|官方|年内累计，单月差分为估算
HOURS_Q|分电源利用小时|01|分电源发电设备利用小时(季度)|小时|官方|按季度累计，容量因子除以同期日历小时
PEAK|最大负荷|01|最大负荷及增速|亿千瓦|统计|夏冬峰值不可加总
COAL|煤电发电量|01A|燃料月报|亿千瓦时|估算|Ember 月报，全国年度按月合计，供 03 与 06 使用
GAS|气电发电量|01A|燃料月报|亿千瓦时|估算|与煤电同版，保留其他火电
BURN_G|发电煤耗|01A|煤气电历史|克标煤/度|估算|毛发电量口径，2026 沿用上年系数
FUEL|发电用动力煤|01A|煤气电历史|万吨|计算|煤电亿度×发电煤耗÷100×标准煤热值÷目标热值，不含供热
BAL|发用差额|01A|累计电量平衡|亿千瓦时|计算|发电估算减公告用电，不能解释为缺电
FUT|电量预测|01A|三年电量预测|亿千瓦时|预测|基期按最新累计同比外推，按平均装机和小时推演
TRADE|市场交易占比|02|电力交易累计|%|计算|年内交易量除以官方累计用电
CEA|碳价收盘|02|碳市场月度|元/吨|市场|最后交易日收盘，区别于成交均价
CEA_W|配额采购参考价|02|碳市场月度|元/吨|计算|年内成交额合计除以成交量合计，供 02A、04
CERT|绿证交易|02|绿证月度|万个|官方|按证书计数，绿电随附绿证不可重复计入
CAP_PRICE|煤电容量标准|02|煤电容量电价|元/kW年|政策|按价区、适用标准与兑现率折算
MECH|新能源机制电价|02|新能源机制电价|元/kWh|政策|按批次、项目类型和省份匹配
POLICY|政策盈利影响|02A|年度测算|万元|情景|政策示例机组，利用小时为独立假设
CLEAN|非化石发电占比|03|发电结构年度|%|统计|优先披露值，分项合成另列
VRE|风光发电占比|03|发电结构累计|%|计算|风光合计除以同版累计发电
CURT|风光利用率|03|全国风光消纳|%|官方|季度为年初累计，受限比例取补
POWER|终端用能电气化率|03|终端用能电气化率|%|统计|终端电力消费占终端用能的比重
AVOID|风光替代动力煤|03|风光替代与动力煤|万吨|情景|按替代假设估算，不能与实耗变化相加
CARBON|电力生命周期排放|03|电力碳排放|MtCO₂e|估算|Ember 生命周期排放，不等同于配额履约
TRANS|转型动力煤需求|03A|煤炭与排放|万吨|预测|基准与 01A 对账，节煤相对固定风光对照
Q55|秦港动力煤|04|市场价格月度|元/吨|市场|5500 大卡，采样价不代表月均
BURN_S|供电煤耗|04|供电煤耗累计|克标煤/度|官方|净供电量口径，用于上网电量成本
MARGIN|标准机组利润|04|煤电盈利与平衡|万元|情景|含固定及其他费用，税前口径
LCOE|平准化度电成本|04|投资回报与LCOE|元/MWh|测算|项目寿命、折现率与上网电量假设
EBIT|分电源单位利润|04A|分电源测算|元/MWh|预测|息税前口径，不直接对应企业归母净利
NP|四企归母净利润|05|利润表|亿元|财报|四家合并报表归母之和，累计与单季分列
DIV|股息率|05|月度行情与估值|%|计算|税前滚动分红除以不复权收盘
VALUE|估值分位|05|历史分位|%|计算|各公司自身历史，有效月数不足留空
FAIR|合理估值|05A|合理估值|元/股|预测|历史倍数及股息率假设，固定参考价
PROV|地区用电贡献|06|分省用电增量贡献|%|计算|省增量除以全国增量，差额贡献见 00B
FLOW|净受电依赖度|06|电力外部依赖度|%|计算|矩阵净受入除以用电，仅有矩阵年份
PROXY|省级发电用动力煤|06|火电空间与动力煤|万吨|估算|校准煤电量×分省估算发电煤耗÷100×标煤热值÷目标热值，不含供热
REG_RATE|分省煤电发电煤耗|06|分省煤电煤耗|克标煤/千瓦时|估算|全国基准按中电联省级火电相对差及煤电占比调整，按月对齐全国用煤，期间按煤电加权，无煤电留空
REG_REF|分省火电发电煤耗|06|煤耗披露原表|克标煤/千瓦时|年鉴|6000千瓦及以上电厂，非纯煤电，2019年前回推，2023年后沿用相对差，贵州2016取统调煤电参考
REG_OBS|分省披露电量|06|煤气电披露核验|亿千瓦时|混合|省级披露与转引分列。统调、主网及地市数只核下限。年初至所示月份
REG_REV|用煤增量修正|06|火电空间与动力煤|万吨|计算|新模型同比增量减旧模型同比增量，含电量和煤耗修正。单期校准会影响次年基数
REG_VOL_REV|电量校准对增量的影响|06|火电空间与动力煤|万吨|计算|按各年全国煤耗计算校准后同比，再减原模型同比，包含余量重新分配
REG_EFF_REV|分省煤耗对增量的影响|06|火电空间与动力煤|万吨|计算|新模型同比减仅校准电量后的同比。含省级代理参数及全国对账调整
REG_ACT|实际发电用煤|06|电煤实际消费|万吨及万吨标煤|披露|火力发电投入不含供热。只有全省年度标准煤可按01A热值换算。局部电厂耗煤仅供查阅
REG_BTEST|分省用煤回测|06|电煤历史回测|等热值万吨|复算|现版历史估算减实际。实物量缺热值只比较增速。相邻可比年计算同比，不跨缺口
REG_CI|平均相对偏差区间|06|分省误差评估|%|统计|省内同模型，95%双侧t区间，至少五年。仅适用于平均相对偏差
REG_PI|年度用煤参考区间|06|电煤区间检验|等热值万吨|估算|实际与模型对数比的95%单次预测区间，至少5年，训练截止目标年减2。独立正态近似，非实时预测
REG_RAW|分省分燃料发电原值|06|分省分燃料原始|亿千瓦时|估算|Ember 省级年度和月度估算，1–2 月含拆分，零值不证明无在运机组
REG_COAL|分省煤电|06|火电空间与动力煤|亿千瓦时|校准|按省级披露时段锁定电量，其他省按月分配 01A 剩余量，年度汇总
REG_GAS|分省气电|06|火电空间与动力煤|亿千瓦时|校准|广东2019–21按招募说明书转引省量校准，余量按月对齐01A。地市数据只核下限
REG_OTHER|分省其他化石|06|火电空间与动力煤|亿千瓦时|估算|Ember Other fossil 按月汇总，不含生物质及校准差额
REG_DIFF|化石校准差|06|火电空间与动力煤|亿千瓦时|计算|化石合计减校准煤、气和其他化石，不并入用煤
REG_DELTA|分省发电用煤增量|06|火电空间与动力煤|万吨|计算|本期减上年同期，各用相应年度煤耗。缺基期留空
GAP|地区缺口补估|06|分省补估|亿度或GW|补估|与基础值分列，默认关闭
RESERVE|备用率|06|区域保供情景|%|情景|以历史负荷曲线推演峰值，非实际可用出力"""
def collect():
    books={k:read(k) for k in '01 01A 02 02A 03 03A 04 04A 05 05A 06'.split()}
    def rows(k,s):return books[k][s][3:]
    def by(k,s):return {str(r[0]):r for r in rows(k,s) if r[0]!=None}
    dictionary=[x.split('|') for x in SPEC.splitlines()]
    assert len({r[0] for r in dictionary})==len(dictionary)
    for _,_,k,s,*_ in dictionary:assert s in books[k],(k,s)
    checks=[];warnings=[];series=[];conversion=[];growth=[]
    def check(name,t,a,b,unit,tol=.001,ref=False):
        diff=round(b-a,8) if None not in (a,b) else None
        flag='通过' if diff!=None and abs(diff)<=tol else '口径差' if ref and diff!=None else '异常'
        checks.append([name,str(t),unit,a,b,diff,tol,flag])
    # Official year-to-date use is a separate series from the sum of monthly publications.
    cum=rows('01','全社会用电量累计')
    balance=by('01A','累计电量平衡')
    trade=by('02','电力交易累计')
    fuel=by('01A','燃料月报')
    gen=by('03','发电结构月度');power=by('03','装机结构月度')
    regional=by('06','区域分析参数')
    cumulative=by('03','发电结构累计')
    monthly=by('01','全社会用电量（月度）')
    for j,(t,use,prior,total,old,*_) in enumerate(cum,1):
        check('累计发电 01A→03',t,balance['全口径发电量'][j],cumulative[t][1],'亿度')
        for idx,val,key in [(1,total,'本年'),(3,old,'上年')]:
            check(key+'月报合计 01',t,sum(v[idx] for m,v in monthly.items() if m<=t),val,'亿度')
        check('累计用电 01→01A',t,use,balance['全社会用电量'][j],'亿度')
        check('累计用电同期 01→01A',t,prior,balance['同期用电量'][j],'亿度')
        check('累计公告与月度合计',t,use,total,'亿度',ref=True)
        check('上年公告与同期合计',t,prior,old,'亿度',ref=True)
        if t in trade:check('交易分母 01→02',t,use,trade[t][2],'亿度')
        check('累计风光替代用电增量 01→03',t,use-prior,by('03','风光替代与动力煤')[t][4],'亿度')
    for t,r in by('01','全社会用电量（月度）').items():
        check('月度用电 01→06',t,r[1],regional[t][1],'亿度')
        check('分产业合计',t,r[1],sum(by('01','分产业用电量（月度）')[t][1:5]),'亿度',2)
        for year,j in [(t,1),(str(int(t[:4])-1)+t[4:],3)]:
            g=by('01','全口径发电量（月度）')[t][j]
            check('发电 01→01A',year,g,fuel[year][3],'亿度')
            check('发电 01→03',year,g,gen[year][1],'亿度')
            check('煤电 01A→03',year,fuel[year][1],gen[year][8],'亿度')
            check('煤电 01A→06',year,fuel[year][1],regional[year][5],'亿度')
            check('气电 01A→06',year,fuel[year][2],regional[year][6],'亿度')
            if t in by('01','全口径发电装机（月度）'):
                check('装机 01→03',year,by('01','全口径发电装机（月度）')[t][j],power[year][1],'GW')
    history=rows('01A','煤气电历史')[:10]
    annual=by('01A','年度电量平衡')
    for i,(y,coal,gas,gen0,*_) in enumerate(history,1):
        t=str(y);r=by('03','发电结构年度')[t];h=by('01A','煤气电历史')[t]
        for name in ['全社会用电量','全口径发电量']:
            check('年度'+name+' 01→01A',t,by('01',name)[t][1],annual[name][i],'亿度')
        check('年度发电 01→03',t,by('01','全口径发电量')[t][1],r[1],'亿度')
        check('年度煤电 01A→03',t,coal,r[8],'亿度')
        check('年度煤电 01A→06',t,coal,regional[t][5],'亿度')
        check('发电煤耗 01A→04',t,h[10],by('04','年度经营基础')[t][5],'克标煤/度')
        check('等热值煤 01A→06',t,h[13],sum(a[11] for a in rows('06','火电空间与动力煤') if a[0]==t),'万吨')
        conversion.append([t,r[1],gen0,r[2],h[8],coal,coal*r[2]/h[8],coal*r[2]/h[8]-coal])
        v=[x for x in rows('06','分省用电增量贡献') if x[0]==t]
        national=v[0][5];local=sum(x[4] for x in v)
        growth.append([t,national,local,national-local,100*local/national if national else None,100*(national-local)/national if national else None])
        check('用电增长 全国→31省',t,national,local,'亿度',ref=True)
    from regional_fuel import audit
    regional_fuel=audit(books['06'],books['01A'],check)
    from regional_backtest import audit as coal_audit
    coal_validation=coal_audit(books['06'],check)
    cea=rows('02','碳市场月度')
    for r in cea:check('累计碳价 02→04',r[0],r[11],by('04','履约参考')[r[0]][4],'元/吨')
    check('配额参考价 02→02A',cea[-1][0],cea[-1][11],by('02A','情景参数')['carbon'][4],'元/吨')
    for r in rows('05','估值快照'):
        v=by('05A','预测基期')[str(r[0])]
        check(r[1]+' 收盘价 05→05A',r[2],r[3],v[7] if v[2]==r[2] else None,'元')
    series01=by('01A','三年电量预测');series03=by('03A','电量与消纳')
    independent=books["01A"]["情景参数"][2][1]!="基准" or books["03A"]["三年展望"][2][1]!="基准"
    for j,t in enumerate(books['01A']['三年电量预测'][2][2:],1):
        for a,b in [('全社会用电量','用电量'),('煤电','煤电'),('发电需求','总发电需求')]:
            check('预测'+a+' 01A→03A',t,series01[a][j+1],series03[b][j],'亿度',ref=independent)
        amounts=next(x for x in books['01A']['动力煤需求'] if x[0]=='折合动力煤')
        check('预测电煤 01A→03A',t,amounts[j+1],by('03A','煤炭与排放')['动力煤需求 万吨'][j],'万吨',ref=independent)
        hours=series01['估算火电利用小时']
        check('煤电小时 01A→04A',t,by('04','分电源盈利参数')['煤电'][4]*hours[j+1]/hours[1],rows('04A','利用小时与煤耗')[j-1][2],'小时')
    for k,s,i in [('01','全社会用电量（月度）',0),('01','全口径发电量（月度）',0),('01','全口径发电装机（月度）',0),('01A','燃料月报',0),('02','电力交易累计',0),('02','碳市场月度',0),('02','绿证月度',0),('03','发电结构月度',0),('03','全国风光消纳',0),('04','供电煤耗累计',0),('04','市场价格月度',1),('05','利润表',2),('05','估值快照',2),('06','区域分析参数',0),('06','火电空间与动力煤',0),('06','省际电量流向',0)]:
        t=max(str(r[i]) for r in rows(k,s) if r[i] is not None)
        series.append([k,s,t])
    latest=series[0][2]
    for k,s,t in series:
        if len(t)==7 and '-' in t and t<latest:warnings.append([k,s,t,'落后于全国用电月份，保留已核数据'])
    for t,r in by('06','数据覆盖').items():
        if t==latest and min(r[1],r[3])<31:warnings.append(['06','分省基础数据',t,f'用电 {r[1]}/31 省，装机 {r[3]}/31 省。补估单列'])
    warnings.append(['02','碳市场月度',cea[-1][0],'月报按万吨、亿元披露，分项存在舍入差'])
    warnings.append(['06','省际电量流向',series[-1][2],'矩阵按原始发布年份展示，不外推'])
    tested=[r for r in coal_validation['coalScore'] if r[1]=='分省煤耗' and r[3]]
    if tested:
        year=max(r[4] for r in tested)
        series.append(['06','全省发电用煤标准量',year])
        warnings.append(['06','电煤回测范围',year,f'{len(tested)}/31 省具备年度标准量。局部电厂及缺热值实物量不用于吨数误差。'])
    for r in tested:
        reasons=[]
        if r[9] is not None and r[9]*r[10]>0:
            reasons.append('平均偏差区间显示'+('高估' if r[9]>0 else '低估'))
        if r[15] and r[16]<100:
            reasons.append(f'单年区间覆盖 {round(r[15]*r[16]/100)}/{r[15]} 年')
        if reasons:warnings.append(['06',r[0]+'电煤回测',r[4],'，'.join(reasons)+'。小样本，仅供诊断。'])
    for t in [latest]:
        for j,name in [(5,'风电'),(6,'太阳能')]:
            if series01[name+'期末装机'][1]<power[t][j]:warnings.append(['01A',name,t,'年底预测低于已披露装机，请复核'])
    for k,w in books.items():
        for name,body in w.items():
            if any(x in ('#N/A','#REF!','#VALUE!','#DIV/0!','#NAME?','#NUM!') for row in body for x in row):
                checks.append([k+' '+name,latest,'公式错误',None,None,None,0,'异常'])
    return dict(**coal_validation,province_obs=[r[:10] for r in rows('06','煤气电披露核验')],
                province_rates=[r for r in rows('06','分省煤电煤耗') if r[0]==latest[:4]],regional_fuel=regional_fuel,dictionary=dictionary,checks=checks,conversion=conversion,growth=growth,series=series,warnings=warnings,latest=latest)

if __name__=='__main__':
    a=collect()
    print(len(a['checks']),[x for x in a['checks'] if x[-1]=='异常'][:6])

def publish(data):
    a=collect()
    errors=[x for x in a['checks'] if x[-1]=='异常']
    meta=data['meta']
    meta.update(updated=a['latest'],sources='国家能源局 · 国家统计局 · 中电联 · Ember · 上海环境能源交易所 · 企业公告及行情资料')
    from overview import overview
    data['overview']=overview(data)
    from industry import build
    vintages=build(data,DATA)
    a['home']=dict(**data['overview'],balance=data['balance'],pricing={k:data['dims'][3]['pricing'][k] for k in ('drivers','result','months')})
    assert len(data['ticker'])==6 and all(t.get('period') for t in data['ticker'])
    data['quality']=dict(total=len(a['checks']),passed=sum(r[-1]=='通过' for r in a['checks']),
        alerts=a['warnings'],series=a['series'],dictionary=a['dictionary'],growth=a['growth'],conversion=a['conversion'],
        details=[r for r in a['checks'] if r[-1]!='通过'])
    with tempfile.TemporaryDirectory(dir=DATA) as tmp:
        subprocess.run(['node',str(SRC/'governance.mjs'),tmp],input=json.dumps(dict(**a,ticker=data['ticker'],meta=meta)),text=True,check=True)
        if not errors:
            archive=Path(tmp)/'00_forecast_history.json'
            archive.write_text(json.dumps(vintages,ensure_ascii=False,indent=2,allow_nan=False))
            os.replace(archive,DATA/archive.name)
        for path in Path(tmp).glob('*.xlsx'):
            if not errors or path.name.startswith('00B'):os.replace(path,DATA/path.name)
    if errors:raise ValueError(f'发现 {len(errors)} 项跨表异常，已输出 00B，保留原看板。首项 {errors[0]}')
