// Use the dashboard's own pure signal functions. Pass data through the context, never as code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const hash=x=>require("node:crypto").createHash("sha256").update(x).digest("hex");
const {code,data,previous}=JSON.parse(fs.readFileSync(0,"utf8"));
const ctx=vm.createContext({__DATA__:data,console:{warn:console.warn,error:console.error,log:console.error},
  document:{addEventListener(){},getElementById(){return null}},window:{addEventListener(){}},Chart:{register(){}}});
vm.runInContext(code,ctx,{timeout:20000});
const engine=vm.runInContext("Research.analysis",ctx);
const use={},keys={},digest={},version=hash(code);
for(const k of ["overview","supply","demand","geo","macro","other","corr","outlook"]){
  keys[k]=hash(engine.signature(data,k));
  const rows=previous?.modules?.[k];
  if(Array.isArray(rows)&&previous.version===version&&previous.keys?.[k]===keys[k]&&
     previous.digest?.[k]===hash(JSON.stringify(rows)))use[k]=rows;
}
const report=engine.report(data,use);
assert.equal(report.issues.length,0,JSON.stringify(report.issues));
for(const [k,rows] of Object.entries(report.modules)){
  assert(rows.length>0,k);
  assert.equal(rows.length,new Set(rows.map(t=>t.id)).size,k);
  for(const t of rows)assert(!/undefined|NaN|Infinity|\bnull\b/.test(t.label+t.text),t.id);
  digest[k]=hash(JSON.stringify(rows));
}
const risk=report.modules.overview.find(t=>t.id==="risk");
assert.equal(risk.values.value??null,data.kpis.composite??null);
const market=report.modules.overview.find(t=>t.id==="market").values;
if(market.rv20!=null&&data.kpis.vol20!=null)assert(Math.abs(market.rv20-data.kpis.vol20)<1e-7);
for(const t of [...report.modules.supply,...report.modules.demand].filter(t=>t.id.startsWith("week.")&&t.values.value!=null)){
  const i=data.eiaDates.indexOf(t.dates[0]);
  assert.equal(t.values.value,data.eiaWeekly[t.id.slice(5)][i]);
}
process.stdout.write(JSON.stringify({report:{...report,version,keys,digest},reused:Object.keys(use)}));
