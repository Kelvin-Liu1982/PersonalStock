// Build a new snapshot only. Input JSON from transition.py, output file supplied as argv[2].
import fs from 'node:fs';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const {sheets,electric,types,detail}=JSON.parse(fs.readFileSync(0,'utf8'));
const w=Workbook.create(),abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat('AA');
function table(name,note,heads,rows,widths){
 const s=w.worksheets.add(name),r=a=>s.getRange(a),end=abc[heads.length-1],n=rows.length+3;
 s.showGridLines=false;
 const all=r('A1:'+end+n);
 all.format.font={name:'PingFang SC',size:10,color:'#1B3852'};all.format.rowHeight=22;
 heads.forEach((h,j)=>r(abc[j]+'3').format.columnWidth=widths?.[j]??(j===26?60:Math.max(14,h.length*2+3)));
 for(const [i,t] of [[1,'03   /   '+name],[2,note]]){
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
 return r;
}
const meta=w.worksheets.add('_维度信息');
meta.getRange('A1:B4').values=[['字段','值'],['序号',3],['维度名称','发电结构与能源转型'],['分析重点','对比装机结构与实际发电贡献，观察供给侧低碳化和终端用能电气化进度。']];
meta.getRange('B1').format.columnWidth=100;
const current=w.worksheets.add('_指标现值');
current.getRange('A1:D5').values=[['指标','数值','单位','统计期'],['风光累计装机',null,'亿千瓦','2026-11'],['风光装机占比',null,'%','2026-11'],['非化石发电占比',null,'%','2025 年度报告'],['终端用能电气化率',null,'%','2025 年度报告']];
current.getRange('A1:D5').format.columnWidth=24;
current.getRange('A1:D1').format.fill='#D1EAE8';
for(const args of sheets){
 const r=table(...args);
 if(args[0]==='口径与来源'){
   const body=r('C4:D'+(args[3].length+3));body.format.wrapText=true;body.format.rowHeight=44;
 }else r('B4:Z'+(args[3].length+3)).setNumberFormat('#,##0.00');
}
const e=w.worksheets.add('终端用能电气化率');
e.getRange('A1:H'+electric.length).values=electric;
e.getRange('A1:H3').format.fill='#CFEAE7';e.getRange('A1:H3').format.columnWidth=25;
e.getRange('G1:H14').format.columnWidth=76;e.getRange('G4:H14').format.wrapText=true;
e.getRange('A4:H14').format.rowHeight=46;e.freezePanes.freezeRows(3);
current.getRange('B2:B5').formulas=[["='装机结构月度'!J25/100"],["='装机结构月度'!U25"],["='发电结构年度'!W13"],["='终端用能电气化率'!B14"]];
current.getRange('B2:B5').setNumberFormat('0.00');
const rows=[];
for(const period of ['年度','月度','累计']){
 const annual=period==='年度',cum=period==='累计',length=annual?10:11;
 for(let j=0;j<length;j++){
   const cap=annual?j+5:j+15,gen=annual?j+4:j+15;
   const c="'装机结构"+(annual?'年度':'月度')+"'!",g="'发电结构"+period+"'!";
   const date=annual?String(2016+j):'2026-'+String(j+1).padStart(2,'0');
   const start=(cum||!annual&&!j)?"'装机结构年度'!@14":c+'@'+(cap-1);
   const prevG=annual?gen-1:gen-11,prevC=annual?cap-1:cap-11;
   types.forEach((type,k)=>{
     const v=abc[k+2],p=abc[k+13],i=rows.length+4;
     const base=start.replace('@',v),nat=start.replace('@','B');
     const prev=annual&&!j,skip=period==='月度'&&j===0;
     const begin=period==='月度'&&j===1?"'装机结构年度'!"+v+"14":base;
     const beginTotal=period==='月度'&&j===1?"'装机结构年度'!B14":nat;
     const totalInc=c+'B'+cap+'-'+beginTotal;
     const mean=cum&&j?'(('+base+'+'+c+v+cap+')/2+SUM('+c+v+'15:'+v+(cap-1)+'))/(('+nat+'+'+c+'B'+cap+')/2+SUM('+c+'B15:B'+(cap-1)+'))':'('+base+'+'+c+v+cap+')/('+nat+'+'+c+'B'+cap+')';
     rows.push([period,date,type,'='+c+p+cap,'='+g+p+gen,'=D'+i+'-E'+i,'='+mean+'*100','=E'+i+'/G'+i,
       '=D'+i+'-'+c+p+prevC,prev?null:'=E'+i+'-'+g+p+prevG,
       skip?null:'='+c+v+cap+'-'+begin,skip?null:'=IF('+totalInc+'>0,K'+i+'/('+totalInc+')*100,"")',
       prev?null:'='+g+v+gen+'-'+g+v+prevG,
       prev?null:'=IF('+g+'B'+gen+'>'+g+'B'+prevG+',M'+i+'/('+g+'B'+gen+'-'+g+'B'+prevG+')*100,"")']);
   });
 }
}
const r=table('装机与发电贡献','差距为期末装机份额减发电份额。强度为发电份额除以平均装机份额。净增占比以全国正增量为分母。月度 2 月净增合并 1–2 月。',
 ['口径','期间','类别','期末装机%','发电量%','差距(百分点)','平均装机%','相对强度(倍)','装机同比(百分点)','发电同比(百分点)','净增装机GW','净增贡献%','发电增量(亿kWh)','发电贡献%'],rows);
r('D4:N'+(rows.length+3)).setNumberFormat('#,##0.000');
for(const args of detail){
 const range=table(...args),n=args[3].length+3;
 const [first,last]=({'全国风光消纳':['B','E'],'分省风光消纳':['C','F'],'储能与抽水蓄能':['B','G'],
    '风光替代与动力煤':['B','L'],'电力碳排放':['C','E'],'国内碳强度':['B','C'],'分行业电气化率':['B','M']})[args[0]]||[];
 if(first)range(first+'4:'+last+n).setNumberFormat(args[0]==='电力碳排放'||args[0]==='风光替代与动力煤'?'#,##0.000':'#,##0.00');
 else {const links=range('D4:D'+n);links.format.wrapText=true;links.format.rowHeight=46}
 if(args[0]==='风光替代与动力煤')range('I4').format.fill='#FFE5A6';
}
w.recalculate();
await (await SpreadsheetFile.exportXlsx(w)).save(process.argv[2]);
