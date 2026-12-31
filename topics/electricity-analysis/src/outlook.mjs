import fs from 'node:fs';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const d=JSON.parse(fs.readFileSync(0,'utf8')),w=Workbook.create();
const names=['三年展望','情景参数','电量与消纳','煤炭与排放','基期与因子'];
const cases=['基准','转型加快','消纳承压'],years=['2027E','2028E','2029E'];
const tabs=names.map((name,i)=>{
 const s=w.worksheets.add(name),r=a=>s.getRange(a),last=[26,51,29,23,33][i];
 s.showGridLines=false;s.freezePanes.freezeRows(3);
 const all=r('A1:E'+last);
 all.format.font={name:'PingFang SC',size:10,color:'#17344E'};
 all.format.rowHeight=23;all.format.verticalAlignment='center';
 for(const [k,size] of Object.entries({A:36,B:16,C:16,D:16,E:46}))r(k+'1').format.columnWidth=size;
 r('B4:D'+last).setNumberFormat('#,##0.00;(#,##0.00);0.00');
 for(let n=4;n<=last;n+=2)r('A'+n+':E'+n).format.fill='#F2F7FA';
 const row=(n,values)=>r('A'+n+':'+('ABCDE'[values.length-1])+n).values=[values];
 const band=(n,msg,main=false)=>{
  const a=r('A'+n+':E'+n);a.merge();a.values=[[msg]];
  a.format.fill=main?'#14364E':'#E2F3F2';a.format.rowHeight=main?34:26;
  a.format.font={bold:true,size:main?15:10,color:main?'#FFFFFF':'#14665F'};
 };
 band(1,'03A    /    '+name+'     ·     2027–2029',true);
 row(3,['指标',...years,'口径与单位']);
 r('A3:E3').format.fill='#CCE6E7';r('A3:E3').format.font={bold:true,color:'#185366'};
 const formula=(addr,expr)=>{
  const a=r(addr);a.formulas=[['='+expr]];
  a.format.font={color:i===0?'#14364E':expr.includes('!')?'#087558':'#151515'};
 };
 return {r,row,band,formula};
});
const [o,p,g,c,b]=tabs;
o.band(2,'在 B3 切换情景，蓝字浅黄色区域可修改。预测以 01A 的 2026E 为基期，年度电量单位为亿千瓦时。');
o.row(3,['当前情景',cases[0],null,null,'可选基准、转型加快或消纳承压']);
const editable=a=>{a.format.fill='#FFF0CB';a.format.font={color:'#1554CC',bold:true}};
editable(o.r('B3'));o.r('B3').dataValidation={rule:{type:'list',values:cases}};
o.row(4,['年度指标',...years,'说明']);o.r('A4:E4').format.fill='#D9E9F0';
b.band(2,'01A 三年电量预测与动力煤需求的 2026E 为估算值。风光利用率参考 03 全国风光消纳的 2026 年前三季度。');
b.row(3,['基期项目','数值','单位','期间','底表来源']);
const labels=['全社会用电','总发电','水电','核电','风电年末装机','光伏年末装机','风电','光伏','煤电','气电','其他火电','发电煤耗','风电参考利用率','光伏参考利用率','标准煤热值','动力煤热值'];
d.base.forEach((v,j)=>b.row(j+4,[labels[j],v,[4,5].includes(j)?'GW':j<11?'亿千瓦时':j===11?'gce/kWh':j<14?'%':'kcal/kg',j===12||j===13?'2026 年 1–9 月':j>13?'固定':'2026E',j<11?'01A 三年电量预测':j===11?'01A 动力煤需求':j<14?'03 全国风光消纳':'01A 情景参数']));
b.r('B15').setNumberFormat('0.000');
b.row(20,['2025 中国分电源','TWh','Mt CO₂e','g CO₂e/kWh','Ember 分类']);
b.r('A20:E20').format.fill='#D9E9F0';
d.factors.forEach(([energy,mt],i)=>{
 const n=21+i;
 b.row(n,[['煤电','气电','水电','核电','风电','光伏','生物质','其他化石'][i],energy,mt,null,['Coal','Gas','Hydro','Nuclear','Wind','Solar','Bioenergy','Other fossil'][i]]);
 b.formula('D'+n,'C'+n+'/B'+n+'*1000');
});
b.r('B21:D28').setNumberFormat('#,##0.000');
b.row(29,['其他火电中生物质比例',null,null,null,'2025 年发电量权重，预测期固定']);
b.formula('B29','B27/(B27+B28)');b.r('B29').setNumberFormat('0.00%');
b.band(30,'Ember 中国分电源月值按年加总。因子为生命周期估算，不能用于履约核算。该版本全国合计与 03 碳排放表核对。');
b.band(31,d.url);b.r('A31:E31').format.font={size:9,color:'#087558'};
b.band(32,'01A 按截至 '+d.cutoff+' 的累计数据估算全年。风光参考利用率仅用于换算可发电量，不视为全年观测。');
p.band(2,'每组首行为当前取值。驱动来自 01A 同期情景，目标利用率以 03 前三季度为锚，每年分别持平、提高或降低 1 个百分点。');
const cols=['B','C','D'];
d.drivers.forEach(([key,label,min,max],i)=>{
 const n=4+4*i;
 p.row(n,[label,null,null,null,'允许范围  '+min+' 至 '+max]);
 p.r('A'+n+':E'+n).format.fill='#CEE8E5';
 cases.forEach((name,k)=>{
  p.row(n+1+k,['    '+name,...d.inputs[i][k],i>9?'03A 消纳情景假设':['01A 基准','01A 需求偏弱','01A 需求偏强'][k]]);
 });
 const a=p.r('B'+(n+1)+':D'+(n+3));editable(a);
 a.dataValidation={rule:{type:'decimal',operator:'between',formula1:min,formula2:max}};
 for(const x of cols){
  const choose=cases.reduceRight((rest,name,k)=>{
   const v=x+(n+1+k);
   return 'IF(\'三年展望\'!$B$3="'+name+'",IF(AND(ISNUMBER('+v+'),'+v+'>='+min+','+v+'<='+max+'),'+v+',"待核"),'+rest+')';
  },'"待核"');
  p.formula(x+n,choose);
 }
});
g.band(2,'电量单位为亿千瓦时。目标消纳量超过剩余需求时，风光同比例下调。煤电补足其余需求，其他火电含生物质。');
c.band(2,'对照情景固定 2026E 风光发电量，其他条件相同。节煤和减排均为相对该对照的当年差额，负数代表增加。');
const gen=[
 ['用电量','~4*(1+@4/100)','按用电增速递推'],
 ['总发电需求','#5/#4*?4','沿用基期发用电比'],
 ['水电','~6*(1+@8/100)'],
 ['核电','~7*(1+@12/100)'],
 ['风电年末装机 GW','~8+@16'],
 ['光伏年末装机 GW','~9+@24'],
 ['风电可发电量','(~8+?8)*@20/2/#16','平均装机 × 参考小时 ÷ 参考利用率'],
 ['光伏可发电量','(~9+?9)*@28/2/#17'],
 ['风电计划消纳','?10*@44/100'],
 ['光伏计划消纳','?11*@48/100'],
 ['气电','~14*(1+@32/100)'],
 ['其他火电','~15*(1+@36/100)'],
 ['风光及煤电可用空间','?5-?6-?7-?14-?15'],
 ['计划兑现比例 %','IF(?12+?13>0,MAX(0,MIN(1,?16/(?12+?13)))*100,100)'],
 ['风电实际消纳','?12*?17/100'],
 ['光伏实际消纳','?13*?17/100'],
 ['煤电','MAX(0,?16-?18-?19)'],
 ['受限风电','?10-?18'],
 ['受限光伏','?11-?19'],
 ['风电有效利用率 %','?18/?10*100'],
 ['光伏有效利用率 %','?19/?11*100'],
 ['风光发电占比 %','(?18+?19)/?5*100'],
 ['非化石发电占比 %','(?6+?7+?18+?19+?15*#29)/?5*100','含生物质估算'],
 ['电量平衡差','?5-?6-?7-?14-?15-SUM(?18:?20)','应为 0，负值表示刚性出力超需求']
];
const coal=[
 ['对照煤电量','MAX(0,!16-#10-#11)','风光固定在 2026E，受需求上限约束'],
 ['替代煤电量','?4-!20'],
 ['煤耗 gce/kWh','@40'],
 ['动力煤需求 万吨','!20*?6/100*#18/#19','仅发电，按基期热值折算'],
 ['替代动力煤 万吨','?5*?6/100*#18/#19','与对照情景之差'],
 ['煤电排放','!20*%21*?6/#15/10000','Mt CO₂e，煤电因子按煤耗同比例调整'],
 ['气电排放','!14*%22/10000'],
 ['水电排放','!6*%23/10000'],
 ['核电排放','!7*%24/10000'],
 ['风电排放','!18*%25/10000'],
 ['光伏排放','!19*%26/10000'],
 ['生物质排放','!15*#29*%27/10000'],
 ['其他化石排放','!15*(1-#29)*%28/10000'],
 ['生命周期排放 Mt CO₂e','SUM(?9:?16)'],
 ['碳强度 g CO₂e/kWh','?17/!5*10000'],
 ['净减排 Mt CO₂e','(?5*%21*?6/#15+(#10*%25+#11*%26)*MIN(1,MAX(0,!16)/(#10+#11)))/10000-?13-?14','扣除增量风光的生命周期排放'],
 ['动力煤同比变化 万吨','?7-~7','负值代表同比减少']
];
const link=(i,x)=>"'"+names[i]+"'!"+x;
for(const [tab,rows] of [[g,gen],[c,coal]]){
 rows.forEach(([label,expr,note],i)=>{
  tab.row(i+4,[label,null,null,null,note||'']);
  cols.forEach((x,j)=>{
   const prev=(_,n)=>j?cols[j-1]+n:tab===c?'('+link(4,'B12')+'*'+link(4,'B15')+'/100*'+link(4,'B18')+'/'+link(4,'B19')+')':link(4,'B'+({14:13,15:14}[n]||n));
   const f=expr.replace(/~(\d+)/g,prev).replace(/!(\d+)/g,(_,n)=>link(2,x+n)).replaceAll('?',x).replaceAll('@',link(1,x)).replaceAll('#',link(4,'B')).replaceAll('%',link(4,'D'));
   tab.formula(x+(i+4),f);
  });
 });
}
g.row(28,['有效参数组数',null,null,null,'每年应为 12，检查蓝字输入']);
cols.forEach((x,j)=>g.formula(x+28,'COUNT('+d.drivers.map((_,i)=>link(1,x+(4+i*4))).join(',')+')'));
const summary=[[2,5],[2,25],[2,26],[2,18],[2,19],[2,23],[2,24],[2,21],[2,22],[2,20],[3,7],[3,20],[3,8],[3,17],[3,18],[3,19]];
summary.forEach(([t,n],i)=>{
 const [label,,note]=(t===2?gen:coal)[n-4];
 o.row(i+5,[label,null,null,null,note||'']);
 if([1,9,12,13].includes(i))o.r('A'+(i+5)+':E'+(i+5)).format.fill='#E2F3F2';
 cols.forEach(x=>o.formula(x+(i+5),'IF('+x+'21="通过",'+link(t,x+n)+',"待核")'));
});
o.row(21,['模型检查',null,null,null,'参数完整、逐年平衡']);
cols.forEach((x,j)=>o.formula(x+21,'IFERROR(IF(AND('+ (j?cols[j-1]+'21="通过",':'')+link(2,x+28)+'=12,ABS('+link(2,x+27)+')<0.00001),"通过","待核"),"待核")'));
o.band(23,'转型加快沿用 01A 需求偏弱路径，消纳承压沿用需求偏强路径。用电、装机、利用小时和煤耗均可逐年调整。');
o.band(24,'替代量相对固定风光电量的对照情景。同比变化相对上一年。两者可能方向相反。');
o.band(25,'碳排放为分电源生命周期估算，单位 Mt CO₂e。1 Mt 为 100 万吨。发电煤耗不含供热及库存变化。');
w.recalculate();
await (await SpreadsheetFile.exportXlsx(w)).save(process.argv[2]);
if(process.env.CHECK_OUTLOOK){
 const output=[];
 for(const name of cases){
  o.r('B3').values=[[name]];w.recalculate();
  output.push([...g.r('B4:D27').values,...c.r('B4:D20').values]);
 }
 fs.writeFileSync(process.env.CHECK_OUTLOOK,JSON.stringify(output));
}
