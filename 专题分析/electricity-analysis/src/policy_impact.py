"""02A 的参数种子、计算规则和看板数据接口。

仅初始化新模型时运行 python3 src/policy_impact.py | node src/policy_book.mjs 新文件.xlsx。
日常构建由 build_html.py 读取已有工作簿，不覆盖用户调整过的假设。
"""
import ast
import json
import math
from paths import DATA
from xlsx_read import read_workbook

MODEL = DATA / "02A_政策影响测算模型.xlsx"
# Annual, all monetary outputs in 万元. Numeric percentages use a 0–100 scale.
def seed():
    policy = read_workbook(next(DATA.glob('02_*.xlsx')))[0]
    profit = read_workbook(next(DATA.glob('04_*.xlsx')))[0]
    area = '河北南网'
    cap = next(r for r in policy['煤电容量电价'][3:] if r[0] == area)
    renew = {r[2]: r for r in policy['新能源机制电价'][3:] if r[:2] == [area, '2025–26']}
    quota = {r[0]: r for r in policy['碳配额基准'][3:] if r[1].startswith('Ⅰ ')}
    co2 = policy['碳市场月度'][-1]
    cert = policy['绿证月度'][-1]
    sample = profit['华润燃煤实绩'][-1]
    rows = []
    def add(key, label, unit, value, note, other=None, lo=0, hi=10000000):
        rows.append([key, group, label, unit, value, value if other is None else other,
                     lo, 100 if unit=='%' else hi, note])
    group = '经营假设'
    add('mw','煤电装机','MW',1000,'常规燃煤，300 MW 等级以上机组')
    add('hours','煤电利用小时','小时',4500,'以发电量计',hi=8784)
    add('aux','厂用电率','%',5,'从发电量扣除')
    add('wind','风电上网量','亿 kWh',10,'示例年度净上网量')
    add('solar','光伏上网量','亿 kWh',6,'示例年度净上网量')
    add('coal','入炉标煤价','元/吨',sample[3],'04 华润燃煤实绩 '+sample[0]+'，成本口径')
    add('burn','供电煤耗','克/kWh',sample[5],'04 华润燃煤实绩 '+sample[0]+'，按净上网量计')
    add('fixed','其他年度成本','万元',63000,'含运维、折旧、财务费用等，不含燃料和履约')
    add('tax','所得税率','%',25,'示例有效税率，亏损不计税收抵减')
    add('shares','总股本','亿股',10,'假设全部归母，期间股本不变',lo=0.0001)
    add('vat','含税电价换算率','%',13,'假设值，仅对容量、风光电能量与差价换算')
    group = '煤电与容量'
    add('tariff','煤电上网价','元/MWh',sample[1],'04 燃煤上网电价 '+sample[0]+'，不含税',lo=-10000)
    add('capacity','容量电价','元/kW·年',cap[1],'02 河北南网，2024–25 与 2026 年标准，含税',cap[5])
    add('power','申报出力占比','%',95,'年度平均申报出力相对装机比例')
    add('paid','考核后兑现率','%',100,'已含投运月份折算，未适用时设为零')
    group = '风光与绿证'
    for k,name,spot,share in [('w','风电',310,60),('s','光伏',270,50)]:
        add(k+'price',name+'成交价','元/MWh',spot,'含税电能量价，不含绿证与差价',lo=-10000)
        add(k+'ref',name+'结算参考价','元/MWh',spot,'同类市场交易均价，含税',lo=-10000)
        add(k+'rate',name+'机制价','元/MWh',round(renew[name][3]*1000,5),'02 河北南网 2025–26 增量竞价，含税')
        add(k+'share',name+'机制电量占比','%',0,'基准未纳入，模拟占比为示例假设',share)
    add('green','绿证净单价','元/个',cert[8],'02 '+cert[0]+' 当年电量绿证成交价作净价代理')
    add('sold','剩余绿证变现率','%',60,'仅对机制外电量，扣除已随绿电交易部分')
    group = '碳履约'
    add('intensity','发电排放强度','吨/MWh',.823,'示例，按毛发电量计，不含供热排放')
    add('bench','发电配额基准','吨/MWh',quota[2025][2],'02 Ⅰ 类燃煤，2025 与 2026 年',quota[2026][2])
    add('factor','调峰修正系数','倍',1,'按方案表 2 填报，默认无修正',lo=.0001)
    add('carbon','配额采购价','元/吨',round(co2[11],4),'02 截至 '+co2[0]+' 成交加权均价作采购价代理')
    add('limit','履约缺口率上限','%',20,'以核查排放为分母，按单一重点排放单位测算')
    return rows, [
        ['容量电价','国家发展改革委 1501 号，申报出力及考核',cap[11]],
        ['地方标准',area+'，建投能源披露',cap[10]],
        ['风光机制','136 号，机制电量不重复获得绿证收益','https://www.ndrc.gov.cn/xxgk/zcfb/tz/202502/t20250209_1396066.html'],
        ['竞价结果',area+'，2025–26 年批次',renew['风电'][7]],
        ['碳配额','生态环境部，发电行业配额分配方案表 1、表 2',quota[2026][6]],
        ['碳市场',co2[0]+' 月报，取累计均价',co2[12]],
        ['绿证',cert[0]+' 月报，取当年电量价格',cert[9]],
        ['燃料与电价','04 工作簿，'+sample[0]+' 代理值，非地方报价','华润燃煤实绩'],
        ['使用范围','年度稳态测算，非上市公司实际业绩','未计供热、配额结转、抵销、盈余出售、少数股东和递延税。'],
        ['更新方法','蓝色输入可独立编辑，价格单位见参数表','保存工作簿后运行 python3 src/build_html.py 同步输入，各情景均按模型公式重算。']
    ]

# Each row is defined once. Only arithmetic and MAX/MIN are compiled.
CALC = [
 ('gross','煤电发电量','万 MWh','mw*hours/10000'),
 ('net','煤电上网量','万 MWh','gross*(1-aux/100)'),
 ('wvol','风电机制电量','万 MWh','wind*10*wshare/100'),
 ('svol','光伏机制电量','万 MWh','solar*10*sshare/100'),
 ('certs','可变现绿证','万个','((wind+solar)*10-wvol-svol)*sold/100'),
 ('emissions','核查排放','万吨','gross*intensity'),
 ('allowed','初始配额','万吨','gross*bench*factor'),
 ('gap','补购配额','万吨','MIN(MAX(emissions-allowed,0),emissions*limit/100)'),
 ('divisor','含税换算系数','倍','1+vat/100'),
 ('energy','煤电售电','万元','net*tariff'),
 ('cap','容量电费','万元','mw*capacity*power/100*paid/100/divisor/10'),
 ('wtrade','风电售电','万元','wind*10*wprice/divisor'),
 ('strade','光伏售电','万元','solar*10*sprice/divisor'),
 ('wdiff','风电差价结算','万元','wvol*(wrate-wref)/divisor'),
 ('sdiff','光伏差价结算','万元','svol*(srate-sref)/divisor'),
 ('gec','绿证收入','万元','certs*green'),
 ('revenue','营业收入','万元','energy+cap+wtrade+strade+wdiff+sdiff+gec'),
 ('fuel','燃料成本','万元','0-net*burn*coal/1000'),
 ('ets','碳履约成本','万元','0-gap*carbon'),
 ('other','其他成本费用','万元','0-fixed'),
 ('ebt','税前利润','万元','revenue+fuel+ets+other'),
 ('incomeTax','所得税费用','万元','0-MAX(ebt,0)*tax/100'),
 ('profit','净利润','万元','ebt+incomeTax'),
 ('eps','每股收益','元/股','profit/shares/10000')
]
BRIDGE = 'energy cap wtrade strade wdiff sdiff gec fuel ets other incomeTax'.split()
SHOCKS = [
    ('capacity',10,'mw*power/100*paid/100/divisor/10'),
    ('tariff',10,'net'),
    ('wrate',10,'wvol/divisor'),
    ('srate',10,'svol/divisor'),
    ('green',1,'certs'),
    ('carbon',10,'0-gap'),
    ('coal',100,'0-net*burn/1000'),
]

def expression(source):
    def walk(node):
        if isinstance(node,ast.Name):
            return node.id
        if isinstance(node,ast.Constant):
            return node.value
        if isinstance(node,ast.Call) and node.func.id in ('MAX','MIN'):
            return [node.func.id,*map(walk,node.args)]
        ops={ast.Add:'+',ast.Sub:'-',ast.Mult:'*',ast.Div:'/'}
        return [ops[type(node.op)],walk(node.left),walk(node.right)]
    return walk(ast.parse(source,mode='eval').body)

def model(inputs):
    return dict(inputs=inputs,calc=[[k,label,unit,expression(src)] for k,label,unit,src in CALC],
                bridge=BRIDGE,shocks=[[k,step,expression(src)] for k,step,src in SHOCKS])

def load_impact():
    tables=read_workbook(MODEL)[0]
    inputs=[r[:9] for r in tables['情景参数'][3:] if r[0]]
    for r in inputs:
        for v in r[4:6]:
            if not isinstance(v,(int,float)) or not math.isfinite(v) or not r[6]<=v<=r[7]:
                raise ValueError(f'02A 参数超出范围或缺失：{r[2]}')
    data = model(inputs)
    for i,shock in enumerate(data['shocks'],start=3):
        step=tables['单因素敏感性'][i][3]
        if not isinstance(step,(int,float)) or not math.isfinite(step):
            raise ValueError(f'02A 单因素敏感性 D{i+1} 缺少价格增量')
        shock[1]=step
    return data

if __name__=='__main__':
    rows,refs=seed()
    print(json.dumps(dict(**model(rows),sources=refs),ensure_ascii=False))
