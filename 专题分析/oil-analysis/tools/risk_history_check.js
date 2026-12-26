// Independent oracle for the two histories: published archive vs today's inputs.
const assert=require("node:assert/strict");
const fs=require("node:fs"),zlib=require("node:zlib"),crypto=require("node:crypto");
const {isDeepStrictEqual}=require("node:util");
const engine=require("../src/score/engine");
const plain=x=>JSON.parse(JSON.stringify(x)); // dashboard objects belong to a VM realm
function checkHistory(s,live){
  const raw=fs.readFileSync("data/governance/risk_history.json.gz");
  const current=JSON.parse(fs.readFileSync("data/governance/current.json"));
  assert.equal(crypto.createHash("sha256").update(raw).digest("hex"),current.scoreHistory);
  const {points,reports}=JSON.parse(zlib.gunzipSync(raw));
  const end=s.kpis.latest_date,days=Array.from(s.sessions.brent,i=>s.dates[i]);
  assert.deepEqual(Object.keys(points).sort(),days);
  assert.equal(days.at(-1),end);
  const fresh=engine.history(s),changes=[];
  assert.deepEqual(plain(s.risk),reports[end]);
  assert.equal(s.kpis.composite,points[end].score);
  for(const [date,r] of Object.entries(reports)){
    assert.equal(r.asOf,date);
    assert.equal(r.score,points[date].score,date);
    for(const [k,dim] of Object.entries(r.dims))assert.equal(dim.score,points[date].dims[k],date+" "+k);
  }
  for(const key of ["risk","composite","dims","geoParts"])
    assert.deepEqual(plain(live[key]),plain(fresh[key]),"live recomputation: "+key);
  for(const [i,date] of s.dates.entries()){
    const p=points[date];
    assert.equal(s.composite[i],p?.score??null,date+" frozen score");
    assert.deepEqual(plain(s.geoParts[i]),p?.geo??null,date+" frozen components");
    const dims={};
    for(const [k,values] of Object.entries(fresh.dims)){
      assert.equal(s.dims[k][i],p?.dims[k]??null,date+" frozen "+k);
      if(p&&values[i]!==p.dims[k])dims[k]=[p.dims[k],values[i]];
    }
    if(p&&(p.score!==fresh.composite[i]||Object.keys(dims).length||
        !isDeepStrictEqual(p.geo,fresh.geoParts[i]))){
      changes.push({date,first:p.score,revised:fresh.composite[i],dims,kind:p.kind,at:p.at,origin:p.origin});
    }
  }
  const inputs=[];
  for(const [k,dim] of Object.entries(fresh.risk.dims)){
    const original=reports[end].dims[k].items;
    for(const t of dim.items){
      const prev=original.find(x=>x.id===t.id);
      assert(prev,t.id);
      if(["period","value","status","score","effectiveWeight"].some(f=>prev[f]!==t[f]))
        inputs.push({id:t.id,firstPeriod:prev.period??null,period:t.period??null,first:prev.score,revised:t.score});
    }
  }
  assert.deepEqual(plain(s.riskRevisions),{asOf:end,first:points[end].score,revised:fresh.risk.score,changes,inputs});
  console.log("PASS frozen points",days.length,"published reports",Object.keys(reports).length,
              "revised dates",changes.length,"current input revisions",inputs.length);
  return reports;
}
module.exports=checkHistory;
