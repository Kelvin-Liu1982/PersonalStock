// Offline P2 only. Never write to SNAPSHOT, dataset or the official score files.
const assert=require("node:assert/strict");
const {snapshot:s}=require("./risk_snapshot");
const engine=require("../src/score/engine");
const rules=require("../src/score/governance");
const {shift}=rules;
const end=s.kpis.latest_date;
const days=s.geoObservations.brent.filter(d=>d<=end);
assert.deepEqual([...days],[...new Set(days)].sort());
const idx=new Map(s.dates.map((d,i)=>[d,i]));
const items=r=>Object.values(r.dims).flatMap(d=>d.items);
const filter=(obj,cut)=>Object.fromEntries(Object.entries(obj).filter(([d])=>d<=cut));

// Independent truncation check, including derived calendar inputs and vintage panels.
function prefix(d){
  const a=structuredClone(s);
  const i=idx.get(d)+1;
  for(const key of ["dates","brent","wti","ovx"])a[key]=a[key].slice(0,i);
  for(const k of Object.keys(a.geoObservations))a.geoObservations[k]=a.geoObservations[k].filter(x=>x<=d);
  for(const m of Object.values(a.macroNative))m.values=filter(m.values,d);
  a.brentTermMeta.records=filter(a.brentTermMeta.records,d);
  a.eiaDates=a.eiaDates.filter(x=>shift(x,5)<=d);
  for(const k of Object.keys(a.eiaWeekly))a.eiaWeekly[k]=a.eiaWeekly[k].slice(0,a.eiaDates.length);
  for(const [obj,key,kind] of [[a.rigDetail,"months","month"],[a,"oecdMonths","oecd"],
    ...["steoMonths","opecSpareMonths","cnProcMonths","cnImportMonths","pmiMonths"].map(k=>[a,k,"month"])]){
    obj[key]=obj[key].filter(m=>rules.timing(m,d,kind).available<=d);
  }
  a.imfWoeMonths=a.imfWoeMonths.filter(m=>m<=d.slice(0,7));
  a.kpis.latest_date=d;
  return a;
}
// Scenario only: assume extra publication delays, retaining explicit dates.
function delayed(){
  const riskPublished=structuredClone(s.riskPublished??{});
  for(const id of Object.keys(rules.feeds)){
    const kind=rules.frequency(id);
    if(kind==="weo")continue;
    const periods=kind==="daily"?s.dates:kind==="week"?s.eiaDates:
      [...new Set([s.steoMonths,s.oecdMonths,s.rigDetail.months,s.opecSpareMonths,
        s.cnProcMonths,s.cnImportMonths,s.pmiMonths].flat())];
    const dates=riskPublished[id]??={};
    for(const p of periods)dates[p]??=shift(rules.timing(p,end,kind).available,kind==="daily"||kind==="week"?2:10);
  }
  return {...s,riskPublished};
}
const stress=delayed();
// Revisions sensitivity only: replace overlapping historical levels, never targets.
function olderLevels(){
  const read=name=>JSON.parse(require("node:child_process").execFileSync("git",
    ["show","fc97c7e:./data/dataset/"+name+".json"],{encoding:"utf8",stdio:["ignore","pipe","ignore"]}));
  let world,stocks;
  try{world=read("world");stocks=read("stocks")}catch{return null}
  const alt={...s};
  for(const [data,axis,key] of [[world,"steoMonths","steoWorldMonthly"],[stocks,"oecdMonths","oecdCrude"]]){
    const m=new Map(data[axis].map((d,i)=>[d,data[key][i]]));
    alt[key]=s[axis].map((d,i)=>d<world.steoForecastStart&&Number.isFinite(m.get(d))?m.get(d):s[key][i]);
  }
  return alt;
}
const old=olderLevels();
const rows=[];
let checks=0;
for(const [i,date] of days.entries()){
  const j=idx.get(date);
  assert(Number.isFinite(s.brent[j])&&s.brent[j]>0);
  const r=engine.evaluate(s,date),late=engine.evaluate(stress,date);
  const used=items(r).filter(t=>t.used);
  for(const rep of [r,late])for(const t of items(rep).filter(t=>t.used)){
    assert(t.available<=date&&t.period<=date);
    if(["world","spare"].includes(t.id))assert(t.period<s.steoForecastStart);
  }
  if(i%25===0||i===days.length-1){
    const alt=engine.evaluate(prefix(date),date);
    assert.deepEqual(alt.dims,r.dims,date);
    checks++;
  }
  const strict=engine.aggregate(used.filter(t=>!t.estimated),date);
  rows.push({date,price:s.brent[j],risk:r.score,coverage:r.coverage,strict:strict.score,
    old:old?engine.evaluate(old,date).score:null,estimated:used.filter(t=>t.estimated).length,used:used.length,lag:late.score,
    ...Object.fromEntries(Object.entries(r.dims).map(([key,x])=>[key,x.score]))});
}
for(const row of rows)assert.equal(row.risk,s.composite[s.dates.indexOf(row.date)],row.date);
process.stdout.write(JSON.stringify({checks,built:s.meta.built,rows}));
