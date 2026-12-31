// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const S=r.overviewSignals, end="2026-12-15";
const row=(id,side,date="2026-12-11")=>({id,side,date,label:side>0?"偏多":side<0?"偏空":"中性"});
const crude=row("crude",1), gas=row("gas",1);
const run=(...rows)=>S.evaluate(rows,end),short=(...rows)=>run(...rows).horizons[0];
for(const [i,[left,right]] of [["crude","gas"],["production","china"],["rig","lead"]].entries()){
 const d=i?"2026-11":crude.date;
 for(const x of [-1,0,1])for(const y of [-1,0,1]){
  const h=run(row(left,x,d),row(right,y,d)).horizons[i];
  assert.equal(h.side,x*y<0?null:x||y);
  if(x*y<0)assert.equal(h.label,"多空分化");
 }
}
const noise=["macro","other","geo","corr","forecast","buffer","unknown"].map(id=>row(id,-1));
const dup=run(...Array(50).fill(crude),gas,...noise);
assert.equal(dup.groups[0].length,2);
assert.equal(dup.horizons[0].side,1);
assert.equal(short(crude,gas,row("crude",-1)).inputs[0].problem,"同源冲突");
assert.equal(short(crude,gas,{...gas,inputs:["2026-11-01"]}).side,null);
assert.equal(short(crude,{...gas,label:"方向待确认",side:0}).label,"待确认");
assert.equal(short(crude,row("gas",1,"2026-12-04")).label,"待确认");
assert.equal(run(crude,gas,row("production",-1,"2026-10"),row("china",-1,"2026-10")).conflicts.length,1);
for(const [d,issue] of [["2026-12-01",""],["2026-11-30","已过期"],["2026-12-16","未来期"],["2026-11-31","缺期"]]){
 assert.equal(run(row("crude",1,d)).entries.crude.problem,issue);
}
assert.equal(run(row("production",1,"2026-09")).entries.production.problem,"已过期");
assert.equal(run({...gas,inputs:[gas.date,"2026-11-01"]}).entries.gas.problem,"已过期");
const lead={...row("lead",1,"2026-11 / 2026-10"),inputs:["2026-11","2026-10"]};
assert.equal(run(lead).entries.lead.side,1);
assert.equal(run({...lead,date:"2026-11 / 2026-08",inputs:["2026-11","2026-08"]}).entries.lead.problem,"已过期");
assert.equal(short(crude).side,null);
assert(run().horizons.every(h=>h.label==="数据不足"));
const before=JSON.stringify(s),a=r.homeReport(s);
assert.equal(JSON.stringify(s),before);
assert.equal(new Set(a.groups.flat().map(t=>t.id)).size,6);
assert.equal(new Set(a.watch.map(t=>t[0])).size,a.watch.length);
const old=r.homeReport({...s,kpis:{...s.kpis,latest_date:require("../src/score/governance").shift(s.kpis.latest_date,366)}});
assert(old.horizons.every(h=>h.side===null));
assert.equal(old.risk.diff,null);
const empty=r.homeReport({...s,eiaWeekly:{},eiaDates:[],geoObservations:{},meta:{calendarApprox:true},macroNative:{},ieaOmrMonths:[],eiaSteoPriceMonths:[]});
assert.equal(empty.horizons[0].side,null);
assert.equal(empty.risk.value,a.risk.value);
const sparse={...s};
for(const k in sparse)if(Array.isArray(sparse[k])&&k!=="dates")sparse[k]=[];
assert(r.homeReport(sparse).horizons.every(h=>h.side===null));
console.log("PASS direction matrix, deduplication, conflicts, expiry, missing data, isolation");
