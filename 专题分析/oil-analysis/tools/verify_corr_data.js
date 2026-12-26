// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+" vs "+b);
const ref=require("./sample_checks"),c=r.corrStats,db=c.source(s),a=r.macro.model(),start=ref.month(db.end,-12);
const live=vm.runInNewContext('computeDerived(STATE,null)',context);
live.kpis.latest_date=live.dates.at(-1);
const fresh=c.source(live);
for(const key of c.keys)assert.equal(JSON.stringify([...fresh.maps[key]]),JSON.stringify([...db.maps[key]]),key);
for(const mode of Object.keys(c.modes)){
  let common;
  for(let i=0;i<c.keys.length;i++)for(let j=0;j<i;j++){
    const y=c.keys[i],x=c.keys[j],p=c.pair(db,y,x,mode).points,q=c.pair(db,x,y,mode).points;
    assert.equal(p.length,q.length);
    assert(p.every((t,k)=>t.date===q[k].date&&t.x===q[k].y&&t.y===q[k].x&&Number.isFinite(t.x)&&Number.isFinite(t.y)));
    const dates=c.pair(db,y,x,mode,true).points.map(t=>t.date).join();
    if(common===undefined)common=dates;
    assert.equal(dates,common);
    if(mode==="weekly")assert(p.every(t=>new Date(t.date).getUTCDay()!==6));
  }
}
for(const key of c.factors){
  const points=c.pair(db,"brent",key,"daily").points;
  const rows=a.links[key];
  assert.equal(c.estimate(points.filter(t=>t.date>=start)).r,c.estimate(rows.filter(t=>t.d>=start&&Number.isFinite(t.x)&&Number.isFinite(t.y))).r);
  for(const n of [20,60]){
    const rolling=c.roll(points,n);
    const expected=new Map(rolling.map(t=>[t.date,t.r]));
    for(const t of rows)assert.equal(t["c"+n],expected.get(t.d)??null);
  }
}
const sample=(n,mode)=>Array.from({length:n},(_,i)=>({x:i%5,y:i+1}));
assert.equal(c.estimate(sample(19)).r,null);
assert.equal(c.estimate(sample(12),"weekly").r,null);
assert(Number.isFinite(c.estimate(sample(13),"weekly").r));
assert.equal(c.estimate(sample(40).map(t=>({...t,x:0}))).r,null);
assert.equal(c.estimate(sample(40).map((t,i)=>({...t,x:i<2?1:0}))).r,null);
near(c.estimate(sample(40).map(t=>({...t,y:10-t.x**2})),"daily","spearman").r,-1);
near(c.transform("spread_bw",2,-1,"daily"),3);
near(c.transform("spread",3,0,"weekly"),3);
near(c.transform("dgs10",4.29,4.13,"daily"),16);
near(c.transform("vol20",54,42,"daily"),12);
const pairs=ref.dollarPairs(s),got=c.pair(db,"brent","dxy").points;
assert.equal(got.length,pairs.length);
pairs.forEach((p,i)=>{assert.equal(got[i].date,p.date);near(got[i].x,p.x);near(got[i].y,p.y)});
for(const n of [20,60,120,pairs.length]){
  const rows=pairs.slice(-n),gold=ref.regression(rows),actual=c.estimate(got.slice(-n));
  for(const k of ["r","r2","slope","alpha"])near(actual[k],gold[k]);
  near(c.estimate(got.slice(-n),"daily","spearman").r,ref.regression(rows,true).r);
}
assert.equal(db.maps.wti.size,s.sessions.wti.length);
const ovx=new Set(s.geoObservations.ovx);
const valid=ref.oil(s).filter((t,i,all)=>i&&t.date>=start&&ovx.has(t.date)&&ovx.has(all[i-1].date)&&ref.shift(all[i-1].date,5)>=t.date);
assert.equal(c.pair(db,"brent","ovx").points.filter(t=>t.date>=start).length,valid.length);
console.log("PASS 45 pairs × 4 modes, common calendars, sparse changes, transformations, four macro pairs, offline/live parity");
const commonDays=c.pair(db,"brent","dxy","daily",true);
assert.equal(commonDays.points.length+commonDays.rejected.length,db.maps.brent.size);
assert(commonDays.rejected.every(t=>![0,6].includes(new Date(t.date).getUTCDay())));
const week=c.pair(db,"brent","dxy","weekly",true);
const friday=d=>Date.parse(d)+(5-new Date(d).getUTCDay())*86400000;
const candidates=new Set([...db.maps.brent.keys()].map(friday));
assert.equal(week.points.length+week.rejected.length,candidates.size);
assert(week.points.every(t=>friday(t.date)<=Date.parse(db.end)));
const t=c.pair(db,"brent","dxy").points.slice(-60);
assert.equal(c.estimate(t.slice(1),"daily","pearson",60).r,null);
assert.equal(c.estimate([{...t[0],date:ref.month(t[0].date,-24)},...t.slice(1)],"daily","pearson",60).r,null);
assert(c.warnings(db,"spread_bw","crack","daily").some(x=>x.includes("共同")));
assert(c.warnings(db,"spread","dff","daily").some(x=>x.includes("稀疏")));
assert(c.warnings(db,"brent","dxy","daily",ref.shift(db.end,-30)).some(x=>x.includes("滞后")));
console.log("PASS daily/weekly coverage, incomplete weeks, long gaps and warnings");

// Exercise the private presentation helpers without exposing a dashboard API.
const read=vm.runInNewContext(source.replace("return {render,open};\n  })();\n  function correlation",
  "globalThis.corrTest={mechanism,eventSample,interpretation,C};return {render,open};\n  })();\n  function correlation")+"\n;corrTest",
  {console,Chart:context.Chart,window:context.window,document:context.document});
for(const mode of Object.keys(c.modes)){
  for(let i=0;i<c.keys.length;i++)for(let j=0;j<i;j++){
    const y=c.keys[i],x=c.keys[j],points=c.pair(db,y,x,mode).points;
    const events=read.eventSample(db,points,y,x,mode);
    if(events){
      assert.equal(events.big.length+events.rest.length,points.length-Number(mode==="level"&&points[0].date===[...db.maps.brent.keys()][0]));
      for(const p of events.big)assert(db.maps.brent.has(p.date));
    }
    for(const method of ["pearson","spearman"]){
      const selected=c.estimate(points,mode,method);
      Object.assign(read.C,{mode,method,y,x});
      const msg=read.interpretation({selected,points,events,series:[],full:[],n:c.windows(mode)[1]});
      assert.doesNotMatch(msg,/NaN|undefined|Infinity|null/);
      assert.equal(read.mechanism(y,x,selected.r,mode),read.mechanism(x,y,selected.r,mode));
    }
  }
}
Object.assign(read.C,{mode:"daily",method:"pearson",y:"brent",x:"dxy"});
const selected=c.estimate(c.pair(db,"brent","dxy").points);
const simulated=Array.from({length:61},(_,i)=>({r:i===60?-.5:.4,date:ref.shift(db.end,i-60)}));
const message=read.interpretation({selected,points:[],events:null,series:simulated,full:simulated,n:60});
assert.match(message,/方向切换/);
assert.match(read.interpretation({selected:c.estimate([]),points:[],events:null,series:[],full:[],n:60}),/暂不解读基本面/);
console.log("PASS interpretation across 45 pairs, four modes, both methods, reversals and insufficient data");
