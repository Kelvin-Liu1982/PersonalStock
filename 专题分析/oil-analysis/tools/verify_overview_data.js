// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const before=JSON.stringify(s),O=r.overviewData,a=O.model(),near=(v,w)=>assert(Math.abs(v-w)<1e-6,v+" vs "+w);
const end=s.kpis.latest_date,monthStart=vm.runInNewContext("monthStart",context);
const spot=new Set(s.geoObservations.wti);
const calendars={...s.geoObservations,spread_bw:s.geoObservations.brent.filter(d=>spot.has(d))};
for(const key of ["brent","wti","spread_bw","ovx"]){
 const dates=Array.from(calendars[key]).filter(d=>d>=s.dates[0]&&d<=end);
 assert.deepEqual(Array.from(a.rows[key],t=>t.d),dates,key);
 const cutoff=monthStart(dates.at(-1),36);
 assert.equal(O.history(key,36,a).n,dates.slice(0,-1).filter(d=>d>=cutoff).length);
 for(const m of [1,12]){
   const base=dates.findLast(d=>d<=monthStart(dates.at(-1),m));
   const series=O.windowOf(a,key,m);
   assert.equal(series[0].d,base??dates[0]);
   if(!base){assert.equal(O.move(a,key,m,true),null);continue}
   const first=s[key][s.dates.indexOf(base)],last=s[key][s.dates.indexOf(dates.at(-1))];
   near(O.move(a,key,m,true),["brent","wti"].includes(key)?100*(last/first-1):last-first);
 }
}
assert.equal(a.rows.dxy.at(-1).d,Object.keys(s.macroNative.dxy.values).sort().findLast(d=>d<=end&&Number.isFinite(s.macroNative.dxy.values[d])));
near(a.rows.vol20.at(-1).v,r.other.model().latest.rv20);
assert.equal(a.rows.vol20.length,a.rows.brent.length-20);
for(const n of [1,5,20,60]){
 const rows=O.drivers(a,n);
 near(rows.reduce((z,x)=>z+x.points,0),a.risk.at(-1).v);
 near(rows.reduce((z,x)=>z+x.impact,0),a.risk.at(-1).v-a.risk.at(-1-n).v);
}
const old=O.model({...s,geoObservations:{},meta:{calendarApprox:true},macroNative:{}});
assert.equal(old.rows.brent.length,0);
assert.equal(O.history("vol20",12,old),null);
const fresh=O.model(vm.runInNewContext("computeDerived(STATE,null)",context));
for(const k of ["brent","wti","spread_bw","vol20","dxy","ovx"])assert.equal(JSON.stringify(a.rows[k]),JSON.stringify(fresh.rows[k]));
assert.equal(JSON.stringify(s),before);
console.log("PASS native series, 1M/1Y baselines, ranks, full RV, weighted changes, legacy and live");
