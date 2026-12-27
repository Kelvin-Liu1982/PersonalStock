// Create a new 02A workbook from policy_impact.py's JSON. Normal dashboard builds read the edited workbook.
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
import fs from 'node:fs';
const {inputs,calc,bridge,sources,shocks}=JSON.parse(fs.readFileSync(0,'utf8'));
const book=Workbook.create(),cols='ABCDEFGHIJ',money='#,##0.00;[Red](#,##0.00);0.00';
const font=(color,bold=false,size=10)=>({name:'PingFang SC',color,bold,size});
function page(name,note,header,widths,count){
  const s=book.worksheets.add(name),r=a=>s.getRange(a),end=cols[widths.length-1],last=count+3;
  s.showGridLines=false;
  const all=r('A1:'+end+last);
  all.format.rowHeight=23;all.format.font=font('#203950');
  widths.forEach((v,j)=>r(cols[j]+'3').format.columnWidth=v);
  for(const [i,label] of [[1,'02A    /    '+name],[2,note]]){
    const a=r('A'+i+':'+end+i);a.merge();a.values=[[label]];
    a.format.fill=i===1?'#15364D':'#EAF4F5';a.format.font=i===1?font('#FFFFFF',true,15):font('#365967');
    a.format.rowHeight=i===1?32:26;
  }
  const h=r('A3:'+end+3);h.values=[header];h.format.font=font('#116468',true);h.format.fill='#CDE9E8';
  for(let i=4;i<=last;i+=2)r('A'+i+':'+end+i).format.fill='#F3F7FA';
  s.freezePanes.freezeRows(3);
  return r;
}
const totals=['profit','eps','ebt','revenue'];
const summary=page('盈利影响','年度示例组合  ·  蓝色参数可改。基准不参与风光机制，模拟采用河北南网竞价。变动为模拟减基准。',
 ['项目','单位','基准','模拟','变动','解读'],[24,13,19,19,19,56],17);
const input=page('情景参数','输入区  ·  蓝色数值可编辑。比例填 0 至 100。保持两列经营假设一致可单独观察政策变化。价格不随地区自动更新。',
 ['代码','分组','参数','单位','基准','模拟','最小值','最大值','来源或假设'],[16,17,23,16,15,15,13,15,55],inputs.length);
const build=page('年度测算','量价相乘得到万元。1 亿千瓦时等于 10 万兆瓦时，1 兆瓦等于 1,000 千瓦。支出以负值列示。',
 ['项目','单位','基准','模拟','变动','计算口径'],[24,14,19,19,19,53],calc.length);
const sensitivity=page('单因素敏感性','以模拟列为起点，每行只调整一项价格，其他参数保持不变。金额为万元，税前利润跨越零点时重算所得税。',
 ['价格项','单位','模拟值','价格增量','调整后价格','税前利润变化','调整后税前利润','净利润变化'],[21,16,17,16,18,20,21,20],shocks.length);
const source=page('来源与口径','输入为建模时的参数快照。区域标准按整年模拟，未核实地区不自动套用全国下限。',
 ['主题','来源或说明','原文与使用方法'],[19,49,105],sources.length);
source('A4:C'+(sources.length+3)).values=sources;
source('C4:C'+(sources.length+3)).format.wrapText=true;
source('A4:C'+(sources.length+3)).format.rowHeight=37;
const N=inputs.length+3;
input('A4:I'+N).values=inputs;
input('E4:F'+N).format.fill='#EDF4FF';input('E4:F'+N).format.font=font('#134CC5',true);
input('E4:H'+N).setNumberFormat('#,##0.0000');
const refs={};
inputs.forEach(([key],i)=>{
  refs[key]=c=>"'情景参数'!"+(c==='C'?'E':'F')+(4+i);
  const j=i+4;
  input('E'+j+':F'+j).dataValidation={rule:{type:'decimal',operator:'between',formula1:'$G'+j,formula2:'$H'+j}};
});
function excel(e,c){
  if(typeof e==='string')return refs[e](c);
  if(typeof e==='number')return String(e);
  const [op,a,b]=e,x=excel(a,c),y=excel(b,c);
  return ['MIN','MAX'].includes(op)?op+'('+x+','+y+')':'('+x+op+y+')';
}
function line(r,i,label,unit,a,b,note,highlight){
  r('A'+i+':B'+i).values=[[label,unit]];
  r('C'+i+':E'+i).formulas=[['='+a,'='+b,'=D'+i+'-C'+i]];
  r('C'+i+':E'+i).setNumberFormat(unit==='元/股'?'0.0000':money);
  r('F'+i).values=[[note]];
  if(highlight){const band=r('A'+i+':F'+i);band.format.fill='#DBEFEB';band.format.font=font('#07575D',true)}
}
const notes=['装机 × 利用小时','发电量扣除厂用电','风电上网量 × 纳入比例','光伏上网量 × 纳入比例','非机制电量 × 变现率，每兆瓦时一证','毛发电量 × 排放强度','发电量 × 基准 × 调峰系数','按缺口采购，应用单位履约上限','仅换算含税价','上网量 × 不含税价','申报出力 × 年度标准 × 兑现率，折不含税','全量按实际成交价计','全量按实际成交价计','机制电量 ×（机制价 − 参考价），可为负','机制电量 ×（机制价 − 参考价），可为负','仅计实际变现部分','含容量、市场电费、机制差价及绿证','供电煤耗 × 标煤价 × 净上网量','仅计补购成本，盈余不出售','运维、折旧及其他费用','收入减成本费用','只对正利润计税','未计少数股东权益','假设全部归母'];
calc.forEach(([key,label,unit,tree],j)=>{
  const i=j+4;
  line(build,i,label,unit,excel(tree,'C'),excel(tree,'D'),notes[j],totals.includes(key));
  refs[key]=c=>c+i;
});
[...totals,...bridge].forEach((key,j)=>{
  const index=calc.findIndex(r=>r[0]===key),[,label,unit]=calc[index],ref="'年度测算'!";
  line(summary,4+j,label,unit,ref+refs[key]('C'),ref+refs[key]('D'),notes[index],j<4);
});
line(summary,19,'利润分解差额','万元','ROUND(C4-SUM(C8:C18),8)','ROUND(D4-SUM(D8:D18),8)','两列均应为 0.00',true);
for(const [key] of calc){
  const local=refs[key];
  refs[key]=c=>"'年度测算'!"+local(c);
}
shocks.forEach(([key,step,slope],j)=>{
  const i=j+4,[,,label,unit]=inputs.find(r=>r[0]===key);
  const ref=k=>refs[k]('D');
  sensitivity('A'+i+':B'+i).values=[[label,unit]];
  sensitivity('C'+i).formulas=[['='+ref(key)]];
  sensitivity('D'+i).values=[[step]];
  sensitivity('E'+i+':H'+i).formulas=[['=C'+i+'+D'+i,'=D'+i+'*'+excel(slope,'D'),
    '='+ref('ebt')+'+F'+i,'=G'+i+'-MAX(G'+i+',0)*'+ref('tax')+'/100-'+ref('profit')]];
});
sensitivity('C4:H'+(shocks.length+3)).setNumberFormat(money);
sensitivity('H4:H'+(shocks.length+3)).format.fill='#DBEFEB';
const checks=col=>inputs.map((_,j)=>{
  const at=c=>"'情景参数'!"+c+(j+4);
  return 'IF(AND(ISNUMBER('+at(col)+'),'+at(col)+'>='+at('G')+','+at(col)+'<='+at('H')+'),0,1)';
}).join('+');
line(summary,20,'无效输入','项',checks('E'),checks('F'),'应为零。若非零，先修正参数再使用结果。',false);
book.recalculate();
await (await SpreadsheetFile.exportXlsx(book)).save(process.argv[2]);
