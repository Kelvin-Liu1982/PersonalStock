import fs from 'node:fs';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';

const d=JSON.parse(fs.readFileSync(0,'utf8')),w=Workbook.create();
const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function sheet(name,note,headers,count,widths=[]){
 const s=w.worksheets.add(name),r=a=>s.getRange(a),cols=headers.split(' '),last=letters[cols.length-1];
 s.showGridLines=false;
 s.freezePanes.freezeRows(3);
 s.freezePanes.freezeColumns(name==='分电源测算'||name==='情景参数'?3:1);
 const range=r('A1:'+last+(count+3));
 range.format.font={name:'PingFang SC',size:10,color:'#192F40'};
 range.format.rowHeight=24;
 range.format.verticalAlignment='center';
 cols.forEach((h,i)=>r(letters[i]+'3').format.columnWidth=widths[i]??Math.max(14,h.length*2+4));
 for(const [i,text] of [[1,'04A   /   '+name+'     ·     2027–2029'],[2,note]]){
   const band=r('A'+i+':'+last+i);band.merge();band.values=[[text]];
   band.format.fill=i===1?'#13374E':'#E6F3F3';
   band.format.font={size:i===1?15:10,bold:i===1,color:i===1?'#FFFFFF':'#195969'};
   band.format.wrapText=true;band.format.rowHeight=i===1?34:44;
 }
 const h=r('A3:'+last+'3');h.values=[cols];h.format.fill='#BCDFDF';h.format.font={bold:true,color:'#144F52'};
 r('A4:'+last+(count+3)).setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
 for(let i=4;i<count+4;i++)if(Math.floor((i-4)/3)%2===0)r('A'+i+':'+last+i).format.fill='#F2F7FA';
 return r;
}
const summary=sheet('盈利展望','每类电源按 1 GW 标准项目独立测算。下表展示基准情景和两侧利润区间，收入含容量。黄色输入在「情景参数」，各情景逐年独立编辑。金额不含增值税。','电源 年份 电能量价 综合收入 发电成本 单位利润 利润率% 基准亿元 改善亿元 承压亿元 核对差',18);
const a=sheet('情景参数','按行调整黄色值。同比逐年复合，小时调整相对当年参考值，燃料变动相对基期，百分数填 5 表示 5%。非煤电不计碳费。','情景 电源 年份 '+d.fields.map(x=>x[0]).join(' '),54);
a('A4:L57').values=d.params;
d.fields.forEach(([,min,max],j)=>{
 const c=letters[j+3],input=a(c+'4:'+c+'57');
 input.format.fill='#FFF1CF';input.format.font={color:'#134EC5'};
 input.dataValidation={rule:{type:'decimal',operator:'between',formula1:min,formula2:max}};
});
for(let i=4;i<=57;i++)if(!d.params[i-4][1].startsWith('煤'))a('J'+i).format.fill='#E7EDF1';
const p=sheet('项目基期','04 分电源盈利参数快照。沿用项目电价作为首年合约起点，非 2026 实际结算。元/MWh，运维和容量为元/kW年，造价为元/kW，净缺口为吨/MWh。','电源 电价锚点 参考小时 厂用率% 燃料 其他变动 固定运维 造价 折旧年限 容量收入 净配额缺口',6);
p('A4:K9').values=d.plants;p('K4:K9').setNumberFormat('0.00000');
const path=sheet('利用小时与煤耗','01A、03A 基准路径快照。煤耗系数为预测发电煤耗与 2026E 比值。小时已经反映消纳，未再次扣除弃电。','电源 年份 参考小时 煤耗系数 小时依据',18,[17,16,18,18,40]);
path('A4:E21').values=d.paths;path('D4:D21').setNumberFormat('0.0000');
const b=sheet('分电源测算','净电量单位为 MWh/kW年。电价、收入、成本、利润均为元/MWh，年利润按 1 GW 折算。平衡价为扣除容量贡献后的电能量价。','情景 电源 年份 小时 净电量 合约价 捕获价 电能量价 容量折价 燃料 碳费 其他变动 固定运维 折旧 总成本 综合收入 单位利润 利润率% 年利润亿元 平衡价 核对差',54);
const calc=d.params.map((_,i)=>{
 const n=i+4,k=4+Math.floor(i/3)%6,l=4+i%18;
 const x=c=>"'情景参数'!"+c+n,base=c=>"'项目基期'!"+c+k,ref=c=>"'利用小时与煤耗'!"+c+l;
 const prev=i%3?'F'+(n-1):base('B'),om=i%3?'M'+(n-1)+'*E'+(n-1):base('G');
 return [x('A'),x('B'),x('C'),'MIN(8760,'+ref('C')+'*(1+'+x('H')+'/100))',
  'D@*(1-'+base('D')+'/100)/1000',prev+'*(1+'+x('D')+'/100)',x('F')+'*'+x('G')+'/100',
  'G@+(F@-G@)*'+x('E')+'/100',x('K')+'/E@',base('E')+'*'+ref('D')+'*(1+'+x('I')+'/100)',
  base('K')+'*'+x('J'),base('F'),om+'*(1+'+x('L')+'/100)/E@',base('H')+'/'+base('I')+'/E@',
  'SUM(J@:N@)','H@+I@','P@-O@','IF(P@>0,Q@/P@*100,"—")','Q@*E@/100','O@-I@',
  'S@-((H@-J@-K@-L@)*E@+'+x('K')+'-M@*E@-'+base('H')+'/'+base('I')+')/100'
 ].map(expr=>'='+expr.replaceAll('@',n));
});
b('A4:U57').formulas=calc;
b('E4:E57').setNumberFormat('0.0000');
summary('A4:K21').formulas=d.paths.map((_,i)=>['B','C','H','P','O','Q','R','S','S','S','U'].map((c,j)=>
 "='分电源测算'!"+c+(i+4+(j===8?18:j===9?36:0))));
summary('H4:H21').format.fill='#D9F1EB';
const notes=[
 ['口径','基准、盈利改善、盈利承压均为研究假设，不赋予概率。未使用未来实绩，不能推算上市公司净利润。'],
 ['项目基期','04 分电源盈利参数。煤电碳费从其他变动成本拆出，以 04 净履约成本除以配额采购价得到净缺口强度，预测期固定强度。'],
 ['利用小时','煤电用 04 小时乘 01A 火电小时相对 2026E 的比例。陆风用全国风电代理，风光按 03A 消纳电量除以期初期末平均装机。气水核保持 04 小时。上限 8760。'],
 ['电价','上年合约价乘以一加合约涨幅。捕获价等于现货参考价乘捕获率。电能量价按合约与现货占比加权，不计额外绿证、机制差价与辅助服务。'],
 ['成本','04 燃料成本乘燃料变动系数，煤电另乘 03A 煤耗系数。固定运维按年复合，折旧按原值直线法无残值。容量按年度净收入假设折算。'],
 ['盈利','单位利润为综合收入减成本，即息税前口径。年利润亿元等于单位利润乘每千瓦净上网电量再除以 100。综合收入非正时利润率不适用。'],
 ['使用','每个电源的三行按年递推，请保留行序。修改情景参数后重算并保存，再运行 src/build_html.py 刷新看板。上游更新后先重新生成 04A。']
];
const guide=sheet('口径与来源','输入仅在情景参数表调整。上游工作簿均采用生成时快照。','主题 模型说明',notes.length,[22,107]);
guide('A4:B10').values=notes;guide('B4:B10').format.wrapText=true;guide('B4:B10').format.rowHeight=50;
w.recalculate();
await (await SpreadsheetFile.exportXlsx(w)).save(process.argv[2]||'data/04A_电价与盈利情景预测模型.xlsx');
