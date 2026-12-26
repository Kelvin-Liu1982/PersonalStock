// Offline checks of demand signals and guards. No price-return evaluation.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const {s,r}=vm.runInNewContext(source+"\n;({s:STATE,r:Research})",{
  console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}
});
const {model,us,combine}=r.demandSignals;
const before=JSON.stringify(s),data=model(s);
const end="2026-12-15",date="2026-12-11";
const week=x=>({gap:x,excess:x,change:x,date,fourGap:x});
for(const side of [-1,1]){
  const inv=week(-side),use=week(side);
  const signal=(u=use,g=inv,ref=week(-side))=>us(u,g,ref,end).signal.side;
  assert.equal(signal(),side);
  assert.equal(signal(use,inv,null),side);
  assert.equal(signal({...use,fourGap:-side}),0);
  assert.equal(signal(use,week(side)),0);
  assert.equal(signal(use,{...inv,excess:0}),0);
  assert.equal(signal({...use,change:null}),null);
  assert.equal(signal({...use,excess:null}),null);
  assert.equal(signal({...use,date:"2026-12-04"}),null);
  assert.equal(us(use,inv,null,"2027-01-06").signal.side,null);
}
for(const a of [null,-1,0,1])for(const b of [null,-1,0,1]){
  assert.equal(combine({side:a},{side:b}).side,a===null||b===null?null:a===b?a:0);
}
const fixture={
  kpis:{latest_date:end},eiaDates:[],dates:[],cnProcMonths:["2025-11","2026-11"],cnProc:[100,120],
  cnImportMonths:["2025-11","2026-11"],cnImport:[200,210],
  pmiMonths:["2026-09","2026-10"],pmiUS:[51,52],pmiChina:[49,51],pmiEuro:[49,48],
  imfWoeMonths:["2026-07","2026-10"],imfWoe2026Growth:[3,3.1],imfWoe2027Growth:[3.2,3.2]
};
const run=opts=>model({...fixture,...opts});
assert.equal(run().medium.side,1);
assert.equal(run().forward.side,1);
assert.equal(run().physical.side,null);
assert.equal(run({cnProc:[120,100]}).medium.side,0);
assert.equal(run({cnProc:[120,100],cnImport:[220,210]}).medium.side,-1);
assert.equal(run({cnImport:[0,210]}).medium.side,null);
assert.equal(run({cnImportMonths:["2025-10","2026-10"]}).medium.side,null);
assert.equal(run({cnProc:[100,null]}).medium.side,null);
assert.equal(run({cnProcMonths:["2025-01","2025-02","2026-01","2026-02"],cnProc:[100,100,120,120],kpis:{latest_date:"2026-03-15"}}).items.cnproc.side,null);
assert.equal(run({cnImportMeta:"2026-03/04/05 为预估值",cnImportMonths:["2025-04","2026-04"],kpis:{latest_date:"2026-05-15"}}).items.cnimp.side,null);
assert.equal(run({pmiChina:[51,50]}).forward.side,0);
assert.equal(run({pmiUS:[51,null]}).forward.side,null);
assert.equal(run({imfWoe2027Growth:[3.2,3.1]}).forward.side,0);
assert.equal(run({imfWoeMonths:["2026-04","2026-10"]}).forward.side,null);
assert.equal(run({pmiUS:[50,48],imfWoe2026Growth:[3.2,3.1]}).forward.side,-1);
const old=run({kpis:{latest_date:"2027-04-15"}});
assert.equal(old.forward.side,null);
assert.equal(old.medium.side,null);
assert.equal(model({...s,crack:s.crack.map(()=>999),dims:{},composite:[],pmiUS:[]}).physical.side,data.physical.side);
assert.equal(JSON.stringify(s),before);
console.log("PASS 16 physical combinations, weekly conflicts, partial and stale data, monthly alignment, macro revisions, score and state isolation");
console.log(data.physical.label,data.short.label,data.medium.label,data.forward.label);
