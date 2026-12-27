import fs from 'node:fs';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const {base,params}=JSON.parse(fs.readFileSync(0,'utf8'));
const w=Workbook.create(),abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function sheet(name,note,heads,rows,widths=[]){
  const s=w.worksheets.add(name),r=a=>s.getRange(a),end=abc[heads.length-1],n=rows.length+3;
  s.showGridLines=false;s.freezePanes.freezeRows(3);s.freezePanes.freezeColumns(Math.min(3,heads.length-1));
  const all=r('A1:'+end+n);
  all.format.font={name:'PingFang SC',size:10,color:'#18324A'};
  all.format.rowHeight=22;all.format.verticalAlignment='center';
  heads.forEach((v,i)=>r(abc[i]+'3').format.columnWidth=widths[i]??Math.max(15,v.length*2+4));
  for(const [i,t] of [[1,'05A    /    '+name],[2,note]]){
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
const blank=n=>params.map(()=>Array(n).fill(null));
const out=sheet('预测总览','2027–2029 年情景测算   /   蓝字参数可改，绿色为跨表引用。金额亿元，每股元。中值取适用方法的中位数，区间为方法差异，并非置信区间。',
'公司 情景 年度 归母净利 EPS 分红额 DPS 参考股息率% 估值下限 估值中值 估值上限 对参考价差% 估算市值'.split(' '),blank(13));
const b=sheet('预测基期','来源为 05 工作簿的利润表、估值财务基数、月度行情与估值、年度股东回报。财务截至 2026Q3，股价和股本采用所列交易日快照。金额亿元。',
'代码 公司 交易日 营收TTM 归母TTM 普通股权益 股本亿股 参考价元 增速中位% 分红率中位% PE中位 PB中位 股息率中位%'.split(' '),base);
b('D4:M7').setNumberFormat('#,##0.0000');
const a=sheet('情景参数','按公司、情景和年度独立调整蓝字。百分数填 5 表示 5%。分红率限 0 至 100，目标倍数和要求股息率须为正。修改后总览自动更新。',
'公司 情景 年度 营收同比% 归母净利率% 分红率% 目标PE倍 目标PB倍 要求股息率%'.split(' '),params);
a('D4:I39').format.font={color:'#165CCA',bold:true};
a('D4:I39').setNumberFormat('0.00');
const p=sheet('盈利与分红','收入逐年复合增长。亏损时不分红，年末普通股权益按归母净利润减分红滚动。股本固定，未模拟增发、回购及其他权益变动。金额亿元，每股元。',
'公司 情景 年度 营收 归母净利 EPS 分红额 DPS 留存收益增量 期末普通股权益 BVPS 参考股息率%'.split(' '),blank(12));
const v=sheet('合理估值','PE × EPS、PB × BVPS、DPS ÷ 要求股息率。对应基数非正时该方法留空。价格单位元，市值亿元。价差未折现，不含现金股息。',
'公司 情景 年度 PE法 PB法 股息法 最低价 中位价 最高价 参考价 价差% 估算市值'.split(' '),blank(12));
for(const s of [p,v,out]){
 s('D4:D39').setNumberFormat('#,##0.00;[Red](#,##0.00);0.00');
 s('A4:C39').format.font={color:'#117453'};
}
function write(s,i,formulas){
 s('A'+i+':'+abc[formulas.length-1]+i).formulas=[formulas.map(x=>'='+x)];
 formulas.forEach((f,j)=>{if(f.includes('!'))s(abc[j]+i).format.font={color:'#117453'}});
}
params.forEach((_,j)=>{
 const i=j+4,B=c=>"'预测基期'!"+c+(4+Math.floor(j/9)),T=c=>"'情景参数'!"+c+i,P=c=>"'盈利与分红'!"+c+i,V=c=>"'合理估值'!"+c+i;
 const ids=['A','B','C'].map(T),rev=j%3?'D'+(i-1):B('D'),eq=j%3?'J'+(i-1):B('F');
 write(p,i,[...ids,rev+'*(1+'+T('D')+'/100)','D'+i+'*'+T('E')+'/100','E'+i+'/'+B('G'),
 'MAX(0,E'+i+')*'+T('F')+'/100','G'+i+'/'+B('G'),'E'+i+'-G'+i,eq+'+I'+i,'J'+i+'/'+B('G'),'H'+i+'/'+B('H')+'*100']);
 const method=(x,y,op)=>'IF(AND('+P(x)+'>0,'+T(y)+'>0),'+P(x)+op+T(y)+',"")';
 const range='D'+i+':F'+i;
 write(v,i,[...ids,method('F','G','*'),method('K','H','*'),method('H','I','*100/'),
 ...['MIN','MEDIAN','MAX'].map(fn=>'IF(COUNT('+range+')>0,'+fn+'('+range+'),"")'),B('H'),
 'IF(ISNUMBER(H'+i+'),(H'+i+'/J'+i+'-1)*100,"")','IF(ISNUMBER(H'+i+'),H'+i+'*'+B('G')+',"")']);
 write(out,i,[...ids,...['E','F','G','H','L'].map(P),...['G','H','I','K','L'].map(V)]);
});
const notes=sheet('模型说明','05A   /   承接 05 历史数据。所有情景均为敏感性假设，不代表公司指引或投资建议。',['项目','建模口径'],[
 ['起点','2025 全年加 2026 前三季度减 2025 前三季度，作为 2026 全年的近似值。期初普通股权益取 2026 三季度末。'],
 ['基准盈利','2023–2025 年营收同比中位数限制在 ±5% 内，归母净利率沿用基期。以归母净利近似普通股盈利，未扣永续债利息。'],
 ['基准分红','取 2023–2025 年归属年度分红率中位数。按预测年度每股分红除以固定参考股价计算股息率，不预测实际派息日。'],
 ['基准估值','取 2022 年 1 月至 2026 年 12 月月度 PE、PB、滚动股息率各自的正值中位数。末月为月内快照。'],
 ['改善与承压','相对基准，营收增速、净利率、分红率分别增减 3、2、5 个百分点，PE 和 PB 增减 15%，要求股息率反向调整 0.5 个百分点。'],
 ['使用限制','三种方法均为对应年度的名义估值。现金分红未作融资或现金流约束，未考虑资本运作及资产重组。历史倍数可能不再适用。'],
 ['数据更新','在 05 工作簿复核源数据后重新生成基期和参数。看板构建读取已保存的 05A 输入，网页试算不会写回 Excel。']
],[20,104]);
notes('B4:B10').format.wrapText=true;notes('B4:B10').format.rowHeight=44;
await (await SpreadsheetFile.exportXlsx(w)).save('data/05A_财务与估值情景预测模型.xlsx');
