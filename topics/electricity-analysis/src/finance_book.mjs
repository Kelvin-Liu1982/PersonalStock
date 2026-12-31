import fs from 'node:fs';
import {Workbook,SpreadsheetFile,FileBlob} from '@oai/artifact-tool';
const {tables,links,ticker,market}=JSON.parse(fs.readFileSync(0,'utf8'));
const out=process.argv[2]||'data',w=Workbook.create(),abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function sheet(name,note,heads,rows,widths=[]){
  const s=w.worksheets.add(name),r=a=>s.getRange(a),end=abc[heads.length-1],n=rows.length+3;
  s.showGridLines=false;s.freezePanes.freezeRows(3);s.freezePanes.freezeColumns(Math.min(3,heads.length-1));
  const all=r('A1:'+end+n);
  all.format.font={name:'PingFang SC',size:10,color:'#18324A'};
  all.format.rowHeight=22;all.format.verticalAlignment='center';
  heads.forEach((v,i)=>r(abc[i]+'3').format.columnWidth=widths[i]??Math.max(15,v.length*2+4));
  for(const [i,t] of [[1,'05    /    '+name],[2,note]]){
    const box=r('A'+i+':'+end+i);box.merge();box.values=[[t]];
    box.format.fill=i===1?'#15394D':'#EAF6F6';box.format.font={bold:i===1,size:i===1?15:10,color:i===1?'#FFFFFF':'#156266'};
    box.format.wrapText=true;box.format.rowHeight=i===1?34:42;
  }
  const h=r('A3:'+end+'3');h.values=[heads];h.format.fill='#CDE9E5';h.format.font={bold:true,color:'#114E55'};
  const body=r('A4:'+end+n);body.values=rows;
  if(heads.length>4)r('E4:'+end+n).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
  let alt=false;
  rows.forEach((row,i)=>{
    if(i&&row[0]!==rows[i-1][0])alt=!alt;
    if(alt&&(!i||row[0]!==rows[i-1][0])){
      let j=i;while(j+1<rows.length&&rows[j+1][0]===row[0])j++;
      r('A'+(i+4)+':'+end+(j+4)).format.fill='#F3F8FA';
    }
  });
  return r;
}
const top=sheet('四企对比','2026 年前三季度合并口径，金额为亿元。四家样本分列。同比按历史底表重算，变动率和负债率单位为 %。详见口径说明。',
 ['代码','公司','报告期','营收','归母净利','净利同比','经营现金流','资本开支','自由现金流','资产负债率','加权ROE'],
 links.slice(0,4).map(([c,n])=>[c,n,'2026Q3',...Array(8).fill(null)]));
const rule='利润、现金流为年初累计，Q4 为全年，资产负债为期末。金额亿元，基本 EPS 元/股。2015 年供基数。';
for(const [name,[head,rows]] of Object.entries(tables)){
  const note=name.endsWith('同比')?'单位 %。本期减上年同期，除以上期绝对值。上期为零或缺失时留空。按历史快照复算，可能与公告追溯口径不同。':
    name==='补充指标'?'加权 ROE 取东方财富 ROEJQ，单位 %。折旧摊销来自现金流附注，单位亿元。':
    name.startsWith('单季')?'单季流量为本年累计减前期累计，Q1 取原值，现金余额为对应季初、季末。单位亿元。':
    head[3]==='频率'?'年度自 2016 年起，累计、单季和滚动四季自 2021Q1 起。金额亿元，率、同比及占比为 %，周转与倍数为倍，EPS 元/股。详见口径说明。':rule;
  const r=sheet(name,note,head,rows);
  if(name==='利润表'||name==='盈利能力'){
    const c=abc[head.indexOf('基本EPS')];r(c+'4:'+c+(rows.length+3)).setNumberFormat('0.0000');
  }
}
top('D4:K7').formulas=links.slice(0,4).map(([code],i)=>{
  const k=tables['利润表'][1].findIndex(v=>v[0]===code&&v[2]==='2026Q3')+4,j=i+4;
  return ["='利润表'!E"+k,"='利润表'!W"+k,"=(E"+j+"-'利润表'!W"+(k-4)+")/ABS('利润表'!W"+(k-4)+")*100",
    "='现金流量表'!K"+k,"='现金流量表'!M"+k,'=G'+j+'-H'+j,"='资产负债表'!W"+k+"/'资产负债表'!N"+k+"*100","='补充指标'!E"+k];
});
top('D4:K7').setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
top('I4:I7').format.fill='#DFF3EB';
const valuation=sheet('估值快照','最新交易日。股息率为税前，估值以倍计。分位为近五年有效月样本中不高于当期的比例。完整历史及估算说明见后续工作表。',
  ['代码','公司','交易日','股价元','市值亿元','股息率%','PE','PB','EV/EBITDA','股息分位%','PE分位%','PB分位%','EV倍数分位%'],
  links.slice(0,4).map(([c,n])=>[c,n,...Array(11).fill(null)]));
for(const [name,note,head,rows] of market){
  const r=sheet(name,note,head,rows,name==='市场数据来源'?[16,24,116]:[]);
  const end=rows.length+3;
  if(name==='市场数据来源'){
    r('C4:C'+end).format.wrapText=true;r('C4:C'+end).format.rowHeight=65;
  }
  if(name==='历史分红')r('G4:G'+end).setNumberFormat('0.00000');
  if(name==='年度股东回报')r('D4:D'+end).setNumberFormat('0.00000');
  if(name==='月度行情与估值')r('H4:H'+end).setNumberFormat('0.00000');
  if(name==='历史分位')r('D4:O'+end).setNumberFormat('0.00');
  if(name==='分位样本')r('D4:O'+end).setNumberFormat('0');
}
valuation('C4:M7').formulas=links.slice(0,4).map(([c])=>{
  const row=market.find(x=>x[0]==='月度行情与估值')[3].findLastIndex(r=>r[0]===c)+4;
  return [...'DEGIJKMHIJK'].map((col,j)=>{
    const ref=(j<7?"'月度行情与估值'!":"'历史分位'!")+col+row;
    return '=IF(ISNUMBER('+ref+'),'+ref+',"—")';
  }).map((x,j)=>j?x:"='月度行情与估值'!D"+row);
});
valuation('D4:M7').setNumberFormat('0.00');
valuation('F4:F7').format.fill='#DFF3EB';
const notes=[
 ['范围','仅四家 A 股合并报表。金额为人民币亿元，EPS 为元/股。利润表、现金流量表和资产负债表保留主要科目。公告日取接口记录，历史金额含后续修订。'],
 ['财报期间','Q4 累计等于全年。单季流量用相邻累计差，TTM 用上年全年加本期累计减上年同期。资产负债表始终为期末。存量均值用期初、期末简单平均。'],
 ['同比','变化额除以上年同期绝对值。华能蒙电 2025Q3 归母净利采用重述后的 26.1771 亿元。历史快照口径会与首发公告有差异，重组前后比较需谨慎。'],
 ['盈利','EBIT 取利润总额加费用化利息，EBITDA 另加固定资产及使用权资产折旧、无形资产和长期待摊费用摊销。未列利息或固定折旧时相关指标留空。'],
 ['杜邦分解','合并 ROE = 合并净利润 ÷ 平均总权益 = 净利率 × 资产周转 × 权益乘数。含少数股东，区别于加权 ROE。累计与单季不年化。'],
 ['资本回报','ROA = 净利润 ÷ 平均总资产。估算 ROIC = EBIT × 75% ÷ 平均投入资本。统一假设税率 25%，投入资本为总权益加估算净债务。'],
 ['现金','简化自由现金流 = 经营现金流减购建固定资产、无形资产及其他长期资产支付的现金。现金含量和开支覆盖分别用经营现金流除以合并净利润、资本开支。'],
 ['债务','有息债务估算为短借、长借、应付债券、租赁负债和一年内到期非流动负债之和，未单列项按零计。扣货币资金得净债务，未剔除受限现金。'],
 ['偿债','利息保障 = EBIT ÷ 利息费用。短债含短借和一年内到期非流动负债。净债务倍数仅在有全年 EBITDA 时计算。除同比外分母非正留空。'],
 ['历史校核','国电电力 2016Q3 的接口汇率影响项为 16,566.27 元，与三项现金流及现金净增额不符。按 2017Q3 报告同期列留空，见财报来源末行。'],
 ['分红','按除息日统计过去 12 个月已实施税前分红。归属年度另列，回购不计现金分红。总额按每股派息乘参与股数估算，部分历史期用披露总股本代理。'],
 ['估值','2018 年起 PE、PB 采用东方财富历史值。2016–17 年以市值除归母 TTM 和扣除其他权益工具的归母权益估算。财报含追溯修订，非原始时点回测。'],
 ['企业价值','EV = 总市值 + 估算净债务 + 少数股东权益 + 其他权益工具。分母为最近已披露年报或半年报的滚动 EBITDA，缺利息时采用财务费用代理，详见估值财务基数。'],
 ['缺项','国电电力 2017 年 7、8 月停牌，2021 年度不分红。负 PE 不参与排名。估值分位与股息率分位含义不同，高分位只说明相对自身历史水平更高。'],
 ['更新','四企对比链接底表，其余为批量生成快照。使用 finance_fetch.py 下载到新缓存，finance.py 生成数据并交给 finance_book.mjs 写表，再运行 build_html.py。']
];
const guide=sheet('口径说明','财务比较使用相同期间与单位，未披露或不适用的值留空。',['项目','计算与边界'],notes,[23,111]);
guide('B4:B18').format.wrapText=true;guide('B4:B18').format.rowHeight=46;
const src=sheet('财报来源','首四行为巨潮资讯 2026 年三季报，其后为东方财富分公司、分报表历史数据接口。',['代码','公司','分类或报表','公开来源'],links,[15,18,24,102]);
src('D4:D24').format.wrapText=true;src('D4:D24').format.rowHeight=64;
const meta=w.worksheets.add('_维度信息');
meta.getRange('A1:B4').values=[['字段','值'],['序号',5],['维度名称','财务特征与估值框架'],['分析重点','比较四家发电企业的盈利、现金流、偿债能力、股东分红与历史估值。']];
meta.getRange('B1').format.columnWidth=85;
w.recalculate();
await (await SpreadsheetFile.exportXlsx(w)).save(out+'/05_财务特征与估值框架.xlsx');
const overview=await SpreadsheetFile.importXlsx(await FileBlob.load('data/00_总览.xlsx'));
overview.worksheets.getItem('顶栏').getRange('A7:G7').values=[ticker];
overview.worksheets.getItem('元信息').getRange('B4').values=[['国家能源局 · 中电联 · 上海环境能源交易所 · 上市公司公告 · 东方财富 · Wind']];
const sources=overview.worksheets.getItem('数据源');
sources.getRange('A7:B7').values=[['四企归母净利','长江电力、中国核电、国电电力、华能蒙电 2026 前三季度合计，同比采用可比历史底表。']];
sources.getRange('A9:B9').values=[['企业财务','合并报表来自东方财富，重点指标核对巨潮资讯三季报。详见 05 财报来源。']];
await (await SpreadsheetFile.exportXlsx(overview)).save(out+'/00_总览.xlsx');
