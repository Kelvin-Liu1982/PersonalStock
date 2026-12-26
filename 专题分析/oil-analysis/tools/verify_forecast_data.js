// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const f=r.forecastData,a=f.model(),near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+" vs "+y);
const original=JSON.stringify(s);
const {reports}=require("./report_checks"),ref=reports(s);
function checkPanel(actual,expected){
  assert.deepEqual(Array.from(actual.errors),[]);
  assert.equal(actual.latest,expected.latest);
  assert.deepEqual(Array.from(actual.years),expected.years);
  for(const m of expected.issues)for(const y of expected.years){
    assert.equal(actual.get(y,m),expected.get(y,m));
    assert.equal(actual.change(y,m),expected.change(y,m));
  }
}
checkPanel(a.price,ref.price);
assert.deepEqual(Object.keys(a.imf),Object.keys(ref.imf));
for(const [edition,p] of Object.entries(ref.imf))checkPanel(a.imf[edition],p);
ref.agencies.forEach((p,i)=>checkPanel(a.records[i],p));
for(const mode of ["common","latest"]){
  const view=f.model(s,mode);
  assert.deepEqual(Array.from(view.years),ref.years);
  const year=ref.years.find(y=>y>=s.kpis.latest_date.slice(0,4))||ref.years.at(-1);
  assert.equal(view.focus.year,year);
  assert.equal(view.common,ref.common(year));
  ref.years.forEach((y,j)=>{
    const issues=ref.agencies.map(p=>mode==="latest"?p.latest:ref.common(y));
    const t=view.metrics[j];
    assert.deepEqual(Array.from(t.issues),issues);
    for(const [k,v] of Object.entries(ref.stats(y,issues)))require("./sample_checks").near(t[k],v);
    ref.agencies.forEach((p,i)=>{
      assert.equal(view.rows[i].values[j],p.get(y,issues[i]));
      assert.equal(view.rows[i].changes[j],p.change(y,issues[i]));
    });
  });
}
const missing=f.model({...s,ieaOmrMonths:[]});
assert.equal(missing.common,undefined);assert.equal(missing.price.latest,ref.price.latest);
assert.equal(missing.records[2].latest,ref.agencies[2].latest);
// Isolated publication boundary across New Year, independent of the current archive.
const sample={forecastPublished:{eiaSteoPrice:{"2027-01":"2027-01-12"}},
  eiaSteoPriceMonths:["2026-12","2027-01"],eiaSteoBrent2027:[80,81],eiaSteo2027Demand:[1,2]};
const asOf=latest_date=>f.model({...sample,kpis:{latest_date}});
assert.equal(asOf("2027-01-11").price.latest,"2026-12");
assert.equal(asOf("2027-01-12").price.latest,"2027-01");
assert.equal(asOf("2027-01-01").focus.year,"2027");
const build=(ms,vs)=>f.panel(ms.map(m=>"2026-"+m),{2027:vs},"2026-12-31");
const g=build(["04","01","03","05","06","07"],[4,1,3,5,6,7]);
near(g.change("2027","2026-04"),1);near(g.change("2027","2026-06",3),3);
assert.equal(g.change("2027","2026-03"),null);
assert.equal(g.change("2027","2026-07",6),null);
near(f.streak(g,"2027","2026-07"),4);
assert.equal(build(["01","01"],[1,2]).latest,undefined);
assert.equal(build(["01","02"],[1]).latest,undefined);
assert.equal(f.model({kpis:s.kpis}).years.length,0);
const live=vm.runInNewContext("computeDerived({...STATE,eiaSteoBrent2028:[123]},null)",context);
assert.equal(live.eiaSteoBrent2028[0],123);
assert.equal(JSON.stringify(s),original);
console.log("PASS period alignment, missing sources, precision, release dates, rollover, gap, duplicate, live isolation");
