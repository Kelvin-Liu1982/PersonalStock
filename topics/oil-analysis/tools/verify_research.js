// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const near=(a,b)=>assert(Number.isFinite(a)&&Math.abs(a-b)<1e-8,a+" vs "+b);
assert.equal(r.rank(2,[1,2,2,3]),50);
assert.equal(r.rank(2,[]),null);
assert.equal(r.seasonal("total",{eiaWeekly:{},eiaDates:[]}),null);
const partial=r.seasonal("total",{kpis:{latest_date:"2026-01-09"},
  eiaDates:["2024-01-12","2025-01-10","2026-01-09"],eiaWeekly:{total:[100,101,110]}});
assert.equal(partial.current.n,2);
assert.equal(partial.current.avg,null);
const points=[0,1,2,3,4,5].map(i=>({date:"2026-01-0"+(i+1),x:i,y:7-2*i}));
const fit=r.regression(points);
near(fit.r,-1);near(fit.r2,1);near(fit.fit[1].y,-3);
assert.equal(r.regression(points.slice(0,4)).r,null);
assert.equal(r.regression(points.map(p=>({...p,x:1}))).r,null);
const roll=r.rolling(points,5,"2026-01-04");
assert.equal(roll.length,3);assert.equal(roll[0].r,null);assert.equal(roll.at(-1).r,null);
assert.equal(roll.at(-1).n,5);
const fixture={dates:["2026-01-02","2026-01-05","2026-01-06","2026-01-09","2026-01-12"],
  kpis:{latest_date:"2026-01-12"},sessions:{brent:[0,1,2,3,4],dxy:[0,1,3,4]},
  brent:[10,12,16,15,14],dxy:[100,110,110,120,130]};
const week=r.pairSeries("brent","dxy","weekly",fixture);
assert.equal(week.length,1);near(week[0].x,20);near(week[0].y,50);
assert.equal(r.pairSeries("brent","dxy","daily",fixture).length,2);
assert.equal(r.pairSeries("brent","dxy","level",fixture).length,4);
near(r.pairSeries("brent","dxy","diff",fixture)[0].y,2);
const ref=require("./sample_checks"),before=JSON.stringify(s);
const weekly={};
for(const k of ["total","cushing","spr","gross","gasinv","gasSupplied","util"]){
  const c=r.seasonal(k).current,expected=ref.seasonal(s,k);
  weekly[k]=c;
  assert.equal(c.date,expected.date,k);
  for(const field of ["avg","normal","excess","paired","n","rank"])ref.near(c[field],expected[field]);
  if(k==="gasSupplied")ref.near(c.fourGap,expected.fourGap);
  if(k!=="util")assert.equal(r.direction(k,c).side,expected.side,k);
}
const core=["total","gasinv","gasSupplied"].map(k=>ref.seasonal(s,k));
const comparable=new Set(core.map(x=>x.date)).size===1&&core.every(x=>x.side!==null);
const expectedSide=!comparable?null:core.every(x=>x.side===core[0].side)?core[0].side:0;
assert.equal(r.combined(weekly).side,expectedSide);
console.log("PASS current seasonal bands, ranks, sample counts and directions");
const entry=v=>({date:"2026-01-09",change:v,excess:v,gap:v});
for(const oil of [-1,1])for(const gas of [-1,1])for(const demand of [-1,1]){
  const result=r.combined({total:entry(oil),gasinv:entry(gas),gasSupplied:entry(demand)});
  assert.equal(result.side,oil===gas&&oil===-demand?demand:0);
}
assert.equal(r.direction("spr",entry(1)).side,1);
assert.equal(r.direction("spr",{...entry(1),change:-2}).side,0);
assert.equal(r.direction("total",{...entry(1),gap:-1}).side,0);
assert.equal(r.direction("total",entry(0)).side,0);
assert.equal(r.direction("total",partial.current).side,null);
assert.equal(r.combined({}).side,null);
assert.equal(r.combined({total:entry(1),gasinv:entry(1),gasSupplied:{...entry(-1),date:"2026-01-02"}}).side,null);
// Three matching pairs, one unpaired record, including a prior-year December week.
const boundary={kpis:{latest_date:"2026-01-02"},eiaDates:["2020-12-25","2021-01-01","2023-01-02","2023-12-29","2024-01-05","2024-12-27","2025-01-03","2025-12-26","2026-01-02"],
  eiaWeekly:{total:[88,90,75,100,102,105,108,95,94]}};
const c=r.seasonal("total",boundary).current;
assert.equal(c.paired,3);near(c.normal,7/3);near(c.excess,-1-7/3);
boundary.eiaWeekly.total[7]=null;
assert.equal(r.direction("total",r.seasonal("total",boundary).current).side,null);
assert.equal(JSON.stringify(s),before);
console.log("PASS six independent signals, combination scenarios, matched weeks and missing data");

const weekFixture={kpis:{latest_date:"2025-02-01"},
  eiaDates:["2024-12-27","2025-01-03","2025-01-10","2025-01-17","2025-01-31","2025-02-07"],
  eiaWeekly:{total:[100,101,null,103,105,300],spr:[30,31,32,33,34,35]}};
const history=r.weeklyHistory("total",1,weekFixture);
assert.equal(history[0].date,"2025-01-03");
assert.equal(history[0].change,1); // use prior week even if outside the selected window
assert.equal(history.at(-1).date,"2025-01-31");
assert.equal(history.at(-1).change,null); // missing date
assert.equal(history.find(p=>p.date==="2025-01-17").change,null); // missing value
near(r.weeklyHistory("spr",1,weekFixture)[0].share,31/132*100);
assert.equal(r.weeklyHistory("spr",1,weekFixture)[1].share,null);
assert.equal(r.weeklyHistory("absent",0,weekFixture).length,0);
const oecdFixture={kpis:{latest_date:"2026-02-03"},
  oecdMonths:["2026-03","2026-02","2025-02","2024-02","2023-02"],
  oecdCrude:[999,300,210,220,260],oecdProducts:[888,200,250,200,190],oecdTotal:[1887,501,460,420,450]};
const monthly=r.monthlyStocks(oecdFixture);
assert.equal(monthly.latest.date,"2026-02");
assert.equal(monthly.latest.oecdTotal,501); // retain reported total, not rounded component sum
assert.equal(monthly.previous,undefined);
assert.equal(monthly.dates.length,37);
near(monthly.avg,230);
assert.equal(monthly.years[0].values[2],null);
assert.equal(r.monthlyStocks({...oecdFixture,oecdCrude:[999,300,210,null,260]}).avg,null);
assert.equal(r.monthlyStocks({...oecdFixture,oecdMonths:[]}),null);
assert.equal(JSON.stringify(s),before);
console.log("PASS weekly boundary, missing weeks, SPR share, OECD monthly coverage and sample guards");

// SPR is measured on the last Friday. Check every closing date independently.
assert(!Object.keys(s).some(k=>k.startsWith("usSpr")));
const sprDays=new Map(s.eiaDates.map((d,i)=>[d,s.eiaWeekly.spr[i]]));
const monthEnds=r.sprMonthEnds(s);
assert(monthEnds.length>0);
for(const row of monthEnds){
  const [y,m]=row.month.split("-").map(Number);
  const end=new Date(Date.UTC(y,m,0));
  while(end.getUTCDay()!==5)end.setUTCDate(end.getUTCDate()-1);
  assert.equal(row.closing,end.toISOString().slice(0,10));
  if(row.status==="partial"){
    assert.equal(row,monthEnds.at(-1));
    assert(row.date<row.closing);
    assert.equal(row.value,sprDays.get(row.date));
  }else{
    assert.equal(row.value,sprDays.get(row.closing)??null);
    if(row.value!=null)assert.equal(row.date,row.closing);
  }
}
const sprFixture=(dates,spr)=>({eiaDates:dates,eiaWeekly:{spr},kpis:{latest_date:dates.at(-1)}});
const y=+monthEnds.at(-1).month.slice(0,4);
const fridays=[];
for(let d=Date.UTC(y-1,11,1);d<Date.UTC(y+1,0,1);d+=86400000){
  if(new Date(d).getUTCDay()===5)fridays.push(new Date(d).toISOString().slice(0,10));
}
const vals=fridays.map((_,i)=>300+i);
const src=sprFixture(fridays,vals);
const annual=r.sprMonthEnds(src);
assert.equal(annual.length,13);
assert(annual.every(t=>t.status==="closed"&&t.value===vals[fridays.indexOf(t.closing)]));
assert.equal(r.sprMonthEnds(src,1).length,1);
assert.equal(r.sprMonthEnds(sprFixture(fridays.slice(0,2),vals.slice(0,2)))[0].status,"partial");
const closing=fridays.indexOf(annual[0].closing);
const drop=a=>a.filter((_,i)=>i!==closing);
assert.equal(r.sprMonthEnds(sprFixture(drop(fridays),drop(vals)))[0].value,null);
vals[closing]=null;
assert.equal(r.sprMonthEnds(src)[0].status,"missing");
vals[closing]=222.345;
assert.equal(r.sprMonthEnds(src)[0].value,222.345);
vals[closing-1]=null;
assert.equal(r.sprMonthEnds(src)[0].value,222.345);
console.log("PASS SPR month ends, partial months, missing weeks and revisions",monthEnds.length);
