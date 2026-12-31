import fs from 'node:fs';
import {Workbook,SpreadsheetFile,FileBlob} from '@oai/artifact-tool';
const w=Workbook.create(),abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),sheets=JSON.parse(fs.readFileSync(0,'utf8'));
function table(name,note,heads,rows,widths){
 const s=w.worksheets.add(name),r=a=>s.getRange(a),end=abc[heads.length-1],n=rows.length+3;
 s.showGridLines=false;
 const all=r('A1:'+end+n);
 all.format.font={name:'PingFang SC',size:10,color:'#1B3852'};all.format.rowHeight=22;
 heads.forEach((h,j)=>r(abc[j]+'3').format.columnWidth=widths?.[j]??(j===26?60:Math.max(14,h.length*2+3)));
 for(const [i,t] of [[1,'04   /   '+name],[2,note]]){
   const a=r('A'+i+':'+end+i);a.merge();a.values=[[t]];a.format.fill=i===1?'#14364E':'#EFF6F8';
   a.format.font={name:'PingFang SC',size:i===1?14:10,color:i===1?'#FFFFFF':'#36556B',bold:i===1};a.format.rowHeight=i===1?31:25;
 }
 const h=r('A3:'+end+3);h.values=[heads];h.format.fill='#D1EAE8';h.format.font={bold:true,color:'#135863'};
 r('A4:'+end+n).values=rows.map(row=>row.map(v=>typeof v==='string'&&v.startsWith('=')?null:v));
 rows.forEach((row,j)=>{
   if(j%2===0)r('A'+(j+4)+':'+end+(j+4)).format.fill='#F3F7FB';
   let start=null;
   for(let i=0;i<=row.length;i++){
     if(typeof row[i]==='string'&&row[i].startsWith('=')){start??=i;continue}
     if(start!=null){r(abc[start]+(j+4)+':'+abc[i-1]+(j+4)).formulas=[row.slice(start,i)];start=null}
   }
 });
 s.freezePanes.freezeRows(3);s.freezePanes.freezeColumns(1);
 const noteBar=r('A2:'+end+'2');noteBar.format.wrapText=true;noteBar.format.rowHeight=40;
 const body=r('B4:'+end+n);
 body.setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
 if(name==='数据来源'||name==='价格与项目来源'){body.format.wrapText=true;body.format.rowHeight=48}
 if(name==='标准机组参数'){
  rows.forEach((row,i)=>{
   const a=r('D'+(i+4));
   a.setNumberFormat(row[0]==='bench'||row[0]==='co2'?'0.0000':'#,##0.00');
   if(typeof row[3]==='number'){
    a.format.fill='#FFF0CD';a.format.font={color:'#1255C7',bold:true};
    a.dataValidation={rule:{type:'decimal',operator:'between',formula1:row[4],formula2:row[5]}};
   }else a.format.font={color:'#08745A',bold:true};
  });
 }
 if(name==='新能源结算观察')r('B4:C'+n).setNumberFormat('0.000');
 if(name==='上市发电企业')r('C4:C'+n).setNumberFormat('#,##0.0000');
 if(name==='年度经营基础')r('F4:F13').setNumberFormat('0.000');
 if(name==='分电源盈利参数'||name==='逐时捕获测算'){
   const limits=name==='分电源盈利参数'?[[1,100000],[1,100],[0,50],[1,8760],[0,99],[-5000,10000],[0,10000],[0,10000],[0,10000],[0,10000]]:[[-5000,10000],[0,100000],[0,100000]];
   rows.slice(0,name==='逐时捕获测算'?24:6).forEach((row,i)=>limits.forEach(([lo,hi],j)=>{
     if(typeof row[j+1]!=='number')return;
     const a=r(abc[j+1]+(i+4));
     a.format.fill='#FFF0CD';a.format.font={color:'#1255C7'};
     a.dataValidation={rule:{type:name==='分电源盈利参数'&&j===1?'whole':'decimal',operator:'between',formula1:lo,formula2:hi}};
   }));
 }
 return r;
}

const meta=w.worksheets.add('_维度信息');
meta.getRange('A1:B4').values=[['字段','值'],['序号',4],['维度名称','电价机制与盈利模式'],['分析重点','比较市场交易、企业结算和风光捕获电价，测算煤电盈亏平衡与六类电源的成本及回报。']];
meta.getRange('B1').format.columnWidth=100;
const top=w.worksheets.add('_指标现值');
const order=['煤电盈利与平衡','标准机组参数','华润燃煤实绩','市场基准','市场价格月度','全国电价观察','年度经营基础','华能燃料成本','供电煤耗累计','同电价燃料回测','履约参考','数据来源'];
for(const name of order)table(...sheets.find(s=>s[0]===name));
for(const sheet of sheets)if(!order.includes(sheet[0]))table(...sheet);
const lines=[['秦港现货','市场价格月度','C27','元/吨','B27'],['长协执行价','市场价格月度','D27','元/吨','A27'],['广东月度交易','市场价格月度','F27','元/MWh','A27'],['全国累计供电煤耗','供电煤耗累计','B23','g/kWh','A23'],['华润燃煤价差','华润燃煤实绩','E7','元/MWh','A7'],['标准机组税前利润','煤电盈利与平衡','B17','万元','年度情景']];
top.getRange('A1:D7').values=[['指标','现值','单位','统计期'],...lines.map(([n,,,u])=>[n,null,u,null])];
top.getRange('A1:D7').format.columnWidth=25;
top.getRange('A1:D1').format.fill='#CDE9E8';
top.getRange('B2:B7').setNumberFormat('#,##0.00');
lines.forEach(([,sheet,cell,,date],i)=>{
 top.getRange('B'+(i+2)).formulas=[["='"+sheet+"'!"+cell]];
 if(date==='年度情景')top.getRange('D'+(i+2)).values=[[date]];
 else top.getRange('D'+(i+2)).formulas=[["='"+sheet+"'!"+date]];
});
w.recalculate();
await (await SpreadsheetFile.exportXlsx(w)).save(process.argv[2]);
if(process.argv[3]){
 const overview=await SpreadsheetFile.importXlsx(await FileBlob.load('data/00_总览.xlsx'));
 const rows=sheets.find(s=>s[0]==='市场价格月度')[3],last=rows.at(-1),delta=last[2]-rows.at(-2)[2];
 overview.worksheets.getItem('顶栏').getRange('B4:G4').values=[[last[2],'元/吨',(delta>0?'+':'')+delta+'元（较上期采样）',delta>0?'up':delta<0?'down':'flat','04 市场价格月度',last[1]]];
 const refs=overview.worksheets.getItem('数据源');
 refs.getRange('B4').values=[['秦皇岛港 Q5500 现货为月内采样，非月均。日期、报价及来源见 04 市场价格月度。']];
 refs.getRange('A13:B13').values=[['煤电燃料价差','华润附属燃煤电厂不含税上网价减披露的售电燃料成本。标准机组单独测算采购成本、净履约及容量收入，详见 04 煤电盈利与平衡。']];
 await (await SpreadsheetFile.exportXlsx(overview)).save(process.argv[3]);
}
