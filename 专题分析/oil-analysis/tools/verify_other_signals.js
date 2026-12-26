// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+" vs "+b);
const {model,signals}=r.other;
const original=JSON.stringify(s),a=model(),v=signals.evaluate(a,s);
const ref=require("./sample_checks"),prices=ref.oil(s);
const compound=prices.slice(-20).filter(t=>Math.abs(t.ret)>2.5+1e-10).reduce((z,t)=>z*(1+t.ret/100),1);
near(v.periods[1].compound,100*(compound-1));
const mature=a.events.findLast(t=>t.i+5<prices.length);
assert(mature);
near(signals.outcome(a,mature,5).change,ref.pct(prices[mature.i+5].p,mature.p));
const truncated={...a,rows:a.rows.slice(0,mature.i+5)};
assert.equal(signals.outcome(truncated,mature,5).label,"待观察");
const damaged=structuredClone(a);
damaged.rows[mature.i+2].ret=null;
assert.equal(signals.outcome(damaged,mature,5).label,"样本缺失");
damaged.rows.at(-2).ret=null;
assert.equal(signals.evaluate(damaged,null).state.side,null);
assert.equal(JSON.stringify(signals.evaluate(a,null).state),JSON.stringify(v.state));
const live=vm.runInNewContext("computeDerived(STATE,null)",context);
live.kpis.latest_date=live.dates.at(-1); // loadLive finalizes the market cutoff before rendering.
assert.equal(JSON.stringify(signals.evaluate(model(live),live).state),JSON.stringify(v.state));
function scenario(changes){
  const prices=[100];
  for(const v of changes)prices.push(prices.at(-1)*(1+v/100));
  const dates=a.rows.slice(-prices.length).map(t=>t.d);
  return model({dates,brent:prices,geoObservations:{brent:dates},sessions:{brent:[]},kpis:{latest_date:dates.at(-1)}});
}
for(const [series,label] of [
  [[5,1],"上涨延续"],[[5,-1],"上涨回吐"],[[5,-6],"上涨反转"],
  [[-5,-1],"下跌延续"],[[-5,1],"下跌修复"],[[-5,6],"下跌反转"]]){
  const demo=scenario(series);
  assert.equal(signals.outcome(demo,demo.rows[1],1).label,label);
}
const run=changes=>signals.evaluate(scenario(Array(60-changes.length).fill(0).concat(changes)),null);
assert.equal(run([]).state.label,"正常波动");
assert.equal(run([6,-6]).state.label,"双向剧烈震荡");
assert.equal(run([3,3,-12]).state.side,0);
assert.equal(run([-3,-3,2,2,2,2]).state.label,"下跌冲击修复");
assert.equal(run([3,3,-2,-2,-2,-2]).state.label,"上涨冲击回吐");
assert.equal(run([6,6,6,0,0,0,0,-5]).state.label,"短中期分化");
for(const d of [-1,1]){
  const x=run([6*d,7*d,9*d]);
  assert.equal(x.state.side,d);
  assert.equal(x.state.label,d>0?"上行冲击强化":"下行冲击强化");
}
assert.equal(signals.evaluate({...a,end:require("./sample_checks").shift(a.end,90)},null).state.side,null);
assert.equal(signals.evaluate(scenario([5]),null).state.side,null);
assert.equal(JSON.stringify(s),original);
console.log("PASS shock horizons, reversal, intensity, volatility, stale and missing samples, context and score isolation");
