// Offline regression checks against the actual embedded data and analysis code.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const source=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context={console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}};
const {r,s}=vm.runInNewContext(source+"\n;({r:Research,s:STATE})",context);
const original=JSON.stringify(s),F=r.forecastData,S=r.forecastSignals,a=F.model(s);
const signal=S.model(a);
for(const u of [-1,0,1])for(const v of [-1,0,1]){
  const result=S.combine(.05*u,v);
  assert.equal(result.side,u===v?u:0);
}
assert.equal(S.combine(.049,4).side,0);
assert.equal(S.combine(-1,-.99).side,0);
assert.equal(S.combine(null,2).side,null);
const {reports,offset,diff}=require("./report_checks"),ref=reports(s);
const eia=ref.agencies[2],price=ref.price,year=s.kpis.latest_date.slice(0,4),next=String(+year+1);
const sign=(x,t)=>x==null?null:Math.abs(x)<t?0:Math.sign(x);
const direction=(x,y)=>x==null||y==null?null:x===y?x:0;
for(const [i,y] of [year,next].entries()){
  const m=eia.issues.findLast(t=>[eia,price].every(p=>Number.isFinite(p.get(y,t))));
  const d=eia.change(y,m),v=price.change(y,m);
  const stale=!!m&&offset(m,2)<=s.kpis.latest_date.slice(0,7);
  for(const actual of [signal.annual[i],S.model(F.model(s,"latest")).annual[i]]){
    assert.equal(actual.y,y);assert.equal(actual.m,m);assert.equal(actual.d,d);assert.equal(actual.v,v);
    assert.equal(actual.stale,stale);
    assert.equal(actual.side,stale?null:direction(sign(d,.05),sign(v,1)));
    if(!ref.agencies.every(p=>Number.isFinite(p.change(y,m))))assert.equal(actual.cross.side,null);
  }
  const issue=ref.common(y);
  const range=t=>ref.stats(y,[t,t,t]).range;
  const dispersion=S.dispersion(a,y,issue);
  if(issue){
    const delta=diff(range(issue),range(offset(issue,-1)));
    assert.equal(dispersion.change,delta);
    assert.equal(dispersion.label,delta===null?"缺少上期极差":delta>0?"分歧扩大":delta<0?"分歧收窄":"极差持平");
  }else assert.equal(dispersion.side,null);
}
assert.equal(signal.price.side,direction(...[year,next].map(y=>sign(price.change(y,price.latest),1))));
const both=ref.common(year,next);
assert.equal(signal.recovery.m,both);
if(both){
  const avg=y=>ref.stats(y,[both,both,both]).avg;
  assert.equal(signal.recovery.sum,diff(avg(year),-avg(next)));
}else assert.equal(signal.recovery.side,null);
const variable=(first,second)=>{
 const months=["2027-01","2027-02","2027-03","2027-04"];
 const data={kpis:{latest_date:"2027-04-30"},eiaSteoPriceMonths:months,eiaSteoBrent2027:[70,71,72,73],eiaSteoBrent2028:[80,79,78,77]};
 for(const key of ["ieaOmr","opecMomr","eiaSteo"]){
  data[key+"Months"]=months;
  data[key+"2027Demand"]=[first-.3,first-.2,first-.1,first];
  data[key+"2028Demand"]=[second+.3,second+.2,second+.1,second];
 }
 return data;
};
for(const [u,v,label] of [[1,2,"持续增长"],[-1,-2,"连续收缩"],[-1,.5,"尚未恢复"],[-1,1,"恢复至基年"],[-1,2,"超过基年"],[1,-1,"次年转弱"]]){
 const m=S.model(F.model(variable(u,v)));
 assert(m.recovery.label.includes(label));assert.equal(m.annual[0].side,1);
 assert.equal(m.annual[1].side,-1);assert.equal(m.annual[1].cross.side,-1);
}
const broken=variable(-1,1);broken.eiaSteoBrent2027[2]=null;
assert.equal(S.model(F.model(broken)).annual[0].side,null);
broken.ieaOmr2027Demand[0]=null;
assert.equal(S.revision(F.model(broken),"2027","2027-04").side,null);
broken.ieaOmrMonths=[];
assert.equal(S.recovery(F.model(broken),"2027").side,null);
assert.equal(S.model(F.model({kpis:s.kpis})).annual[0].side,null);
assert.equal(JSON.stringify(s),original);
console.log("PASS forecast combinations, recovery, dispersion, stale and gap guards, missing reports, state isolation");
