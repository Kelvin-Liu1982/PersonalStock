// 2021–2023 经营净现金、购建付款、租赁付款（亿元）。2024–25 接 annual.json。
const hkValues={
 '00941.HK':{name:'移动',price:79.20,shares:216.83696323,exit:6,old:[[3147.64,2073.11,285.02],[2807.50,1895.88,289.25],[3037.80,1812.63,250.06]]},
 '00728.HK':{name:'电信',price:4.53,shares:915.07138699,exit:6.5,old:[[1375.33,848.48,140.35],[1364.32,897.05,158.97],[1375.08,898.66,146.47]]},
 '00762.HK':{name:'联通',price:5.18,shares:305.98,exit:7.5,old:[[1106.36,720.47,127.27],[1005.37,724.70,133.73],[1023.91,793.75,121.03]]}
};
const returnCases=[['悲观',-3,1,-15],['中性',1,0,0],['乐观',4,-1,10]];
function investorCash(d,w,reserve){
 const series=d.live.series;
 const net=series.map(([o,c,l])=>o-c-l);
 const avg=k=>series.reduce((s,row)=>s+row[k],0)/5;
 const mean=avg(0)-avg(1)-avg(2);
 const fcf=mean*(1-w)+w*d.live.fcf;
 const trailing=d.live.trailing;
 const adj=annualQuality(d,1,1,true,false).profit;
 const earn=Math.min(adj,trailing);
 return {net,mean,fcf,earn,adj,trailing,avg,cap:earn*d.live.rate/100,cash:fcf*(1-reserve)};
}
function valueHK(base,h,price,fx,n,target,[,growth,spread,shock],exit){
 const cash=base.cash*(1+shock/100),cap=base.cap*(1+shock/100);
 const div=Math.max(0,Math.min(cap,cash)),dps=div/h.shares/fx;
 const g=1+growth/100,y=(exit+spread)/100;
 const coupons=Array.from({length:n},(_,i)=>dps*g**i);
 const terminal=dps*g**n/y;
 const total=coupons.reduce((s,c)=>s+c,0);
 const pv=r=>coupons.reduce((s,c,i)=>s+c/(1+r)**(i+1),0)+terminal/(1+r)**n;
 let lo=-.999999,hi=1;
 while(pv(hi)>price)hi*=2;
 for(let i=0;i<70;i++){const mid=(hi+lo)/2;if(pv(mid)>price)lo=mid;else hi=mid}
 return {div,dps,total,terminal,yield:100*dps/price,irr:div>0?100*(lo+hi)/2:-100,
   limit:pv(target/100),pv,driver:cash<cap?'现金':'利润',ret:100*((total+terminal)/price-1)};
}
function initValuation(data,matrix,signedPct){
 const form=$('#valueForm'),field=id=>form.elements.namedItem(id);
 const val=id=>Number(field(id).value);
 const per=x=>x.toFixed(3);
 let period=5,scenario=1;
 function render(){
   tabs($('#vPeriod'),['3 年','4 年','5 年'],period-3,i=>{period=i+3;render()});
   tabs($('#vScenario'),returnCases.map(x=>x[0]),scenario,i=>{scenario=i;render()});
   const valid=form.checkValidity();
   $('#vCards').parentElement.hidden=!valid;
   $('#vError').hidden=valid;$('#vOutput').hidden=!valid;
   if(!valid){
     $('#overviewLive').textContent='估值参数不完整，请在估值与回报中更正。';
     return;
   }
   $('#vCards').replaceChildren();
   const fx=val('fx'),target=val('target');
   data.forEach((d,i)=>{
     const h={...hkValues[d.ticker],shares:d.live.count},price=val('price'+i),exit=val('exit'+i);
     const b=investorCash(d,val('recent')/100,val('reserve')/100);
     const calc=(s,n)=>valueHK(b,h,price,fx,n,target,returnCases[s],exit);
     const v=calc(scenario,period);
     d.v={...v,b,calc,price,exit,h};
   });
   const [label,g,spread,shock]=returnCases[scenario];
   comparisons.valuation(data,period,label,target);
   drawOverview(data,period,label,target);
   $('#vStatus').textContent=label+'假设 · '+(shock?'首年可派额调整 '+signedPct(shock)+'，':'')+'其后股息年增长 '+signedPct(g)+'，退出股息率 '+data.map(d=>d.v.h.name+' '+pct(d.v.exit+spread)).join('、')+'。';
   $('#vReason').textContent='分红约束看两项上限中更低的一项。'+data.map(({v})=>v.h.name+'按现金可派 '+money(v.b.cash)+' 亿，按利润可派 '+money(v.b.cap)+' 亿').join('。')+'。以上为情景调整前的人民币金额。';
   matrix('#vMain',[
    ['正常化现金 FCF（亿元）',d=>d.v.b.fcf],
    ['每股 FCF（港元）',d=>d.v.b.fcf/d.v.h.shares/fx,per],
    ['FCF 收益率',d=>ratio(d.v.b.fcf,d.v.price*fx*d.v.h.shares),pct],
    ['保守盈利市盈率（倍）',d=>d.v.price*fx*d.v.h.shares/d.v.b.earn],
    ['分红约束',d=>d.v.driver,String],
    ['首年可持续股息（港元/股）',d=>d.v.dps,per],
    ['*首年可持续股息率',d=>d.v.yield,pct],
    ['持有期累计股息（港元/股）',d=>d.v.total,per],
    ['退出股息率',d=>d.v.exit+spread,pct],
    ['期末售价（港元/股）',d=>d.v.terminal,per],
    ['累计总回报（不再投）',d=>d.v.ret,signedPct],
    ['*年化回报 IRR',d=>d.v.irr,signedPct],
    ...[...new Set([6,8,10,target])].sort((a,b)=>a-b).map(r=>[(r===target?'*':'')+r+'% 买入上限（港元）',d=>d.v.pv(r/100),per])
   ]);
   matrix('#vCases',returnCases.flatMap(([label],s)=>[3,5].map(n=>[(scenario===s?'*':'')+label+' · '+n+' 年',d=>d.v.calc(s,n),v=>pct(v.irr)+' / '+per(v.limit)])));
   matrix('#vCash',[
     ...Array.from({length:5},(_,i)=>[rolling.end-4+i+' 年 FCF',d=>d.v.b.net[i]]),
     ...['经营现金流','购建付款','租赁付款'].map((k,i)=>['五年平均'+k,d=>d.v.b.avg(i)]),
     ['五年平均 FCF',d=>d.v.b.mean],
     [rolling.cash+' 近一年 FCF',d=>d.live.fcf],
     ['*正常化 FCF',d=>d.v.b.fcf],
     ['扣预留后现金上限',d=>d.v.b.cash],
     ['2025 调整后利润',d=>d.v.b.adj],
     [rolling.profit+' 近一年利润',d=>d.v.b.trailing],
     [rolling.payout+' 派息率',d=>d.live.rate,pct],
     ['盈利对应分红上限',d=>d.v.b.cap],
     [rolling.div+' 股息约',d=>d.live.dividend],
     ['*情景首年可派总额',d=>d.v.div],
     [rolling.shares+' 总股本（亿股）',d=>d.v.h.shares,per]
   ]);
   $('#vCases tr th').textContent='年化 / 上限港元';
   $('#vMain tr th').textContent='所选情景';
 }
 form.oninput=render;
 form.onsubmit=e=>e.preventDefault();
 $('#vReset').onclick=()=>{form.reset();period=5;scenario=1;render()};
 render();
}

// 总览只跟随估值参数。历史行独立复算，避免把局部压力测试当成基准数据。
function drawOverview(data,period,label,target){
 const node=$('#overviewLive');
 const qualified=data.filter(d=>d.v.limit>=d.v.price).map(d=>d.v.h.name);
 const status=qualified.length?qualified.join('、')+'达到目标':'三家均未达到目标';
 const values=data.map(d=>d.v.irr).sort((a,b)=>b-a);
 const gap=values[0]-values[1];
 const headline=el('p',null,'overviewStatus');
 headline.append(el('b',status), '　'+label+'情景 · 持有 '+period+' 年 · 目标年化 '+pct(target)+'。年化回报前两名相差 '+money(gap)+' 个百分点。');
 const rows=[
   ['输入价（港元）',d=>d.v.price,x=>x.toFixed(3)],
   ['买入上限（港元）',d=>d.v.limit,x=>x.toFixed(3)],
   ['年化回报',d=>d.v.irr,pct,true],
   ['悲观年化回报',d=>d.v.calc(0,period).irr,pct],
   ['首年可持续股息率',d=>d.v.yield,pct,true],
   ['分红受限于',d=>d.v.driver,String],
   ['近一年现金覆盖',d=>d.live.cover,x=>money(x)+' 倍',true],
   ['调整后归属利润率',d=>annualQuality(d,1,1,true,false).netMargin,pct,true]
 ];
 const wrap=table([['比较维度',...data.map(d=>d.c.name)],...rows.map(([title,get,fmt])=>[title,...data.map(d=>fmt(get(d)))])]);
 rows.forEach(([,get,fmt,mark],i)=>{
   if(!mark)return;
   const best=fmt(Math.max(...data.map(get)));
   const cells=wrap.querySelectorAll('tr')[i+1].querySelectorAll('td');
   if([...cells].every(td=>td.textContent===best))return;
   for(const td of cells)if(td.textContent===best)td.className='metricHigh';
 });
 const detail=el('details');
 detail.open=!!node.querySelector('details[open]');
 detail.append(el('summary','查看八项指标及单项最高值'),wrap,el('p','加粗底色标出单项最高值。股息率高也可能反映风险。前六行跟随估值设置，初始股价取 2026-12-28 收盘。现金覆盖为截至 '+rolling.cash+' 的近一年扣租赁后自由现金流除以 '+rolling.div+' 股息，利润率按 2025 年默认调整口径。','note'));
 node.replaceChildren(headline,carrierVisuals.overview(data,target),detail);
}
