// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+" vs "+b);
const original=JSON.stringify(s);
const {evaluate,combine}=r.macro.signals;
const a=r.macro.model(),v=evaluate(a);
for(const [n,u,b] of [[5,.5,10],[20,1,20],[60,2,35]]){
  for(const x of [-1,0,1])for(const l of [-1,0,1])for(const h of [-1,0,1]){
    const result=combine(x*u,l*b,h*b,n);
    const conflict=l*h<0||x*l<0||x*h<0;
    assert.equal(result.side,!x||conflict?0:-x);
  }
  assert.equal(combine(u-.001,b,b,n).side,0);
}
const ref=require("./sample_checks"),m=ref.macro(s);
for(const [i,n] of [5,20,60].entries()){
  const h=m.horizon(n),got=v.horizons[i];
  assert.equal(got.side,h.side);
  if(h.side!==null){
    assert.equal(got.end,h.end);assert.equal(got.start,h.start);
    near(got.usd,h.usd);near(got.long,h.long);near(got.short,h.short);
  }
}
const pairs=ref.dollarPairs(s),[x,y]=[20,60].map(n=>ref.regression(pairs.slice(-n)).r);
assert.equal(v.links.dxy.label,v.state.side===null&&v.links.dxy.side===null?"暂不判断":
  Math.min(Math.abs(x),Math.abs(y))<.3?"联动较弱":x*y<0?"方向切换":x>0?"同向联动":"反向联动");
assert.equal(evaluate({...a,end:ref.shift(a.end,8)}).state.side,null);
assert.equal(evaluate({...a,spread:a.spread.slice(-10)}).state.side,null);
assert.equal(evaluate({...a,spread:[...a.spread.slice(0,100),...a.spread.slice(-6)]}).state.side,null);
for(const k of Object.keys(a.source)){
  const source={...a.source,[k]:{...a.source[k],cached:true}};
  assert.equal(evaluate({...a,source}).state.side,null);
}
const changed=structuredClone(a);
changed.score.at(-1).v=0;
changed.links.dxy.at(-1).c20=-.4;
changed.links.dxy.at(-1).c60=.4;
assert.equal(evaluate(changed).links.dxy.label,"方向切换");
assert.equal(JSON.stringify(evaluate(changed).state),JSON.stringify(v.state));
assert.equal(JSON.stringify(s),original);
console.log("PASS 81 combinations, native dates, stale/cache/sample guards, correlation and score isolation");
