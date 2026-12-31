"""04 snapshot. Run python3 src/pricing.py | node src/pricing_book.mjs NEW.xlsx."""
import json
from paths import DATA
from pricing_detail import TABLES, detail
from transition import read

def build():
    d=json.loads((DATA/'04_sources.json').read_text())
    one,policy=read('01'),read('02')
    hours={str(r[0]):r[7] for r in one['分电源发电设备利用小时'][3:]}
    burn={str(r[0]):r[10] for r in read('01A')['煤气电历史'][3:13]}
    cprices={str(r[0]):r[2]/r[1] for r in policy['碳市场年度'][3:]}
    carbon=policy['碳市场月度'][3:]
    cap=next(r for r in policy['煤电容量电价'][3:] if r[0]=='广东')
    bench=next(r for r in policy['碳配额基准'][3:] if r[0]==2026 and r[1].startswith('Ⅰ'))
    inputs={r[0]:r[5] for r in read('02A')['情景参数'][3:]}
    sheets=[]
    def tab(name,note,cols,rows,widths=None):
        sheets.append([name,note,cols.split(),rows,widths])
    tab('全国电价观察','元/MWh。上网、市场交易和各地中长期价格为三组独立口径。各地均价区间及相对基准的平均变化不等于全国成交均价。',
        '年度 统计对象 均价 区间下限 区间上限 较基准% 来源',d['national'],[15,28,16,16,16,16,13])
    tab('华能燃料成本','按各年报告口径分列。2021 年起采用境内火电厂数据，不能直接与全电源综合结算价格相减。',
        '年份 披露范围 售电燃料元/MWh 数据性质 来源',d['huaneng'],[16,25,24,28,18])
    tab('市场基准','广东市场公开报价，元/MWh。年度交易和月度交易为不同交易品种，年度现货取加权均价。空白为未核实。',
        '年份 煤电基准 年度交易 月度品种年均 日前现货 实时现货 来源',d['market'],[15,16,16,21,17,17,22])
    monthly=[]
    for i,(ym,day,spot,long,price,*refs) in enumerate(d['months'],4):
        k=4 if i<16 else 5
        yearly=lambda c: f'={c}{i}-{c}{i-12}' if i>=16 else None
        monthly.append([ym,day,spot,long,f'=C{i}-D{i}',price,f"='市场基准'!B{k}",f"='市场基准'!C{k}",
                        f'=(F{i}/G{i}-1)*100',yearly('C'),yearly('D'),yearly('F'),*refs])
    tab('市场价格月度','秦港 Q5500 月内采样与年度长协执行价，元/吨。广东中长期月度综合价，元/MWh。同比为点差，非涨幅。报价日见 B 列。',
        '月份 现货采样日 现货 长协 现货减长协 广东月度交易 基准 年度交易 较基准% 现货同比 长协同比 电价同比 现货来源 长协来源 电价来源',monthly)
    rows=[]
    for i,(year,spot,long,rate,price,ref,firm) in enumerate(d['annual'],4):
        rows.append([year,spot,long,f'=B{i}-C{i}' if long else None,rate,burn[year],hours[year],price,
                     f'=(H{i}/H{i-1}-1)*100' if i>4 else None,cprices.get(year),ref,firm,
                     '年鉴' if i<12 else 'S125' if i==12 else 'S126'])
    tab('年度经营基础','港口 Q5500 年均价含不同港口样本。2016、2021 现货及 2017、2019 长协用次年增减反推。华能境内综合结算价不代替煤电价。',
        '年份 市场煤元/吨 长协元/吨 价差 供电煤耗g/kWh 发电煤耗g/kWh 煤电小时 华能结算元/MWh 结算同比% CEA元/吨 煤价来源 结算来源 供电来源',rows)
    tab('供电煤耗累计','全国年初至当月，单位为克标准煤/kWh。同比为官方绝对量，另列不同批次公布值的直接差，1 月无独立观测。',
        '截至月份 累计煤耗 官方同比 上年公布值 直接差 来源',
        [[date,v,chg,f'=B{i-10}' if i>=14 else None,f'=B{i}-D{i}' if i>=14 else None,ref]
         for i,(date,v,chg,ref) in enumerate(d['burn'],4)],[19,17,17,20,18,15])
    tab('华润燃煤实绩','附属燃煤电厂。电价不含税，成本按披露值。价差仅扣售电燃料成本。年度和半年各自比较。',
        '期间 上网元/MWh 燃料元/MWh 标煤元/吨 价差元/MWh 供电煤耗g/kWh 来源',
        [[date,price,cost,coal,f'=B{i}-C{i}',[None,None,290.16,287.73][i-4],ref] for i,(date,price,cost,coal,ref) in enumerate(d['firm'],4)])
    tab('履约参考','沿用 02 全国碳市场成交额除以成交量。按年初累计计算参考采购价，不代表企业实际成本。',
        '月份 成交量吨 成交额元 月均元/吨 累计均价元/吨',
        [[r[0],r[1],r[2],f'=C{i}/B{i}',f'=SUM(C4:C{i})/SUM(B4:B{i})'] for i,r in enumerate(carbon,4)],[19,23,27,20,23])
    # Rows 4–23 are the shared controls used by Excel and the browser.
    params=[
        ['price','上网电价','元/MWh',inputs['tariff'],0,1000,'02A 不含税电能量情景，不含容量'],
        ['spot','港口现货','元/吨',"='市场价格月度'!C27",0,3000,'秦港最新样本，含税假设'],
        ['term','长协执行价','元/吨',"='市场价格月度'!D27",0,3000,'Q5500 年度长协，含税假设'],
        ['share','长协占比','%',80,0,100,'示例采购结构，剩余为现货'],
        ['freight','运杂费','元/吨',80,0,600,'原煤不含税费用假设'],
        ['heat','采购热值','kcal/kg',5500,3000,7500,'两种煤同热值。变更时同步调整报价'],
        ['burn','供电煤耗','g/kWh',"='供电煤耗累计'!B23",200,500,'全国最新累计，标准机组代理值'],
        ['hours','利用小时','h',"='年度经营基础'!G13",1,8760,'01 最近完整年度煤电小时'],
        ['mw','装机','MW',inputs['mw'],1,100000,'02A 示例装机'],
        ['aux','厂用电率','%',inputs['aux'],0,50,'02A 年度假设'],
        ['cap','容量标准','元/kW年',cap[5],0,600,'02 广东 2026 标准，含税'],
        ['power','申报出力','%',inputs['power'],0,100,'02A 申报比例'],
        ['paid','容量兑现率','%',inputs['paid'],0,100,'含考核、可计费月份影响'],
        ['vat','含税换算率','%',inputs['vat'],0,30,'示例参数，适用于港口报价和容量收入'],
        ['co2','发电排放强度','吨/MWh',inputs['intensity'],0,2,'02A 毛发电量口径'],
        ['bench','发电配额基准','吨/MWh',bench[2],0,2,'02 2026 年Ⅰ类常规燃煤'],
        ['factor','调峰修正','倍',inputs['factor'],0,2,'02A 示例，不计供热'],
        ['limit','缺口率上限','%',inputs['limit'],0,100,'02A 单一机组代表履约单位'],
        ['cea','配额采购价','元/吨',f"='履约参考'!E{len(carbon)+3}",0,500,'02 至 '+carbon[-1][0]+' 成交加权均价'],
        ['fixed','固定及其他费用','万元/年',inputs['fixed'],0,1000000,'02A 示例，含折旧、运维、财务等'],
        ['net','辅助服务净贡献','元/MWh',0,-200,200,'辅助服务净收入扣其他变动费用，假设']]
    tab('标准机组参数','黄色为可调整情景，绿色链接底表。报价和煤耗只作年度情景输入。调整装机时请同步核定年度费用。',
        '代码 输入项 单位 情景值 最小 最大 依据',params,[13,21,16,17,14,14,46])
    p="'标准机组参数'!D"
    model=[
      ('净上网电量','MWh','@12*@11*(1-@13/100)'),
      ('综合采购含税价','元/吨','@5+(@6-@5)*@7/100'),
      ('到厂原煤不含税价','元/吨','B5/(1+@17/100)+@8'),
      ('入炉标煤单价','元/吨','B6*7000/@9'),
      ('售电燃料成本','元/MWh','B7*@10/1000'),
      ('燃料价差','元/MWh','@4-B8'),
      ('需补购配额','吨','@12*@11*MIN(MAX(0,@18-@19*@20),@18*@21/100)'),
      ('净履约成本','元/MWh','B10*@22/B4'),
      ('净边际贡献','元/MWh','B9-B11+@24'),
      ('年度容量电费','万元','@12*1000*@14*@15/100*@16/100/(1+@17/100)/10000'),
      ('容量折度电','元/MWh','B13*10000/B4'),
      ('固定及其他费用','元/MWh','@23*10000/B4'),
      ('税前单位利润','元/MWh','B12+B14-B15'),
      ('年度税前利润','万元','B4*B16/10000'),
      ('盈亏平衡电价','元/MWh','@4-B16'),
      ('盈亏平衡标煤价','元/吨','B7+B16*1000/@10'),
      ('盈亏平衡小时','h','IF(B12=0,"无唯一解",(@23-B13)*10000/(@12*(1-@13/100)*B12))'),
      ('税前利润核对差','万元','B17-(B12*B4/10000+B13-@23)')]
    tab('煤电盈利与平衡','标准机组全年静态测算。平衡小时仅在 0–8760 内有意义，负边际贡献时增发减利。负平衡煤价表示零煤价仍亏损。',
        '指标 结果 单位',[[label,'='+formula.replace('@',p),unit] for label,unit,formula in model],[51,38,33])
    # Common price/heat assumptions isolate the annual fuel effect. No fictitious historical settlement.
    hist=[]
    for i in range(4,14):
        a="'年度经营基础'!"
        hist.append([f'={a}A{i}',f'={a}B{i}',f'={a}C{i}' if i>4 else None,f'={a}E{i}',
                   f'=B{i}+(C{i}-B{i})*{p}7/100' if i>4 else f'=B{i}',
                   f'=(E{i}/(1+{p}17/100)+{p}8)*7000/{p}9',
                   f'=F{i}*D{i}/1000',f'={p}4-G{i}'])
    tab('同电价燃料回测','固定上网价、热值、税率、运费与采购比例，只替换历年煤价和煤耗。2016 无可比长协，按全现货。非历史利润。',
        '年份 现货 长协 供电煤耗 采购元/吨 标煤元/吨 燃料元/MWh 价差元/MWh',hist)
    d['refs'].extend([['01','2016–25','煤电小时','01 分电源发电设备利用小时 H 列。发电煤耗取 01A 煤气电历史 K 列，2024–25 含估算。'],
      ['02','2026','容量、配额与碳价','02 广东容量电价、Ⅰ类常规燃煤发电配额基准和碳市场月度。参数的经营假设取 02A 情景参数模拟列。'],
      ['口径','年度','港口样本','2016–17 CCTD 秦港，2018–20 港口行情，2021 北方港反推，2022–23 秦港，2024 环渤海，2025 秦港。指数来源有差异。'],
      ['口径','月度','统计边界','日期为采样日或月末报告期末。港口现货非月均，12 月为月内观察。广东月度交易不代表全国或企业结算价。']])
    tab('数据来源','来源编号与底表对应。单位换算采用 7000 千卡/千克标准煤，电价按元/MWh，煤耗按克标准煤/kWh。',
        '编号 统计期 序列 公开资料及口径',d['refs'],[13,18,26,106])
    detail(tab,one,inputs)
    return sheets

def pricing_dashboard(w,supply,policy,ticker=None):
    def rows(name):
        return [r for r in w[name][3:] if r[0]!=None]
    data={k:rows(name) for k,name in {
        'annual':'年度经营基础','months':'市场价格月度','market':'市场基准','burn':'供电煤耗累计',
        'company':'华润燃煤实绩','drivers':'标准机组参数','test':'同电价燃料回测',
        'carbon':'履约参考','national':'全国电价观察','hn':'华能燃料成本'}.items()}
    data.update({key:rows(name) for key,name in TABLES.items()})
    data['result']=[r[1] for r in rows('煤电盈利与平衡')]
    data['areas']=[[r['area'],r['price']] for r in policy['煤电容量电价']
                   if r['price'] is not None and r['kind']=='煤电容量']
    data['areas']=sorted(data['areas'],key=lambda r:r[0]!='广东')
    hours={str(r[0]):r[7] for r in supply['分电源发电设备利用小时'][3:]}
    for r in data['annual']:
        if r[6]!=hours[r[0]]:
            raise ValueError('04 年度煤电小时与 01 不符，请刷新 04')
    for key,_,_,value,lo,hi,_ in data['drivers']:
        if not isinstance(value,(float,int)) or not lo<=value<=hi:
            raise ValueError(f'04 参数缺失或越界 {key}')
    latest=policy['碳市场累计'][-1]
    if latest['date']!=data['carbon'][-1][0] or abs(latest['price']-data['carbon'][-1][4])>1e-5:
        raise ValueError('04 履约参考已过期，请从 02 重新生成')
    if abs(data['result'][-1])>1e-5:
        raise ValueError('04 利润未对平')
    return data

if __name__=='__main__':
    print(json.dumps(build(),ensure_ascii=False))
