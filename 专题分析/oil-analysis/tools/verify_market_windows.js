// Run against the local generated HTML without sending any requests.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync('output/crude_oil_dashboard.html','utf8');
const js=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={checkHistory:require("./risk_history_check"),Chart:{register(){},defaults:{font:{}}},console,assert,window:{addEventListener(){}},document:{addEventListener(){},getElementById(){return null}}};
vm.runInNewContext(js+`
updateWindow();
const s=STATE, live=computeDerived(s,null);
const near=(a,b)=>assert(a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6,a+" vs "+b);
for(const k of ["ret","vol20","dxy_chg5"]){
  s[k].forEach((v,i)=>near(v,live[k][i]));
}
near(Research.overviewData.drivers(Research.overviewData.model(s)).reduce((a,x)=>a+x.points,0),s.kpis.composite);
assert.equal(monthStart("2024-02-29",12),"2023-02-28");
assert.equal(monthStart("2026-03-31",1),"2026-02-28");
assert(windowDates()[0]>=monthStart(s.kpis.latest_date,12));
assert(!("alerts" in s)&&!("alerts" in live));
checkHistory(s,live);
for(const interval of [1,3,6,12,36,0]){
  updateWindow(interval);
  assert.equal(windowDates().at(-1),s.kpis.latest_date);
  if(interval)assert(windowDates()[0]>=monthStart(s.kpis.latest_date,interval));
  else assert.equal(RANGE,s.dates.length);
}
updateWindow();
assert.equal(windowDates()[0],s.dates.find(d=>d>=monthStart(s.kpis.latest_date,12)));
for(const k of ["brent","wti"]){
  const ix=s.sessions[k],last=ix.at(-1),cutoff=monthStart(s.dates[last],12);
  const base=ix.findLast(i=>s.dates[i]<=cutoff);
  near(pctChg(s[k]),base==null?null:100*(s[k][last]/s[k][base]-1));
}
console.log("PASS",s.sessions.brent.length,s.kpis.vol20,s.kpis.composite);
`,context);
