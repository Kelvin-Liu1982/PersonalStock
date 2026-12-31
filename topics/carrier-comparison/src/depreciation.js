// 港股固定资产附注，百万元。charge 含电信未拆分的减值。null 表示没有相应变更金额。
const networkHK={
 '00941.HK':{gross:[2095895,2158237],net:[610581,604336],charge:[136383,134021],newCost:125680+3649,relief:19069,months:12,profit23:131766},
 '00728.HK':{gross:[931584,950225],net:[378414,366585],charge:[70414,73074],newCost:65052+147,relief:null,months:null,profit23:30446},
 '00762.HK':{gross:[885060,915722],net:[271657,267993],charge:[52551,49986],newCost:46732+338,relief:1180,months:3,profit23:18726}
};
function networkCase(d,life,remaining,residual,clean){
 const n=networkHK[d.ticker], [a,b]=earningsHK[d.ticker];
 const base=annualQuality(d,1,clean?1:0,clean,false);
 const mean=arr=>(arr[0]+arr[1])/200;
 const book=mean(n.net),gross=mean(n.gross),pool=book-gross*residual/100;
 const charge=n.charge[1]/100,years=life*remaining/100;
 const uniform=pool/years,delta=charge-uniform,after=1-b.tax/b.pbt;
 const profit=base.profit+delta*after,margin=profit*10000/b.sales;
 const profit24=(a.pbt-a.tax-a.nci)/100;
 const released=n.relief==null?null:n.relief/100*(1-a.tax/a.pbt);
 const runRate=released==null?null:n.relief/100*12/n.months;
 return {book,gross,pool,charge,years,uniform,delta,profit,margin,base:base.profit,
   paid:profit>0?100*d.div25/profit:null,breakEven:pool/(charge+(base.profit-d.div25)/after),
   profit24,released,old24:released==null?null:profit24-released,
   runRate,carry:runRate==null?null:runRate*after,
   newSaving:n.newCost/100*(1-residual/100)*(1/7-1/10)*after,
   cash:d.b.net/d.div25};
}
function initNetwork(data,matrix,signedPct){
 let life=10;
 const remain=$('#netRemain'),res=$('#netResidual'),clean=$('#netClean');
 const num=(d,k,i)=>networkHK[d.ticker][k][i]/100;
 const years=x=>money(x)+' 年';
 function render(){
   tabs($('#netLife'),['7 年','8 年','9 年','10 年'],life-7,i=>{life=7+i;render()});
   const calc=(d,l)=>networkCase(d,l,+remain.value,+res.value,clean.checked);
   for(const d of data)d.dep=calc(d,life);
   $('#netRead').textContent='统一 '+life+' 年，假设平均剩余 '+money(life*remain.value/100)+' 年。'+
     data.map((d,i)=>['移动','电信','联通'][i]+'利润'+(d.dep.profit>=d.div25?'高于':'低于')+'年度股息 '+money(Math.abs(d.dep.profit-d.div25))+' 亿').join('，')+'。';
   matrix('#netResults',[
     ['起点归属利润',d=>d.dep.base],
     ['网络设备年均净值',d=>d.dep.book],
     ['报表设备折旧等',d=>d.dep.charge],
     ['统一后设备折旧',d=>d.dep.uniform],
     ['税前利润变动',d=>d.dep.delta,signed],
     ['税后利润变动',d=>d.dep.profit-d.dep.base,signed],
     ['*情景归属利润',d=>d.dep.profit],
     ['情景归属利润率',d=>d.dep.margin,pct],
     ['2025 年度股息约',d=>d.div25],
     ['*维持股息所需派息率',d=>d.dep.paid,x=>x==null?'亏损':pct(x)],
     ['利润覆盖股息所需最短剩余期',d=>d.dep.breakEven,years],
     ['扣租赁后现金覆盖',d=>d.dep.cash,x=>money(x)+' ×'],
     ['*分红后现金余缺',d=>d.b.net-d.div25,signed]
   ]);
   matrix('#netRange',[
     ...[7,8,9,10].map(l=>[(l===life?'*':'')+l+' 年 · 归属利润',d=>calc(d,l).profit]),
     ['新增设备 7 改 10 年 · 全年税后增益',d=>d.dep.newSaving]
   ]);
 }
 remain.onchange=res.onchange=clean.onchange=render;
 $('#netReset').onclick=()=>{life=10;remain.value='50';res.value='0';clean.checked=false;render()};
 render();
 matrix('#netHistory',[
   ['2023 归属利润',d=>networkHK[d.ticker].profit23/100],
   ['2024 归属利润',d=>d.dep.profit24],
   ['*2024 披露少提折旧',d=>networkHK[d.ticker].relief==null?null:networkHK[d.ticker].relief/100],
   ['估算税后增益',d=>d.dep.released],
   ['占当年利润增量',d=>ratio(d.dep.released,d.dep.profit24-networkHK[d.ticker].profit23/100),pct],
   ['沿用原年限的 2024 利润',d=>d.dep.old24],
   ['沿用原年限的利润同比',d=>d.dep.old24==null?null:ratio(d.dep.old24-networkHK[d.ticker].profit23/100,networkHK[d.ticker].profit23/100),signedPct],
   ['2025 等月均节省假设 · 税前',d=>d.dep.runRate],
   ['同一假设 · 税后',d=>d.dep.carry],
   ['同一假设 · 撤回节省后利润',d=>d.dep.carry==null?null:d.profit25-d.dep.carry]
 ]);
 matrix('#netAssets',[
   ['2024 设备折旧等',d=>num(d,'charge',0)],
   ['2025 设备折旧等',d=>num(d,'charge',1)],
   ['*设备费用同比变化',d=>num(d,'charge',1)-num(d,'charge',0),signed],
   ['其余折旧摊销同比变化',d=>{const [a,b]=earningsHK[d.ticker];return (b.da-a.da)/100-num(d,'charge',1)+num(d,'charge',0)},signed],
   ['年初设备原值',d=>num(d,'gross',0)],['年末设备原值',d=>num(d,'gross',1)],
   ['年初设备净值',d=>num(d,'net',0)],['年末设备净值',d=>num(d,'net',1)],
   ['年末净值 / 原值',d=>ratio(num(d,'net',1),num(d,'gross',1)),pct],
   ['2025 直接新增及转固',d=>networkHK[d.ticker].newCost/100],
   ['平均净值 / 当年设备费用',d=>d.dep.book/d.dep.charge,years]
 ]);
}
