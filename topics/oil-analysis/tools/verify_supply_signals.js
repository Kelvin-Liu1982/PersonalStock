// Offline checks of production signals and guards. No price-return evaluation.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const {s,r}=vm.runInNewContext(source+"\n;({s:STATE,r:Research})",{
  console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}
});
const study=r.supplyStudy,near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+" vs "+b);
const original=JSON.stringify(s);
const {items,stocks}=study.model(s),{world:w,doc,us,opec}=items;
const i=s.steoMonths.indexOf(w.date),v=s.steoWorldMonthly;
assert.equal(i,s.steoForecastIndex-1);
function sd(list){
  const m=list.reduce((a,b)=>a+b)/list.length;
  return Math.sqrt(list.reduce((a,b)=>a+(b-m)**2,0)/(list.length-1));
}
const factor=n=>{
  const diffs=[];
  for(let j=Math.max(n,i-60);j<i;j++)diffs.push(v[j]-v[j-n]);
  return Math.min(3,Math.max(-3,(v[i]-v[i-n])/sd(diffs)));
};
near(w.score,-(0.4*factor(1)+0.4*factor(3)+0.2*factor(12)));
for(const f of w.forecast)if(i+f.n<v.length)near(f.v,v[i+f.n]-v[i]);
near(w.change,items.other.change+doc.change+opec.change);
const {offset}=require("./report_checks"),ref=require("./sample_checks");
ref.near(us.excess,ref.seasonal(s,"prod").excess);
ref.near(stocks[0].excess,ref.seasonal(s,"total").excess);
near(doc.ru.change+doc.ru.rest,doc.change);
for(const [item,group] of [[opec,s.steoOpecMembers],[doc,s.steoDocMembers]]){
  const changes=Object.values(group).map(a=>[a[i],a[i-1]].every(Number.isFinite)?a[i]-a[i-1]:null);
  if(changes.includes(null)){assert.equal(item.b,null);continue}
  const cuts=changes.filter(v=>v< -1e-8),increases=changes.filter(v=>v>1e-8);
  assert.equal(item.b.up,increases.length);assert.equal(item.b.down,cuts.length);
  assert.equal(item.b.flat,changes.length-cuts.length-increases.length);
  const leader=Math.min(...cuts);
  ref.near(item.b.share,cuts.length&&item.change< -1e-8?leader*100/item.change:null);
  ref.near(item.b.concentration,cuts.length?leader*100/cuts.reduce((a,b)=>a+b):null);
}
assert.equal(w.signal.label,study.grade(w.score).label);
const totals=new Map(s.oecdMonths.map((m,i)=>[m,s.oecdTotal[i]]));
const date=s.oecdMonths.findLast(m=>m<=s.kpis.latest_date.slice(0,7)&&Number.isFinite(totals.get(m)));
const change=m=>{
  const a=totals.get(m),b=totals.get(offset(m,-1));
  return [a,b].every(Number.isFinite)?a-b:null;
};
const sample=[1,2,3,4,5].map(y=>change(offset(date,-12*y))).filter(Number.isFinite);
const reported=s.oecdReportedChanges?.[date]?.oecdTotal??change(date);
assert.equal(stocks[1].date,date);assert.equal(stocks[1].n,sample.length);
ref.near(stocks[1].excess,reported!=null&&sample.length>=3?reported-ref.mean(sample):null);
const copy=()=>JSON.parse(original);
const altered=copy();
altered.steoOpecMonthly[i]+=20;
altered.eiaWeekly.prod.fill(10);
altered.steoWorldMonthly.fill(1000,i+1);
const changed=study.model(altered);
near(changed.items.world.score,w.score);
assert.equal(changed.items.us.signal.side,null);
const missing=copy();
missing.steoWorldMonthly[i+3]=null;
missing.steoOpecMembers["沙特"][i]=null;
missing.steoWorldMonthly[i-1]=null;
missing.oecdMonths=[];missing.eiaWeekly={};
const partial=study.model(missing);
assert.equal(partial.items.world.signal.side,null);
assert.equal(partial.items.world.forecast[0].side,null);
assert.equal(partial.items.opec.b,null);
assert.equal(partial.items.us,null);
assert(!/undefined|NaN|Infinity/.test(study.attributionPanel(partial)));
assert.equal(study.assess("world",s,s.steoMonths[5]).signal.side,null);
const zero=study.breadth({A:[1,1],B:[2,3]},1,0,1);
assert.equal(zero.share,null);assert.equal(zero.concentration,null);
const mixed=study.breadth({A:[10,7],B:[5,7]},1,0,-1);
near(mixed.share,300);near(mixed.concentration,100);
for(const [z,label] of [[-1,"明显偏空"],[-0.3,"偏空"],[0,"中性"],[0.3,"偏多"],[1,"明显偏多"],[null,"暂不判断"]])
  assert.equal(study.grade(z).label,label);
const combos=new Set();
for(const a of [-1,0,1])for(const b of [-1,0,1])combos.add(study.outlook(a,b));
assert.equal(combos.size,9);
assert.equal(study.outlook(null,1),"暂不判断");
assert.equal(study.outlook(1,-1),"短多中空");
const fake={world:{...w,change:-3,sigma:1,signal:{side:1},forecast:[{n:3,side:-1}]},
  us:{...us,change:3,sigma:1},doc:{...doc,change:1,sigma:1},
  opec:{...opec,change:-1,sigma:1,b:{cuts:1,concentration:80,min:{name:"A"}}},other:items.other};
const alerts=study.alerts(fake,stocks,ref.month(s.kpis.latest_date,12)).join(" ");
for(const term of ["全球月度减产","美国周产量异常","集中于","方向分化","方向相反","滞后"])assert(alerts.includes(term),term);
assert.equal(JSON.stringify(s),original);
console.log("PASS supply direction, member attribution, forecasts, inventory, all 9 outlook cases, alerts, missing data, state isolation");
