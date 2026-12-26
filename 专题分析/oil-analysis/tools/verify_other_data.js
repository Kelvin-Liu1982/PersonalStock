// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+" vs "+b);
const original=JSON.stringify(s);
const {model,stats,months,level}=r.other;
for(const [x,n] of [[0,0],[2.5,0],[2.5001,1],[2.999,1],[3,2],[4.999,2],[5,3]]){
  assert.equal(level(x),n);assert.equal(level(-x),n);
}
const a=model(),t=a.latest;
const preview=vm.runInNewContext("computeDerived(STATE,null)",context);
const live=model(preview);
assert.equal(JSON.stringify(live.rows),JSON.stringify(a.rows));
assert(live.scores.length>0);
for(const t of live.scores)assert.equal(t.v,preview.dims.other[preview.dates.indexOf(t.d)]);
const ref=require("./sample_checks"),oil=ref.oil(s);
const start=ref.month(a.end,-12),rows=a.rows.filter(t=>t.d>=start);
assert.deepEqual(Array.from(a.rows,t=>t.d),oil.map(t=>t.date));
const valid=oil.filter(t=>t.date>=start&&Number.isFinite(t.ret));
const events=xs=>xs.filter(t=>Math.abs(t.ret)>2.5+1e-10);
assert.equal(stats(rows).count,events(valid).length);
assert.equal(stats(rows).n,valid.length);
const recent=events(oil.slice(-20));
assert.equal(t.up,recent.filter(t=>t.ret>0).length);
assert.equal(t.down,recent.length-t.up);
assert.equal(t.alerts,recent.filter(t=>Math.abs(t.ret)>=3-1e-10).length);
assert.equal(t.extreme,recent.filter(t=>Math.abs(t.ret)>=5-1e-10).length);
near(t.freq,recent.length*5);
near(a.score.v,s.risk.dims.other.score);
const ms=months(rows,start,a.end);
assert.equal(ms.reduce((sum,m)=>sum+m.n,0),valid.length);
for(const m of ms){
  const days=valid.filter(t=>t.date.startsWith(m.d));
  assert.equal(m.n,days.length);assert.equal(m.count,events(days).length);
  assert.equal(m.partial,m.from.slice(-2)!=="01"||ref.shift(m.to,1).startsWith(m.d));
}
assert.equal(a.rows[19].rv20,undefined);
assert.equal(a.rows[19].n,19);
assert(Number.isFinite(a.rows[20].rv20));
assert.equal(model({...s,geoObservations:{brent:[]}}).rows.length,0);
const b=structuredClone(s);
const idx=b.dates.indexOf(t.d);
b.brent[idx]=null;
assert.equal(model(b).latest.ret,null);
assert.equal(model(b).latest.rv20,undefined);
b.brent[idx]=a.rows.at(-2).p;
assert.equal(model(b).latest.ret,0);
assert.equal(JSON.stringify(s),original);
console.log("PASS native sessions, thresholds, RV, partial months, missing and zero returns, offline/live parity");
for(const x of a.events)for(const n of [1,3,5,10,20]){
  const next=oil[x.i+n],value=r.other.forward(a,x,n);
  if(next)near(value,ref.pct(next.p,oil[x.i].p));else assert.equal(value,undefined);
}
const prior=oil.slice(-21,-1).map(x=>x.ret),m=ref.mean(prior);
near(t.z,(t.ret-m)/Math.sqrt(ref.mean(prior.map(x=>(x-m)**2))));
for(const [i,x] of a.rows.entries()){
  if(x.n===20&&Number.isFinite(x.positive))near(x.positive+x.negative,100);
  for(const n of [5,20,60,120]){
    if(i<n)continue;
    const xs=a.rows.slice(i-n+1,i+1).map(t=>t.ret);
    if(!xs.every(Number.isFinite))continue;
    const sum=xs.reduce((a,b)=>a+b);
    const sq=xs.reduce((a,b)=>a+b*b,0);
    near(x["rv"+n],Math.sqrt(Math.max(0,sq/n-(sum/n)**2)*252));
    near(x["freq"+n],xs.filter(v=>Math.abs(v)>2.5).length*100/n);
  }
}
for(const t of a.scores)assert.equal(t.v,s.dims.other[s.dates.indexOf(t.d)]);
console.log("PASS event horizons, prior-only Z, frequencies, dispersion, contributions, daily scoring");
