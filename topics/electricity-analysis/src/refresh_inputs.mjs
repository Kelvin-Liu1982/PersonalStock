import {FileBlob,SpreadsheetFile} from '@oai/artifact-tool';
import fs from 'node:fs';
const d=JSON.parse(fs.readFileSync(0,'utf8')),out=process.argv[2];
function write(s,i,row){
 const rg=s.getRangeByIndexes(i-1,0,1,row.length);
 rg.values=[row.map(x=>String(x).startsWith('=')?null:x)];
 row.forEach((x,j)=>{if(String(x).startsWith('='))s.getRangeByIndexes(i-1,j,1,1).formulas=[[x]]});
}
for(const k of ['01','02']){
 const file=fs.readdirSync('data').find(x=>x.startsWith(k+'_')&&x.endsWith('.xlsx'));
 const w=await SpreadsheetFile.importXlsx(await FileBlob.load('data/'+file));
 const get=n=>w.worksheets.getItem(n);
 if(k==='01'){
   for(const [name,i,row] of d.tabs)write(get(name),i,row);
   const n='全社会用电量累计',s=w.worksheets.items.find(x=>x.name===n)||w.worksheets.add(n);
   s.getRange('A1:I'+(d.row-1)).format.columnWidth=19;
   for(const [i,v] of [[1,'全国全社会用电量累计核对'],[2,'亿千瓦时。累计采用能源局公告，逐月加总保留原值，差额为公告减加总。']]){
     const a=s.getRange('A'+i+':I'+i);a.merge();a.values=[[v]];a.format.fill='#14364E';a.format.font={color:'#FFFFFF',bold:true};a.format.rowHeight=26;
   }
   write(s,3,['截至','发布累计','上年发布累计','逐月加总','同期加总','差额','同期差额','来源','同期来源']);
   s.getRange('A3:I3').format.fill='#D1EAE8';s.getRange('B4:G'+(d.row-1)).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
   d.ytd.forEach((r,i)=>write(s,i+4,r));s.freezePanes.freezeRows(3);
   const m=get('_指标现值');
   m.getRange('B2').values=[[`${d.use}%（${d.carbon[0]}）`]];
   m.getRange('B4').values=[[`${+(d.capacity/100).toFixed(6)}亿kW（${d.carbon[0]}）`]];
 }else{
   write(get('碳市场月度'),d.row,d.carbon);
   get('_指标现值').getRange('B3:B4').formulas=[["='碳市场月度'!E"+d.row],["='碳市场月度'!D"+d.row]];
 }
 await (await SpreadsheetFile.exportXlsx(w)).save(out+'/'+file);
}
fs.writeFileSync(out+'/01A_fuel.json',JSON.stringify(d.fuel,null,2));
