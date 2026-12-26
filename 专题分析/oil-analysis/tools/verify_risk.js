const assert=require("node:assert/strict");
const {snapshot:s,live}=require("./risk_snapshot");
const rules=require("../src/score/governance");
const engine=require("../src/score/engine");
const report=require("../data/dataset/risk.json");
const end=s.kpis.latest_date,before=JSON.stringify(s);
const run=(patch={},date=end)=>engine.evaluate({...s,...patch},date);
const a=run(),items=r=>Object.values(r.dims).flatMap(d=>d.items);
const item=(r,id)=>items(r).find(t=>t.id===id);
const same=(x,y)=>assert.deepEqual(JSON.parse(JSON.stringify(x)),JSON.parse(JSON.stringify(y)));
same(report.risk,s.risk);
same(report.riskRevisions,s.riskRevisions);
same(report.dims,s.dims);
same(report.geoParts,s.geoParts);
const reports=require("./risk_history_check")(s,live);
const checkRelease=require("./risk_release_check");
checkRelease(s,a);
// Replay the previous distinct vintage from its own inputs, without today's backfills.
const entries=require("../data/governance/judgments.json").entries;
const previous=entries.findLast(e=>e.asOf<end);
if(previous){
  const raw=require("node:zlib").gunzipSync(require("node:fs").readFileSync(
    "data/governance/versions/"+previous.data+".json.gz"));
  assert.equal(require("node:crypto").createHash("sha256").update(raw).digest("hex"),previous.data);
  const prior=JSON.parse(raw),replay=engine.evaluate(prior);
  assert.equal(replay.asOf,previous.asOf);
  assert.equal(replay.score,prior.riskRevisions?prior.riskRevisions.revised:prior.risk.score);
  same(prior.risk,reports[previous.asOf]);
  console.log("PASS prior vintage",previous.asOf,"score",prior.risk.score);
  checkRelease(prior,replay);
}
for(const [i,v] of s.composite.entries()){
  if(v===null)continue;
  const weighted=Object.entries(a.dims).reduce((n,[k,d])=>n+s.dims[k][i]*d.weight/100,0);
  assert(Math.abs(v-weighted)<1e-8);
  assert(Math.abs(Object.values(s.geoParts[i]).reduce((a,b)=>a+b,0)-s.dims.geo[i])<1e-8);
}
same(engine.evaluate(live),a);
assert.equal(items(a).length,24);
assert.equal(new Set(items(a).map(t=>t.id)).size,24);
let coverage=0,total=0,ready=true;
for(const [key,d] of Object.entries(a.dims)){
  assert.equal(d.weight,rules.weights[key]);
  assert.equal(d.items.reduce((n,t)=>n+t.weight,0),100);
  const used=d.items.filter(t=>t.used);
  for(const t of used)assert(t.available<=end&&Number.isFinite(t.score),t.id);
  const weight=used.reduce((n,t)=>n+t.weight,0);
  assert.equal(d.coverage,weight);
  coverage+=weight*d.weight/100;
  if(weight<50){
    assert.equal(d.score,null);
    assert.equal(d.contribution,null);
    ready=false;
  }else{
    const value=used.reduce((n,t)=>n+t.score*t.weight,0)/weight;
    assert.equal(d.score,value);
    assert(Math.abs(used.reduce((n,t)=>n+t.score*t.effectiveWeight/100,0)-d.contribution)<1e-10);
    total+=value*d.weight/100;
  }
}
assert.equal(a.coverage,coverage);
ready=ready&&coverage>=80;
assert.equal(a.status,!ready?"insufficient":coverage<100?"partial":"complete");
assert.equal(a.score,ready?total:null);
same(run({dims:{},composite:[],signals:{},gas:[],crack:[],dxy:[],vol20:[],ret:[],
  rigWorld:[],steoOpecMonthly:[],oecdTotal:[],eiaWeekly:{...s.eiaWeekly,gross:[],cushing:[],spr:[]}}),a);
// Keep degradation tests independent of gaps already present in the real batch.
const rows=items(a).map(t=>{
  const kind=rules.frequency(t.id);
  const period=["month","oecd","weo"].includes(kind)?rules.shift(end.slice(0,7)+"-01",-1).slice(0,7):end;
  return {id:t.id,period,published:end,available:end,status:"ok",score:t.score??50};
});
const aggregate=xs=>engine.aggregate(xs,end);
const full=aggregate(rows),x=rows.find(t=>t.id==="commercial");
assert.equal(full.coverage,100);
assert.equal(full.status,"complete");
same(aggregate([...rows,...Array(50).fill(x),{id:"unknown",score:100}]),full);
const conflict=aggregate([...rows,{...x,score:x.score===99?98:99}]);
assert.equal(item(conflict,x.id).status,"conflict");
assert.equal(conflict.coverage,95);
assert.equal(conflict.status,"partial");
const last=item(a,"commercial").period;
const dup=run({eiaDates:[...s.eiaDates,last],eiaWeekly:{...s.eiaWeekly,total:[...s.eiaWeekly.total,999]}});
assert.equal(item(dup,x.id).status,"conflict");
const excluded=run({steoForecastStart:s.steoMonths[0]});
assert.equal(item(excluded,"world").score,null);
assert.equal(item(excluded,"spare").score,null);
assert.equal(excluded.score,null);
assert.equal(run({opecSpare:s.opecSpare.map((v,i)=>s.opecSpareMonths[i]>=s.steoForecastStart?999:v)}).score,a.score);
const partial=aggregate(rows.filter(t=>t.id!=="usd"));
assert.equal(partial.coverage,92);
assert.equal(partial.status,"partial");
assert.equal(item(run({macroNative:{...s.macroNative,dxy:{}}}),"usd").score,null);
assert.equal(item(partial,"policy").effectiveWeight,20/60*20);
const noMacro=aggregate(rows.filter(t=>!(t.id in rules.registry.macro)));
assert.equal(noMacro.coverage,80);
assert.equal(noMacro.score,null);
assert.equal(run({macroNative:{}}).score,null);
assert.equal(aggregate(rows.filter(t=>!["commercial","processing","usd","ovx"].includes(t.id))).score,null);
assert.equal(engine.evaluate({},end).coverage,0);
assert.equal(engine.evaluate({}).score,null);
const stale=run({},rules.shift(end,366));
assert.equal(stale.score,null);
assert.equal(stale.coverage,0);
assert(items(stale).every(t=>t.score===null));
assert.equal(item(run({geoObservations:{...s.geoObservations,brent:s.geoObservations.brent.slice(-17)}}),"rv").status,"insufficient");
assert.equal(item(run({eiaDates:s.eiaDates.slice(-10),eiaWeekly:{total:s.eiaWeekly.total.slice(-10)}}),"commercial").score,null);
for(const [days,status] of [[3,"ok"],[4,"lagged"],[7,"lagged"],[8,"expired"]])
  assert.equal(rules.timing(rules.shift(end,-days),end).status,status);
assert.equal(JSON.stringify(s),before);
console.log("PASS build / page / live parity, weights, duplicates, conflicting data, release lags, forecasts, stale and missing data, isolation");
