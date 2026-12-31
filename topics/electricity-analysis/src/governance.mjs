import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {Workbook,SpreadsheetFile}=await import(require.resolve('@oai/artifact-tool',{paths:[process.cwd(),path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
const d=JSON.parse(fs.readFileSync(0,'utf8'));
const dir=process.argv[2];
let w=Workbook.create();
function sheet(name,head,rows,widths,note='',nums=''){
 const s=w.worksheets.add(name),end=String.fromCharCode(64+head.length),first=note?3:1,n=rows.length+first;
 const box=a=>s.getRange(a);
 s.showGridLines=false;
 const all=box('A1:'+end+n);
 all.format.font={name:'PingFang SC',color:'#15374A',size:10};all.format.rowHeight=26;
 widths.forEach((v,j)=>s.getRangeByIndexes(0,j,1,1).format.columnWidth=v);
 if(note)for(const [i,text] of [[1,name],[2,note]]){
   const a=box('A'+i+':'+end+i);a.merge();a.values=[[text]];a.format.fill=i===1?'#12384F':'#EAF4F4';
   a.format.font={size:i===1?15:10,color:i===1?'#FFFFFF':'#215869',bold:i===1};a.format.wrapText=true;a.format.rowHeight=i===1?32:40;
 }
 const h=box('A'+first+':'+end+first);h.values=[head];h.format.fill='#CFE9E6';h.format.font={bold:true,color:'#135E60'};
 const body=box('A'+(first+1)+':'+end+n);body.values=rows;body.format.wrapText=true;
 if(['行业判断','判断规则','机组假设'].includes(name)||name==='指标字典'||name==='数据源'||name==='更新提示')body.format.rowHeight=41;
 for(const c of nums)box(c+(first+1)+':'+c+n).setNumberFormat('#,##0.0000;[Red](#,##0.0000);0.0000');
 rows.forEach((r,j)=>{
   const i=first+1+j;
   const bg={'关注':'#FFF1D7','重点关注':'#FFE0DB','异常':'#FFE0DB','口径差':'#FEF1D8'}[r.at(-1)]||(j%2?'#F1F6F9':'');
   if(bg)box('A'+i+':'+end+i).format.fill=bg;
 });
 s.freezePanes.freezeRows(first);s.freezePanes.freezeColumns(1);
 if(name==="近期政策与影响")body.format.rowHeight=85;
 if(name==="电价指数样本")body.format.rowHeight=55;
 return s;
}
async function save(file){await(await SpreadsheetFile.exportXlsx(w)).save(path.join(dir,file+'.xlsx'));w=Workbook.create()}
sheet('元信息',['键','值'],Object.entries(d.meta),[21,99]);
sheet('顶栏',['指标','数值','单位','变动','方向','数据源','观测日','属性'],d.ticker.map(x=>[x.l,+x.v,x.u,x.d,x.dir,x.source,x.period,x.kind]),[36,14,12,34,12,44,23,12]);
const o=d.home,p=o.pricing;
sheet('行业判断',['主题','判断','依据','数据期间','主表'],o.rules.map(r=>r.slice(0,5)),[19,21,42,28,41],'按各主题最新可比期间计算。发电量使用同版月报估算，盈利采用标准机组假设。详见判断规则。');
sheet('供需摘要',['频率','期间','用电增量','发用差变化','发电增量','水电','核电','风电','太阳能','火电','分项差额变化','风光贡献%','风光覆盖%'],
 o.balance.flatMap((group,i)=>group.filter(r=>r.dUse!=null).map(r=>[['年度','月度','累计'][i],r.label,r.dUse,r.dAdjust,r.dGen,r.dHydro,r.dNuclear,r.dWind,r.dSolar,r.dThermal,r.dGap,r.dGen>0?r.ws/r.dGen*100:null,r.dUse>0?r.ws/r.dUse*100:null])),
 [12,22,...Array(11).fill(18)],'01A · 亿千瓦时，同比增量。风光贡献以发电增量为分母，覆盖以用电增量为分母。分母非正时留空。首年缺少基期，1–2 月合并。','CDEFGHIJKLM');
sheet('能源转型摘要',['期间','煤电亿千瓦时','煤电同比%','煤耗克标煤/度','折合动力煤','电量影响','煤耗影响','需求增量'],o.energy,[24,...Array(7).fill(19)],'01A · 煤量为 '+o.heat+' 大卡等热值煤，万吨。电量影响按上期煤耗计算，煤耗影响按本期电量计算。本年累计沿用上年煤耗，不含供热。','BCDEFGH');
sheet('电价盈利摘要',['指标','结果','单位','取数依据'],['净上网电量','综合采购含税价','到厂原煤不含税价','入炉标煤单价','售电燃料成本','燃料价差','需补购配额','净履约成本','净边际贡献','年度容量电费','容量折度电','固定及其他费用','税前单位利润','年度税前利润','盈亏平衡电价','盈亏平衡标煤价','盈亏平衡小时'].map((x,i)=>[x,p.result[i],['MWh','元/吨','元/吨','元/吨','元/MWh','元/MWh','吨','元/MWh','元/MWh','万元','元/MWh','元/MWh','元/MWh','万元','元/MWh','元/吨','小时'][i],'04 煤电盈利与平衡']),[31,24,20,40],'04 标准机组基准测算，参数见机组假设。模型不含税上网电价独立于广东月度市场交易价。','B');
sheet('机组假设',['参数','单位','取值','口径'],p.drivers.map(r=>[r[1],r[2],r[3],r[6]]),[32,17,19,66],'04 标准机组参数，调整源表并重建后同步更新。');
sheet('区域风险摘要',['指标','年度','省份','数值%'],o.region.flatMap(([k,y,pts])=>pts.map(r=>[k,y,...r])),[31,17,23,24],'06 · 各指标只列 31 省均有值的年度。自给率低于 '+o.cutoff+'% 提示关注，净依赖度按省际矩阵计算。','D');
sheet('企业财务摘要',['企业','财报期','归母同比%','加权ROE%','自由现金流','归母净利润','行情日','股息率%','PE 倍','PB 倍','PE分位%'],o.firms,[20,16,16,16,19,19,19,16,16,16,16],'05 · 归母同比和加权 ROE 取年内累计，现金流和归母净利润为 TTM 亿元。股息率按近 12 个月，PE 分位按近 5 年。','CDEFHIJK');
sheet('判断规则',['维度','判定条件','来源'],o.rules.map(r=>[r[0],r[5],r[4]]),[20,76,42],'规则在 src/overview.py 中执行，本页随每次构建更新。区域关注线从 06 读取。');
sheet('数据源',['字段','口径与来源'],d.dictionary.map(x=>[x[1],x[2]+' / '+x[3]+' · '+x[5]+' · '+x[6]]),[32,95]);
const mon=o.monitor;
const matrix=sheet('行业趋势矩阵',['分组','指标','单位',...mon.months],mon.metrics.map(r=>[...r.slice(0,3),...r[7]]),[12,24,15,...mon.months.map(()=>13)],'最近 12 个自然月。浅青至深青表示本行从低到高。空白为缺报或合并发布，未插值。煤价按采样值，电价按交易交割月。');
matrix.freezePanes.freezeColumns(3);
matrix.getRange('D4:O'+(3+mon.metrics.length)).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
mon.metrics.forEach((r,i)=>{
 const vs=r[7].filter(Number.isFinite),low=Math.min(...vs),span=Math.max(...vs)-low||1;
 r[7].forEach((v,j)=>{if(v!==null)matrix.getRangeByIndexes(i+3,j+3,1,1).format.fill=['#f1f7f8','#dbf1ec','#b6e3de','#88d1c6','#63baad'][Math.floor(4*(v-low)/span)]});
});
const head00=['月份','指标','单位','上月','本月','原值差','监测变化','变化单位','关注线','状态'];
const widths00=[15,22,14,17,17,17,17,15,14,19];
sheet('月度变化对比',head00,mon.diffs,widths00,'上月指相邻自然月。百分比指标取百分点差，其余按相对变化率。缺值、上期分母为零或合并发布不触发提醒。','DEFG');
const triggered=mon.diffs.filter(r=>r[9].includes('关注'));
sheet('异常变化提醒',head00,triggered.length?triggered:[[mon.months.at(-1),'当前窗口无提醒',null,null,null,null,null,null,null,'常规']],widths00,'列出窗口内触发的变化，按月倒序。仅为研究筛选，可能含季节性影响。数据质量异常见 00B。','DEFG');
sheet('变化提醒规则',['类别','指标','单位','关注线','变化单位','重点关注线','取数及边界'],mon.metrics.map(r=>[...r.slice(0,5),2*r[3],r[5]]),[14,24,14,16,16,19,51],'变化绝对值达到关注线即提示，达到两倍为重点关注。研究阈值由 src/overview_monitor.py 统一设置，未进行季节调整。');
sheet('近期政策与影响',['发布月','主题','政策','关联电源','实施节点','预期影响与观察指标','机构及文号','原文'],mon.laws,[15,18,32,22,23,50,34,50],'02 核心政策跟踪库近 12 个月收录文件。影响为跟踪方向，具体范围和生效时间以发布机关文件为准。');
sheet('综合交易电价指数',['频率','期间','基期','已报省数','固定省数','用电量加权','等权'],mon.index,[15,16,16,15,15,22,22],'基期 100。各省交易价先除以本省基期价，再按 2025 年用电量加权。月度粤苏和年度粤苏浙分别计算，缺任一省不发布。','FG');
sheet('电价指数样本',['频率','期间','省份','品种','交易价','基期价','用电量','权重%','分省指数','来源或 04 编号'],mon.details,[13,14,13,18,15,15,16,16,17,58],'价格为元/MWh，用电量取 06 的 2025 年数据，单位亿千瓦时。广东月度综合、江苏集中竞价仅反映相对走势，年度取 04 年度交易。','EFGHI');
const sim=o.industry;
const caseRows=sim.results.flatMap((c,i)=>c.rows.map(r=>[sim.presets[i][0],r]));
const scenarioTable=(name,list,header,rows,note)=>sheet(name,header,rows,[28,15,...list.map(()=>21)],note,'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(2,header.length));
const mapping=sim.presets.map(([name,...axes])=>[name,...axes.map((x,j)=>sim.axes[j][x])]);
sheet('情景映射',['组合','01A 需求','03A 电源结构','04A 盈利','05A 企业'],mapping,[30,23,26,24,23],'组合为压力测试，非必然因果。02A 每年对照政策实施前后，使用同一组电价、小时与燃料成本。');
sheet('联动口径',['来源','输出','联动规则'],[
['01A','电量与装机','用电增速和火电净增来自需求情景，发用比例取当年估算。动力煤按 01A 热值折算。'],
['03A','消纳和碳排放','水核、风光、气电、其他火电及煤耗取转型情景。实际消纳量反推利用小时，回传 01A。'],
['04A','六电源单位盈利','煤电小时随全国火电小时指数变化，供电成本按发电煤耗比调整。陆风、光伏按消纳量反推小时，三者不再叠加小时调整。'],
['02A','样本政策影响','04A 净容量收入还原含税标准。基准与政策方案统一使用当年煤电小时、电能量价、碳价、单位燃料成本。净利差单列，不与 04A 利润相加。'],
['05A','公司盈利与估值','基期为 2026Q3 滚动四季。按公司切换路径，未将全国单位利润套入公司。估值中值来自适用方法的中位数。'],
['历史','预测减实绩','中电联年初预测和项目留档分开。区间用中点，增速差用百分点。未公布留空，年度发电按 01A 同版月报合计。']
],[17,24,95],'模型基期 2026E · 全国月报截至 '+sim.cutoff+' · 版本 '+sim.version+'。本表随看板构建刷新。');
scenarioTable('公共假设',sim.drivers,['组合','年度',...sim.drivers.map(x=>x[1])],caseRows.map(([n,r])=>[n,r.year,...sim.drivers.map(([k])=>r[k])]),'容量收入按每千瓦每年计。参考利用小时经消纳修正后用于实际发电。发电煤耗按毛发电量计。');
scenarioTable('三年行业展望',sim.fields,['组合','年度',...sim.fields.map(x=>x[1]+' · '+x[2])],caseRows.map(([n,r])=>[n,r.year,...sim.fields.map(([k])=>r[k])]),'默认组合及两组压力测试。动力煤按 '+sim.results[0].rows[0].heat+' 大卡折算。行业预测和样本企业结果分别列示。');
sheet('电源盈利联动',['组合','年度','电源','利用小时','电能量价','容量收入','燃料成本','总成本','单位息税前利润'],sim.results.flatMap((c,i)=>c.plants.map(r=>[sim.presets[i][0],r[2],r[1],r[3],r[7],r[8],r[9],r[14],r[16]])),[28,14,14,16,18,18,18,18,23],'04A · 单位为元/MWh。单位息税前利润为电能量价加容量收入减总成本。','DEFGHI');
sheet('政策影响联动',['组合','年度','煤电小时','碳价元/吨','政策前净利','政策后净利','净利变化'],caseRows.map(([n,r])=>[n,r.year,r.plantHours,r.carbon,r.before,r.after,r.policyDelta]),[29,14,18,18,18,18,18],'02A 示例组合，净利润单位万元。保留政策模型自身的固定费用及风光参数。','CDEFG');
sheet('企业情景联动',['组合','年度','企业','归母净利','现金分红','每股分红','估值中值'],caseRows.flatMap(([n,r])=>r.firms.map(x=>[n,r.year,...x])),[28,15,19,18,18,18,18],'05A · 归母净利及分红为亿元，每股分红与估值为元/股。公司假设独立于全国发电量。','DEFG');
sheet('预测偏差跟踪',['来源','预测版本','组合','年度','指标','单位','下界','上界','预测中值','年度实绩','有向偏差','绝对误差%','状态','原文或实绩口径'],sim.history,[15,25,27,12,23,15,17,17,17,17,17,17,15,56],'偏差＝预测中值减实绩。绝对百分比误差以实绩绝对值为分母。实绩为零、未公布或指标为百分比时不计算。历史版本仅追加。','GHIJKL');
await save('00_总览');
sheet('指标字典',['唯一编码','指标','主表','工作表','单位','数据属性','口径及使用边界'],d.dictionary,[18,27,11,34,17,15,58],'主表为工作簿编号。年度与月度、累计公告与月报合计分别维护。发电量与上网量、发电煤耗与供电煤耗不得混算。');
sheet('数据链路',['主数据','使用方','处理方式'],[
 ['01','01A、02、03、06','累计用电按公告，单月按同月，年末装机取期末。'],
 ['01A','03、03A、04、06','煤气电采用同版月报。发电煤耗用于燃料需求。'],
 ['02','02A、04','月末收盘用于行情，累计成交均价用于履约。'],
 ['01A、03A','04A','按基准情景刷新小时与煤耗系数。04A 为息税前口径。'],
 ['05','05A','财报与行情独立更新。历史日期选择不改变估值模型基期。'],
 ['06','区域分析','分省合计与全国差额单列。省级披露分层核验，煤电、气电及分省发电用煤按月对齐 01A。']],[22,28,76],'工作簿编号与正式数据文件名对应。01A–05A 为各自测算表。');
await save('00A_指标字典与数据口径');
sheet('更新提示',['板块','数据','截至','说明'],d.warnings,[15,26,18,70],'全国月度基准 '+d.latest+'。各序列按实际覆盖显示，未发布或未核实的期间不填零。');
sheet('数据期间',['板块','工作表','最新期间'],d.series,[22,48,30],'市场价按采样日，报表按报告期，累计口径按截止月。');
sheet('跨表对账',['核对项','期间','单位','主值','对照值','对照减主值','容差','结论'],d.checks,[42,18,16,20,20,19,13,14],'构建时从工作簿重读并逐项计算。口径差保留原数值，异常阻止发布。更改来源后重建看板以刷新本表。','DEFG');
sheet('年度煤电转换',['年度','统计发电','月报发电','统计火电','月报火电','煤电主序列','全口径折算','折算减主值'],d.conversion,[13,19,19,19,19,19,19,19],'亿千瓦时。主序列为 Ember 煤电月报合计。对照值＝主序列×统计火电÷月报火电，仅解释统计范围差异。','BCDEFGH');
sheet('分省增长对账',['年度','全国增量','省级合计','全国减省级','省级贡献%','差额贡献%'],d.growth,[15,20,20,20,20,20],'电量单位亿千瓦时。差额单列，不将各省强制调整到全国合计。','BCDEF');
sheet('分省燃料对账',['期间','原煤电','原气电','原其他化石','校准煤电','校准气电','其他化石','发电用煤万吨','化石校准差','分省电量最大差','折煤最大差','原值舍入最大差','增量最大差'],d.regional_fuel,[16,...Array(12).fill(21)],'电量亿千瓦时，煤量万吨。校准差保留原始化石总量口径。按 01A 各燃料全国目标复算省级月度及年度加总。增量检查各指标原单位，首年未比较。','BCDEFGHIJKLM');
sheet('地方披露复核',['累计至','省份','类型','范围','用途','披露','原模型','新模型','原减披露','新减披露'],d.province_obs,[15,13,12,23,18,16,16,16,16,16],'亿千瓦时。来源链接在06。下限差为省级值超出子集的部分。校准项与披露值一致仅表示约束生效。','FGHIJ');
sheet('分省煤耗监测',['年度','省份','全国基准','参考年','省火电','全国火电','煤电权重','估算方法','初值','加权煤耗','煤电亿度','月数'],d.province_rates,[13,14,15,13,15,15,15,21,14,15,16,11],'最新年累计，克标煤/千瓦时。省级火电参考值仅用于估算。权重为参考年煤电占化石比重，0–1。无煤电省份加权煤耗为空。','CEFGIJK');
sheet('电煤回测覆盖',['省份','模型','用途','样本数','最新实际','MAE万吨','RMSE万吨','MAPE%','平均偏差%','95%下限','95%上限','WAPE%','增速样本','增速MAE','同向率%','检验年数','覆盖率%'],d.coalScore,[12,17,15,...Array(14).fill(16)],'省内按年度复算，偏差为模型减实际。置信区间仅针对平均相对偏差。增速MAE单位为百分点。缺披露和局部口径不计入水平误差。','FGHIJKNOQ');
sheet('电煤区间复核',['目标年','地区','模型','样本数','最晚训练年','模型值','下限','上限','实际值','覆盖标记'],d.coalBand,[15,14,18,14,17,17,17,17,17,16],'同省逐年检验，单位等热值万吨。只用截至目标年减两年的样本。1表示覆盖，0表示未覆盖，空白表示尚无实际值。','FGHI');
await save('00B_数据更新与质量监测');
