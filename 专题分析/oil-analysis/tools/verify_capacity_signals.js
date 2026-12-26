// Offline checks of capacity and rig signals and guards. No price-return evaluation.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const {s,r}=vm.runInNewContext(source+"\n;({s:STATE,r:Research})",{
  console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}
});
const original=JSON.stringify(s),c=r.capacity;
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-7,a+" vs "+b);
const scenario=(values,ref="2026-03")=>({
  opecSpareMonths:values.map((_,i)=>"2026-"+String(i+1).padStart(2,"0")),
  opecSpare:values,kpis:{latest_date:ref+"-15"},steoForecastStart:"2026-03",
  sessions:{brent:[0]}
});
for(const [v,label] of [[0,"缓冲极低"],[1,"缓冲偏低"],[2,"缓冲正常"],[4,"缓冲充裕"],[null,"暂无数据"]])
  assert.equal(c.riskLabel(v),label);
const a=c.buffer(scenario([1.7,0,0,0,0.6,2,2.3]));
assert.equal(a.low,3);assert.equal(a.critical,2);assert.equal(a.zero,2);assert.equal(a.projected,1);
assert.equal(a.positive.months,2);assert.equal(a.normal.months,3);
assert.equal(a.score,null);
assert.equal(c.buffer({...scenario([1,0,0]),risk:{dims:{supply:{items:[
  {id:"spare",used:true,score:80,effectiveWeight:6.25}]}}}}).score,5);
assert.equal(a.outlook[0].value,2);
assert.equal(a.outlook[1].value,null);
assert.equal(c.buffer(scenario([0,null,0])).low,1);
assert.equal(c.buffer(scenario([0,0,0,null,2])).normal.text,"数据有缺口");
assert.equal(c.buffer(scenario([0,0,0,0,1.99])).normal.text,"预测期内未达到");
assert.equal(c.buffer(scenario([0,0,2])).normal.months,0);
assert.equal(c.buffer(scenario([null,null,null,4])),null);
assert(c.buffer(scenario([1,1,null])).stale);
assert(c.buffer(scenario([2,2,0])).warnings.some(t=>t.includes("单月")));
for(const [v,label] of [[null,"暂不判断"],[-1,"显著收缩"],[-0.3,"温和收缩"],[0,"基本稳定"],[0.3,"温和扩张"],[1,"显著扩张"]])
  assert.equal(c.rigGrade(v),label);
const model=c.synthesis(s),d=c.rigData(s);
const oil=d.series("oil",d.countries,"all"),m=d.d.months.at(-1);
const vals=Array.from(oil.values()),last=vals.at(-1);
function scaled(n){
  const changes=vals.slice(n,-1).map((v,i)=>v-vals[i]).slice(-60);
  const avg=changes.reduce((x,y)=>x+y)/changes.length;
  const sd=Math.sqrt(changes.reduce((sum,v)=>sum+(v-avg)**2,0)/(changes.length-1));
  return Math.min(3,Math.max(-3,(last-vals.at(-n-1))/sd));
}
near(model.rig.index,0.4*scaled(3)+0.3*scaled(6)+0.2*scaled(12)+0.1*scaled(1));
const gap=new Map(oil);gap.delete(d.d.months.at(-2));
assert.equal(c.momentum(gap,m).index,null);
assert.equal(c.momentum(oil,"2024-12").index,null);
const flat=new Map([...oil].map(([k])=>[k,100]));
assert.equal(c.momentum(flat,m).index,null);
const future=new Map(oil);future.set(require("./report_checks").offset(m,1),200000);
near(c.momentum(future,m).index,model.rig.index);
const spike=new Map(oil);spike.set(m,100000);
assert(c.momentum(spike,m).warnings.some(w=>w.includes("单月")));
const {offset}=require("./report_checks");
const rawOil=new Map(d.d.months.map((m,i)=>[m,d.d.countries.reduce((a,c)=>a+(c.values[i]?.[0]??0),0)]));
near(model.rigValue,rawOil.get(m));
for(const part of model.rig.parts)near(part.v,rawOil.get(m)-rawOil.get(offset(m,-part.n)));
assert.equal(model.rig.label,c.rigGrade(model.rig.index));
const cap=model.cap,levels=new Map(s.opecSpareMonths.map((m,i)=>[m,s.opecSpare[i]]));
let count=0;
while(levels.get(offset(cap.ref,-count))===0)count++;
assert.equal(cap.zero,count);
for(const [key,met] of [["positive",x=>x>0],["normal",x=>x>=2]]){
  let n=0;
  while(Number.isFinite(levels.get(offset(cap.ref,n)))&&!met(levels.get(offset(cap.ref,n))))n++;
  const reached=met(levels.get(offset(cap.ref,n)));
  assert.equal(cap[key].months,reached?n:undefined);
  assert.equal(cap[key].date,reached&&n?offset(cap.ref,n):undefined);
}
const missing={...s,rigDetail:null,opecSpare:[],opecSpareMonths:[]};
assert.equal(c.synthesis(missing).long,"待确认");
const old=c.synthesis({...s,kpis:{...s.kpis,latest_date:require("./sample_checks").month(s.kpis.latest_date,48)}});
assert.equal(old.medium,"暂不判断");assert.equal(old.short,"周库存待确认");assert.equal(old.long,"待确认");
assert.equal(JSON.stringify(s),original);
console.log("PASS capacity thresholds, streaks, recovery, momentum, anomaly guards, stale data, score and state isolation");
