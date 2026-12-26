const assert=require("node:assert/strict");
const {shift,valid}=require("../src/score/governance");
const {evaluate}=require("../src/score/engine");
const finite=Number.isFinite;
const item=(r,id)=>Object.values(r.dims).flatMap(d=>d.items).find(t=>t.id===id);
const monthEnd=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).toISOString().slice(0,10);

// Read the source calendars directly. Do not ask the scoring engine which row to expect.
module.exports=function checkRelease(s,current){
  const end=current.asOf;
  const publication=(id,d,fallback)=>s.riskPublished?.[id]?.[d]??fallback;
  const weekly={commercial:"total",gasStock:"gasinv",gasUse:"gasSupplied",util:"util"};
  for(const [id,key] of Object.entries(weekly)){
    const dates=s.eiaDates.filter((d,i)=>finite(s.eiaWeekly[key][i]));
    const available=d=>publication(id,d,shift(d,5));
    const latest=day=>dates.findLast(d=>d<=day&&available(d)>=d&&available(d)<=day);
    assert(dates.length>=2,id+" needs two actual releases");
    const period=dates.at(-1),release=available(period);
    assert.equal(item(current,id).period,latest(end),id);
    assert(valid(release)&&release>=period);
    for(const day of [shift(release,-1),release,shift(release,1)]){
      const x=item(evaluate(s,day),id);
      assert.equal(x.period,latest(day),id+" @ "+day);
      if(day<release)assert.notEqual(x.period,period);
      else{
        assert.equal(x.period,period);
        assert.equal(x.available,release);
        assert.equal(x.estimated,!s.riskPublished?.[id]?.[period]);
      }
    }
    // Perturb the unreleased input. Even its seasonal references must be unchanged.
    const altered=Array.from(s.eiaWeekly[key]);
    altered[s.eiaDates.indexOf(period)]+=100;
    const prior=shift(release,-1);
    const changed=evaluate({...s,eiaWeekly:{...s.eiaWeekly,[key]:altered}},prior);
    assert.deepEqual(changed,evaluate(s,prior),id+" leaked before publication");
    // Separately cover the estimated lag and an explicit late or early publication.
    for(const delay of [3,5,8]){
      const date=shift(period,delay);
      const published={...s.riskPublished,[id]:delay===5?{}:{[period]:date}};
      const at=day=>item(evaluate({...s,riskPublished:published},day),id);
      assert.notEqual(at(shift(date,-1)).period,period);
      const on=at(date);
      assert.equal(on.period,period);
      assert.equal(on.available,date);
      assert.equal(on.published,delay===5?null:date);
      assert.equal(on.estimated,delay===5);
    }
    const invalid=evaluate({...s,riskPublished:{...s.riskPublished,[id]:{[period]:shift(period,-1)}}},release);
    assert.notEqual(item(invalid,id).period,period);
    console.log("PASS",id,"eligible",latest(end),"latest",period,"available",release);
  }
  const boundary=[s.steoForecastStart,s.steoLastHistorical&&shift(monthEnd(s.steoLastHistorical),1).slice(0,7)].filter(Boolean).sort()[0];
  for(const [id,months,values] of [["world",s.steoMonths,s.steoWorldMonthly],["spare",s.opecSpareMonths,s.opecSpare]]){
    const expected=months.findLast((m,i)=>finite(values[i])&&m<boundary&&publication(id,m,shift(monthEnd(m),15))<=end);
    assert.equal(item(current,id).period,expected,id);
    assert.equal(item(evaluate({...s,steoForecastStart:months[0]},end),id).score,null);
  }
  const labels=new Map(s.imfWoeMeta.vintages.map(v=>{
    const parts=v.label.match(/(\d{4}) 年 (\d+) 月 (\d+) 日/);
    return [v.key,parts&&parts.slice(1).map(x=>x.padStart(2,"0")).join("-")];
  }));
  const weoDate=m=>publication("weoRevision",m,labels.get(m));
  const growth=s["imfWoe"+end.slice(0,4)+"Growth"];
  const month=s.imfWoeMonths.findLast((m,i)=>finite(growth?.[i])&&(weoDate(m)??monthEnd(m))<=end);
  const weo=item(current,"weoRevision");
  assert.equal(weo.period,month);
  if(month){
    const date=weoDate(month);
    assert.equal(weo.published,date??null);
    if(date&&date.slice(0,4)===end.slice(0,4)){
      assert.notEqual(item(evaluate(s,shift(date,-1)),"weoRevision").period,month);
      assert.equal(item(evaluate(s,date),"weoRevision").period,month);
    }
  }
  const usd=s.macroNative?.dxy?.values??{};
  const day=Object.keys(usd).sort().findLast(d=>finite(usd[d])&&d<=end&&publication("usd",d,d)<=end);
  assert.equal(item(current,"usd").period,day);
  const ix=s.sessions.brent.slice(-21);
  const prices=ix.map(i=>s.brent[i]);
  const jumps=prices.slice(1).filter((v,i)=>Math.abs(100*(v/prices[i]-1))>2.5).length;
  const validWindow=ix.length===21&&shift(s.dates[ix[0]],36)>=s.dates[ix.at(-1)]&&
    ix.slice(1).every((i,j)=>s.dates[i]<=shift(s.dates[ix[j]],5));
  assert.equal(item(current,"jumps").value,validWindow?jumps:null);
  console.log("PASS STEO forecast cutoff",boundary,"WEO",month,"USD",day,"Brent jumps",jumps);
};
