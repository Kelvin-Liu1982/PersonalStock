// Offline checks of geo signals and guards. No price-return evaluation.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const {s,r}=vm.runInNewContext(source+"\n;({s:STATE,r:Research})",{
  console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}
});
const g=r.geo.signals,initial=JSON.stringify(s);
const a=r.geo.model(s),out=g.evaluate(a,s);
const base={price:0,vol:0,spread:0,term:0,front:5,problem:""};
const state=(m,physical=0,demand=0)=>g.combine({...base,...m},{high:true,diff:0},{side:physical},demand);
assert.equal(state({price:1,spread:1,term:1},1).label,"供应冲击强化迹象");
assert.equal(state({price:1,vol:1}).label,"风险预期升温");
assert.equal(state({}).label,"高风险维持");
assert.equal(state({price:-1,spread:-1,term:-1}).label,"风险溢价回吐迹象");
assert.equal(state({price:-1,vol:1,term:-1},-1,-1).label,"需求恐慌迹象");
assert.equal(state({price:-1,vol:1,term:-1},-1,0).label,"信号分化");
assert.equal(state({price:-1,vol:1,term:1},1,-1).side,0);
assert.equal(g.combine(null,{},{}).side,null);
assert.equal(g.physical({...base,term:1,diff:2},{side:1}).side,1);
assert.equal(g.physical({...base,term:-1,diff:-2},{side:-1}).side,-1);
assert.equal(g.physical({...base,term:1,diff:2},{side:-1}).side,0);
assert.equal(g.physical({...base,term:1,diff:2},{side:null}).side,null);
assert.equal(g.buffer({stale:true}).side,null);
assert.equal(g.buffer({ref:"2026-12",forecast:"2026-12",value:0,outlook:[{value:0},{value:null}]}).side,null);
const at=series=>({...a,series:{...a.series,...series}});
assert.equal(g.market(at({bw:[]})),null);
assert.equal(g.market({...a,end:require("./sample_checks").shift(a.end,90)}),null);
assert.equal(g.pressure(at({score:[]})).side,null);
assert.equal(g.market(at({term:[]})).term,null);
for(const change of [{contract:"OTHER"},{substitute:true}]){
  const term=a.series.term.map(x=>x.d===out.m.end?{...x,...change}:x);
  assert.equal(g.market(at({term})).term,null);
}
const dates=Array.from({length:30},(_,i)=>new Date(Date.parse(a.end)-(29-i)*604800000).toISOString().slice(0,10));
const prices={dates,brent:dates.map((_,i)=>100-i*3),geoObservations:{brent:dates}};
const cot=dates.map((d,i)=>({d,v:i+1}));
const f=g.funds(at({cot}),prices);
assert(f.extreme&&f.divergence&&f.streak===29&&f.label==="净多拥挤");
assert.equal(g.funds(at({cot:cot.map(x=>({...x,v:-x.v}))}),prices).label,"净空拥挤");
assert.equal(g.funds(at({cot:cot.slice(-10)}),prices).pct,null);
assert.equal(g.funds(at({cot:cot.slice(0,-3)}),prices).side,null);
assert.equal(g.funds(at({cot}),{...prices,brentCotMeta:{fallback:true}}).side,null);
assert.equal(g.funds(at({cot:cot.filter((_,i)=>i!==28)}),prices).streak,null);
assert.equal(g.evaluate(at({cot:[]}),s).state.label,out.state.label);
assert.equal(g.evaluate(a,{...s,dims:{},composite:[]}).state.label,out.state.label);
assert.equal(JSON.stringify(s),initial);
console.log("PASS six states, inventory confirmation, stale and roll guards, crowding, divergence, streaks and score isolation");
