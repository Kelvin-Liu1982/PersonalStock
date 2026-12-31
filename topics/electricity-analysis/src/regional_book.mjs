// Build a new snapshot only. Input JSON from regional.py, output file supplied as argv[2].
import fs from 'node:fs';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const sheets=JSON.parse(fs.readFileSync(0,'utf8'));
const w=Workbook.create(),abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat('AA');
function table(name,note,heads,rows,widths){
 const s=w.worksheets.add(name),r=a=>s.getRange(a),end=abc[heads.length-1],n=rows.length+3;
 s.showGridLines=false;
 const all=r('A1:'+end+n);
 all.format.font={name:'PingFang SC',size:10,color:'#1B3852'};all.format.rowHeight=22;
 heads.forEach((h,j)=>r(abc[j]+'3').format.columnWidth=widths?.[j]??(j===26?60:Math.max(14,h.length*2+3)));
 for(const [i,t] of [[1,'06   /   '+name],[2,note]]){
   const a=r('A'+i+':'+end+i);a.merge();a.values=[[t]];a.format.fill=i===1?'#14364E':'#EFF6F8';
   a.format.font={name:'PingFang SC',size:i===1?14:10,color:i===1?'#FFFFFF':'#36556B',bold:i===1};a.format.rowHeight=i===1?31:45;a.format.wrapText=true;
 }
 const h=r('A3:'+end+3);h.values=[heads];h.format.fill='#D1EAE8';h.format.font={bold:true,color:'#135863'};
 r('A4:'+end+n).values=rows.map(row=>row.map(v=>typeof v==='string'&&v.startsWith('=')?null:v));
 rows.forEach((row,j)=>{
   if(rows.length<1500&&j%2===0)r('A'+(j+4)+':'+end+(j+4)).format.fill='#F3F7FB';
   let start=null;
   for(let i=0;i<=row.length;i++){
     if(typeof row[i]==='string'&&row[i].startsWith('=')){start??=i;continue}
     if(start!=null){r(abc[start]+(j+4)+':'+abc[i-1]+(j+4)).formulas=[row.slice(start,i)];start=null}
   }
 });
 s.freezePanes.freezeRows(3);s.freezePanes.freezeColumns(2);
 return r;
}
for(const args of sheets){
 const r=table(...args),n=args[3].length+3;
 if(args[0].endsWith('电量平衡')){
   r('C4:J'+n).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
   r('T4:V'+n).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
   r('E4:H'+n).format.font={color:'#123540',bold:true};
   r('K4:K'+n).format.columnWidth=22;
 }
 if(['分省补估','区域保供情景','分区风光消纳','负荷曲线参数','跨区输电工程'].includes(args[0]))r('B4:'+abc[args[2].length-1]+n).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
 if(['区域分析参数','分省用电增量贡献','电力外部依赖度','火电空间与动力煤','火电增量分解','区域供需风险监测'].includes(args[0])){
   r('C4:'+abc[args[2].length-1]+n).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
   if(args[0]==='区域分析参数')r('H4:H'+n).setNumberFormat('0.000');
 }
 if(['分省分燃料原始','煤气电月度校准','分省年度月度对账'].includes(args[0])){
   r((args[0]==='煤气电月度校准'?'B':'C')+'4:'+abc[args[2].length-1]+n).setNumberFormat('#,##0.000;[Red](#,##0.000);0.000');
   if(args[0]==='煤气电月度校准')r('G4:H'+n).setNumberFormat('0.00000000');
 }
 if(args[0]==='电煤实际消费')r('D4:E'+n).setNumberFormat('#,##0.00');
 if(args[0]==='电煤历史回测'||args[0]==='分省误差评估'||args[0]==='电煤区间检验'){
   const columns={'电煤历史回测':'EFGHIJKLNOP','分省误差评估':'FGHIJKNOQ','电煤区间检验':'FGHI'};
   for(const c of columns[args[0]]) r(c+'4:'+c+n).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
   r('C4:C'+n).format.columnWidth=17;
 }
 if(args[0]==='分省煤电煤耗'){
   r('G4:G'+n).setNumberFormat('0.00%');r('I4:K'+n).setNumberFormat('#,##0.000');
   r('J4:J'+n).format.font={bold:true,color:'#007A70'};
 }
 if(args[0]==='煤气电披露核验')r('F4:J'+n).setNumberFormat('#,##0.0000');
 if(args[0]==='煤气电月度校准')r('O4:O'+n).setNumberFormat('0.00000000');
 if(args[0]==='负荷曲线参数')r('B4:M'+n).setNumberFormat('0.00%');
 if(args[0]==='区域保供情景')r('F4:I'+n).format.font={color:'#1363A5',bold:true};
 if(args[0]==='补估方法'){const b=r('B4:B'+n);b.format.wrapText=true;b.format.rowHeight=48}
 if(args[0]==='风险关注线')r('D4:D'+n).format.font={color:'#1363A5',bold:true};
 if(args[0]==='区域供需风险监测')r('L4:Q'+n).setNumberFormat('0');
 if(args[0]==='年度对账')r('B4:H'+n).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
 if(args[0]==='分省分电源装机')r('O4:O'+n).setNumberFormat('0.00');
 if(args[0]==='口径与数据源'||args[0]==='原档口径与数据源'){
   const box=r('B4:'+(args[0]==='口径与数据源'?'C':'B')+n);
   box.format.wrapText=true;box.format.rowHeight=args[0]==='口径与数据源'?51:155;
 }
}
await (await SpreadsheetFile.exportXlsx(w)).save(process.argv[2]+'/06_电力规模和分布.xlsx');
