"""07 两种煤的长期变化。模型及其输入约束见 transition.js。"""
import json
from html import escape
from research import block, lead, outlook, table, trend
from sectors import topic


def render(d,data):
    cfg=escape(json.dumps(dict(base=d['baseline'],cases=d['scenarios']),ensure_ascii=False))
    def links(*indices):
        items=list(d['links'].items())
        return '<div class="citations">'+''.join(f'<a href="{escape(items[i][1])}" target="_blank" rel="noopener">{items[i][0]} ↗</a>' for i in indices)+'</div>'
    def out(key):
        return f'<span data-result="{key}">待补</span>'
    def inputs(rows):
        return '<div class="futureFields">'+''.join(
            f'<label>{label}<input type="number" form="scenario7" name="{key}" min="{lo}" max="{hi}" step="any" required value="{d["scenarios"]["基准"][key]}"></label>'
            for key,label,lo,hi in rows)+'</div>'
    def live(headers,rows):
        return '<div class="scrolltable"><table><thead><tr>'+''.join(f'<th>{s}</th>' for s in headers.split('|'))+'</tr></thead><tbody>'+''.join(
            f'<tr><td>{name}</td>'+''.join(f'<td>{out(k)}</td>' for k in keys)+'</tr>' for name,*keys in rows)+'</tbody></table></div>'
    def route(k,name,summary,link):
        return f'''<article><header><h3>{name}</h3><small>2030 较 2025 · 万吨</small></header>
        <strong>{out(k+'gap')}</strong> {out(k+'sign')}
        <div class="conversion"><div><small>可供量变化</small><b>{out(k+'supply')}</b></div><div><small>消费变化</small><b>{out(k+'use')}</b></div><div><small>绝对差额</small><b>待补</b></div></div>
        <p>{summary}</p><a href="#s{link}">调整需求假设 →</a></article>'''
    header=lead(7,['情景总览','达峰路径','煤电替代','钢铁用煤','非电需求','供给调整','企业影响'],
        '2030 年，供给收缩能否跟上需求变化？','比较 2030 年与 2025 年的年度供需差额。可供量增量减去消费增量，正值表示转松，负值表示转紧。基年绝对差额待补，不能据此判断短缺或过剩。',[])
    controls=''.join(f'<button type="button" data-case="{i}" aria-pressed="{str(not i).lower()}">{name}</button>' for i,name in enumerate(d['scenarios']))
    html=header+f'''<form id="scenario7" data-model="{cfg}">
    <div class="controls">{controls}<button type="reset">恢复当前预设</button><span id="case7" role="status"></span></div>
    <div class="pair coalroutes">{route("t","动力煤 · 差额变化","发电用煤叠加建材、化工及其他用途，供热计入其他用途。",72)}{route("c","炼焦煤 · 差额变化","生铁变化通过焦比传导至配煤量。喷吹煤单列，化工增长不计入。",73)}</div></form>'''
    html+=topic('70a','三种情景 · 需求下降时，供需仍可能转紧',[
        block('动力煤','年度差额变化 · 万吨 · 左紧右松','<div class="scenarioBars" id="tBars"></div><p><span id="tFinding"></span></p>'),
        block('炼焦煤','年度差额变化 · 万吨 · 左紧右松','<div class="scenarioBars" id="cBars"></div><p><span id="cFinding"></span> 两图刻度独立。</p>')])
    html+=topic(71,'消费达峰 · 分开看能源占比与实物需求',[
        block('煤炭占一次能源消费比重','实线为历史，虚线为机构情景。两条预测线在 2030 年接近。',outlook(d['consume'])),
        block('机构展望与基年观测','各来源独立列示，年份和预测范围不拼接',table('来源|期间|观察值或情景',[
            ('国家统计局','2025','占比 51.4%'),('行业折算','2025','约 47.9 亿吨实物'),('中煤协研判','2028 前后','48–50 亿吨'),('中石化经研院','十五五','47.7–48.5 亿吨'),('国家能源集团','2030','占比 46.8%')])+
            '<p>能源总量增长时，煤炭占比下降仍可能伴随实物量增加。消费峰值与碳排放峰值也可能错开。</p>'),
        block('逐年推演 · 相对 2025 年变化','万吨 · 各年相对同一基年，非逐年累加。基年为零代表变化量为零。2026–2030 均为假设推演。',
            '<div id="futureYears"></div><p id="window7"></p>',True)],
        '机构展望与下方试算独立。发电量、生铁量按年复合增长，单耗、非电需求和供给调整按年份线性过渡。未覆盖项保持基年水平，不能据此给出全国达峰年份。',more=links(0,1))
    html+=topic(72,'动力煤 · 非化石发电能否覆盖新增需求',[
        block('电量平衡','万亿千瓦时 · 2025 年全口径非化石电量 4.47，占比 42.9%，煤电占比 51.1%。',
            live('发电量|2025 基年|2030 情景',[(k,'base'+v,v) for k,v in [('国内总需求','generation'),('非化石','clean'),('气电等其他','otherPower'),('剩余煤电','coal')]])+
            f'<p>发电耗煤变化 <b>{out("power")}</b> 万吨实物。煤电量持平所需的非化石年增速约 {out("threshold")}。</p>'),
        block('发电与煤耗假设','增速为年均值。煤耗为克标煤/千瓦时，入炉低位热值为千卡/千克。',inputs([
            ('growth','国内发电需求 %',-20,25),('clean','非化石发电 %',-20,35),('otherPower','其他非煤发电 %',-20,35),
            ('burn','基年发电煤耗',150,600),('endBurn','2030 发电煤耗',150,600),('heat','两期入炉热值',1500,8000)])+
            '<p>国内需求已含损耗、净进口与储能净充电调整。非煤发电超过需求时，煤电量按零处理，另列需调节电量。<a href="#s32">核对 03 发电口径 →</a></p>')],
        ('2026 校验项|观测|用途',[('上半年煤电发电占比','49.7%','发电结构'),('9 月末煤电装机占比','31.3%','容量结构'),('前三季煤电利用小时','3,109 小时','机组运行'),('6 月末新型储能','1.53 亿千瓦','调节能力')]),
        '总发电量按非化石电量除以占比反推。煤电发电量（万亿千瓦时）× 发电煤耗 × 100 × 7,000 ÷ 热值 = 实物煤万吨。基年煤耗与热值均为假设，未套用供电煤耗。',more=links(2))
    html+=topic(73,'炼焦煤 · 从铁水需求推到焦化入炉量',[
        block('钢铁工艺变化','万吨 · 以全国生铁代理铁水，2025 年炼焦煤消耗量采用行业统计。',
            live('项目|2025 基年|2030 情景',[('生铁','baseIron','iron'),('高炉耗干焦估算','baseDry','dry'),('炼焦煤消耗估算','baseUse','cTotal'),('喷吹煤另列','basePci','pci')])+
            f'<p>高炉耗焦变化折算为炼焦煤需求变化 <b>{out("cuse")}</b> 万吨。<a href="#s33">核对 03 铁水与焦化 →</a></p>'),
        block('废钢与电炉替代假设','电炉占比、转炉废钢比等变化通过生铁增速体现，避免重复扣减。',inputs([
            ('iron','生铁年增速 %',-15,15),('coke','基年干焦比 kg/t',100,700),('endCoke','2030 干焦比 kg/t',100,700),('ratio','吨干焦配煤量 t/t',1,2),('pci','两期喷煤比 kg/t',0,400)])+
            '<p>铁水 × 干焦比 ÷ 1,000 得高炉耗焦。耗焦变化乘配煤单耗后加回基年行业消耗。其他焦炭用途、净出口及库存假设不变。</p>')],
        '配煤单耗为干基换算假设。行业实物耗煤与水分、配煤结构仍需校准。喷吹煤未分配给任何一条主线。',more=links(3,4))
    html+=topic(74,'动力煤非电需求 · 化工增量能抵消多少',[
        block('消费增减分解','2030 较 2025 · 万吨实物 · 只纳入可归属动力煤的变化','<div class="scenarioBars" id="demandBars"></div>'+
            f'<p>电力及非电行业合计变化 <b>{out("tuse")}</b> 万吨。冶金用动力煤计入其他，不含焦化和喷吹。</p>'),
        block('非电行业增量假设','填写 2030 年相对基年增减量，单位为万吨/年。',inputs([('chemical','化工动力煤',-30000,50000),('building','建材动力煤',-30000,50000),('other','供热及其他',-30000,50000)])+
            '<p>按实际投产产能 × 负荷 × 单耗评估新增装置，再扣除停产减量。分装置数据待补，化工原料煤归属未核实时不并入。<a href="#s34">查看 03 非电需求 →</a></p>')],
        ('化工产品耗煤|亿吨（窄口径）',list(zip(data[3]['chemicals_coal']['series']['labels'],data[3]['chemicals_coal']['series']['vals']))),
        ('工艺|参考平衡油价（美元/桶）',[(r['name'],r['share']) for r in d['econ']['bars']]),
        '油价区间来自项目历史情景，煤价、运费及负荷假设待复核。化工产品耗煤只作趋势参照，不能再与行业耗煤加总。')
    def supply(k,name):
        return block(name+' · 可供量假设','万吨/年 · 填 2030 相对 2025 的变动，退出量填正数。',inputs([
            (k+'New','新增及复产能力',0,90000),(k+'Run','新增利用率 %',0,100),(k+'Exit','退出减量',0,90000),
            (k+'Reserve','储备实际增产',0,10000),(k+'Trade','净进口变化',-50000,50000)])+
            f'<p>国内有效供应变化 {out(k+"dom")} 万吨，加净进口变化后为 <b>{out(k+"supply")}</b> 万吨。</p>')
    html+=topic(75,'供给调整 · 退出量与进口能否匹配需求变化',[
        supply('t','动力煤'),supply('c','炼焦煤'),
        block('消化差额还需要多少调整','万吨/年 · 假设其他条件不变，恢复基年差额所需的额外净进口或产量变化。正值需增加，负值需减少。',
            live('项目|动力煤|炼焦煤',[('差额变化','tgap','cgap'),('额外调整','tfix','cfix')])+
            '<p>2030 年规划储备能力至少 1 亿吨/年，只有启用后的净增产计入。退出减量涵盖永久关闭和在产矿净减产。进口按同品质折算，炼焦精煤折算系数待补。<a href="#s23">查看产能状态 →</a>　<a href="#s01">回看 00 月度供需 →</a></p>',True)],
        '2025 年行业披露国内炼焦煤供应 47,941 万吨（不含兰炭用），不能用消耗量减国内供应直接充当净进口。动力煤全年同口径供应及消费、炼焦精煤贸易、损耗和全范围库存待补。',more=links(5))
    def companies(i,title):
        group=[x for x in data[6]['peers'] if x['group']==i]
        return block(title,'2026 上半年 · 购建付现和简化结余分别占经营现金流及营收的比重',
            table('企业|购建 / 经营净流入|结余 / 营收',[(x['name'],f'{x["capex"]/x["cash"]:.1%}',f'{(x["cash"]-x["capex"])/x["revenue"]:.1%}') for x in group])+
            f'<p><a href="#s67" data-peer-target="{i}">进入 06 {title}压力测试 →</a></p>')
    html+=topic(76,'企业影响 · 检查再投资与现金压力',[companies(0,'动力煤组'),companies(1,'炼焦煤组')], '供需差额只描述松紧变化。须另设实际外销量、合同传导率、成本和资本开支，再评估企业现金流。公司财务资料见 06。')
    html+='<div id="live7" hidden><span aria-live="polite"></span><a href="#s70">返回情景 ↑</a></div>'
    return html
