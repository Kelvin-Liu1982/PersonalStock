// Shared scoring engine. Independent of module signals and UI state.
const RiskEngine = ((rules)=>{
  const {timing,valid,shift,registry,weights,unique}=rules;
  const finite=Number.isFinite;
  const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const sd=a=>{const m=mean(a);return Math.sqrt(mean(a.map(v=>(v-m)**2)))};
  const clip=v=>Math.min(100,Math.max(0,v));
  const intensity=(v,scale)=>100*-Math.expm1(-Math.abs(v)/scale);
  const good=t=>t?.status==="ok"||t?.status==="lagged";
  const month=(m,n)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1+n,1)).toISOString().slice(0,7);
  const pct=(a,b)=>finite(a)&&finite(b)&&b>0?100*(a/b-1):null;
  const span=(a,n,maxDays)=>a.length>=n&&shift(a.at(-n).period,maxDays)>=a.at(-1).period;
  function aggregate(rows,end){
    const byId=unique(rows),dims={};
    let coverage=0,score=0;
    for(const [dim,families] of Object.entries(registry)){
      let used=0,sum=0;
      const items=Object.entries(families).map(([id,weight])=>{
        let row=byId.get(id)??{id,status:"missing"};
        if(good(row)){
          const check=timing(row.period,end,rules.frequency(id),row.published??null);
          if(!good(check))row={...row,status:check.status};
        }
        const usable=good(row)&&finite(row.score)&&row.score>=0&&row.score<=100&&valid(row.available)&&row.available<=end;
        if(usable){used+=weight;sum+=row.score*weight}
        return {...row,source:rules.feeds[id],weight,score:usable?row.score:null,used:usable};
      });
      const value=used>=50?sum/used:null;
      const contribution=value===null?null:value*weights[dim]/100;
      for(const item of items)item.effectiveWeight=item.used&&value!==null?item.weight/used*weights[dim]:0;
      dims[dim]={score:value,weight:weights[dim],coverage:used,contribution,items};
      coverage+=weights[dim]*used/100;
      score+=contribution??0;
    }
    const ready=coverage>=80&&Object.values(dims).every(d=>d.score!==null);
    return {asOf:end,horizonSessions:20,
      status:!ready?"insufficient":coverage<100?"partial":"complete",
      coverage,score:ready?score:null,dims};
  }

  function evaluate(s,end=s.kpis?.latest_date,cache=null){
    if(!valid(end))return aggregate([],null);
    const rows=[],excluded={};
    const publications={};
    for(const v of s.imfWoeMeta?.vintages??[]){
      const date=v.label?.match(/(\d{4}) 年 (\d{1,2}) 月 (\d{1,2}) 日/);
      if(date)publications[v.key]=date.slice(1).map(x=>x.padStart(2,"0")).join("-");
    }
    // Only native observations enter the windows. Equal duplicate periods collapse.
    function series(id,dates=[],values=[],kind="daily",forecastStart=null){
      // Cache native observations only for this immutable snapshot. At each cutoff
      // recheck release dates and recompute the age of the last eligible point.
      if(cache?.has(id)){
        const history=cache.get(id).filter(t=>t.available<=end&&t.period<=end);
        const last=history.at(-1);
        if(last)history[history.length-1]={...last,...timing(last.period,end,kind,last.published)};
        return history;
      }
      const map=new Map();
      if(!Array.isArray(dates)||!Array.isArray(values))return [];
      for(let i=0;i<dates.length;i++){
        const period=dates[i],value=values[i];
        if(!finite(value))continue;
        const t=timing(period,end,kind,s.riskPublished?.[id]?.[period]??(kind==="weo"?publications[period]:null)??null,
          forecastStart!==null&&period>=forecastStart);
        if(!good(t)&&t.status!=="expired"){
          const counts=excluded[id]??={};
          counts[t.status]=(counts[t.status]??0)+1;
          continue;
        }
        const old=map.get(period);
        if(old&&old.value!==value)map.set(period,{...t,value:null,status:"conflict"});
        else map.set(period,{...t,value});
      }
      const sorted=[...map.values()].sort((a,b)=>a.period.localeCompare(b.period));
      const conflict=sorted.findLastIndex(x=>x.status==="conflict");
      if(cache&&conflict<0)cache.set(id,sorted);
      return conflict===sorted.length-1?sorted.slice(-1):sorted.slice(conflict+1);
    }
    function add(id,t,value,score,detail={}){
      const status=!t?"missing":!good(t)?t.status:finite(value)&&finite(score)?"ok":"insufficient";
      rows.push({id,...t,status:status==="ok"?t.status:status,value:finite(value)?value:null,
        score:status==="ok"?clip(score):null,...detail});
    }
    function scaled(id,t,v,k,detail){add(id,t,v,finite(v)?intensity(v,k):null,detail)}
    const at=(a,offset)=>a.find(x=>x.period===month(a.at(-1).period,offset))?.value;
    // Seasonal reference: one nearest reporting week per prior year, never a filled day.
    function weekly(id,key,scale){
      const a=series(id,s.eiaDates,s.eiaWeekly?.[key],"week"),t=a.at(-1);
      if(!good(t))return add(id,t);
      const byDate=new Map(a.map(x=>[x.period,x.value]));
      const ref=[];
      for(let i=1;i<=5;i++){
        const anniversary=new Date(t.period);
        anniversary.setUTCFullYear(anniversary.getUTCFullYear()-i);
        const d=anniversary.toISOString().slice(0,10);
        const v=[0,-1,1,-2,2,-3,3].map(n=>byDate.get(shift(d,n))).find(finite);
        if(finite(v))ref.push(v);
      }
      const gap=ref.length>=3?(id==="util"?t.value-mean(ref):pct(t.value,mean(ref))):null;
      scaled(id,t,gap,scale,{years:ref.length,unit:id==="util"?"pp":"%"});
    }
    weekly("commercial","total",12);
    weekly("gasUse","gasSupplied",10);
    weekly("gasStock","gasinv",12);
    weekly("util","util",10);

    const oecd=series("oecd",s.oecdMonths,s.oecdCrude,"oecd");
    const refs=[-12,-24,-36,-48,-60].map(n=>at(oecd,n)).filter(finite);
    scaled("oecd",oecd.at(-1),refs.length>=2?pct(oecd.at(-1)?.value,mean(refs)):null,10,{years:refs.length});
    const boundaries=[s.steoForecastStart,valid(s.steoLastHistorical+"-01")?month(s.steoLastHistorical,1):null];
    const boundary=boundaries.filter(m=>valid(m+"-01")).sort()[0];
    const world=boundary?series("world",s.steoMonths,s.steoWorldMonthly,"month",boundary):[];
    scaled("world",world.at(-1),pct(world.at(-1)?.value,at(world,-3)),4);
    const spare=boundary?series("spare",s.opecSpareMonths,s.opecSpare,"month",boundary):[];
    const cap=spare.at(-1);
    add("spare",cap,cap?.value,cap&&cap.value>=0?100/(1+Math.exp((cap.value-2)/.8)):null);
    const rig=s.rigDetail;
    const oil=series("rigOil",rig?.months,(rig?.months??[]).map((_,i)=>{
      const parts=(rig.countries??[]).map(c=>c.values?.[i]).filter(Boolean);
      if(!parts.length||!parts.every(v=>v.slice(0,3).length===3&&v.slice(0,3).every(finite)))return null;
      const sum=parts.reduce((a,v)=>a+v[0]+v[1]+v[2],0);
      return Math.abs(sum-rig.totals?.[i])<.1?parts.reduce((a,v)=>a+v[0],0):null;
    }),"month");
    scaled("rigOil",oil.at(-1),pct(oil.at(-1)?.value,at(oil,-6)),20);

    for(const [id,key] of [["processing","cnProc"],["imports","cnImport"]]){
      const months=s[key+"Months"]??[];
      const daily=months.map((m,i)=>{
        if(!valid(m+"-01"))return null;
        const v=s[key]?.[i];
        return finite(v)?v/new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate():null;
      });
      const a=series(id,months,daily,"month"),t=a.at(-1);
      const joint=id==="processing"&&/-(01|02)$/.test(t?.period);
      const estimate=id==="imports"&&/2026-03\/04\/05 为预估值/.test(s.cnImportMeta)&&t&&
        [t.period,month(t.period,-12)].some(m=>/^2026-0[345]$/.test(m));
      if(joint||estimate)add(id,{...t,status:joint?"joint":"estimate"});
      else scaled(id,t,pct(t?.value,at(a,-12)),15);
    }
    const pmi=series("pmi",s.pmiMonths,(s.pmiMonths??[]).map((_,i)=>{
      const v=[s.pmiChina?.[i],s.pmiUS?.[i],s.pmiEuro?.[i]];
      return v.every(finite)?mean(v)-50:null;
    }),"month");
    scaled("pmi",pmi.at(-1),pmi.at(-1)?.value,5);
    const year=end.slice(0,4);
    const weo=series("weoRevision",s.imfWoeMonths,s["imfWoe"+year+"Growth"],"weo");
    const revision=weo.length>=2&&weo.at(-2).period<weo.at(-1).period&&weo.at(-2).period>=month(weo.at(-1).period,-4)?weo.at(-1).value-weo.at(-2).value:null;
    scaled("weoRevision",weo.at(-1),revision,.5,{forecastYear:year,source:"published revision"});

    const index=new Map((s.dates??[]).map((d,i)=>[d,i]));
    function observed(id,key,fn){
      const dates=s.geoObservations?.[key]??[];
      return series(id,dates,dates.map(d=>fn(index.get(d))));
    }
    const ovx=observed("ovx","ovx",i=>s.ovx?.[i]);
    const fear=ovx.at(-1);
    add("ovx",fear,fear?.value,fear&&fear.value>=0?100/(1+Math.exp((40-fear.value)/9)):null);
    const basis=observed("basis","spot",i=>finite(s.brent?.[i])&&finite(s.wti?.[i])?s.brent[i]-s.wti[i]:null);
    const bw=basis.at(-1);
    const history=basis.slice(-253,-1).map(x=>x.value);
    const z=history.length>=60&&sd(history)>1e-8?(bw.value-mean(history))/sd(history):null;
    scaled("basis",bw,z,2,{samples:history.length});
    const records=s.brentTermMeta?.records??{};
    const term=series("term",Object.keys(records),Object.values(records).map(r=>
      r&&!r.substitute&&finite(r.front)&&finite(r.far)?r.front-r.far:null));
    const front=term.at(-1);
    scaled("term",front,front?.value,12);
    // Speed of repricing, not a second vote for the level of OVX.
    scaled("premiumChange",fear,span(ovx,6,12)?fear.value-ovx.at(-6).value:null,10);

    function native(key,id){
      const raw=s.macroNative?.[key]?.values??{};
      return series(id,Object.keys(raw),Object.values(raw));
    }
    const usd=native("dxy","usd"),yields=native("dgs10","yield10"),rates=native("dff","policy");
    const dollar=usd.at(-1),levels=usd.slice(-252).map(t=>t.value);
    const levelZ=levels.length>=60&&sd(levels)>1e-8?(dollar.value-mean(levels))/sd(levels):null;
    const change=span(usd,21,40)?pct(dollar.value,usd.at(-21).value):null;
    add("usd",dollar,levelZ,finite(levelZ)&&finite(change)?
      .5*intensity(levelZ,2)+.5*intensity(change,4):null,{change20:change,samples:levels.length});
    const move=(a,n,max)=>span(a,n+1,max)?a.at(-1).value-a.at(-n-1).value:null;
    scaled("yield10",yields.at(-1),move(yields,20,40),.6);
    scaled("policy",rates.at(-1),move(rates,60,100),.75);
    const rateMap=new Map(rates.map(t=>[t.period,t]));
    const curve=yields.filter(t=>rateMap.has(t.period)).map(t=>{
      const r=rateMap.get(t.period);
      return {...t,available:r.available>t.available?r.available:t.available,
        estimated:r.estimated||t.estimated,value:t.value-r.value};
    });
    scaled("curve",curve.at(-1),move(curve,20,40),.6);

    const brent=observed("brent","brent",i=>s.brent?.[i]);
    const last=brent.at(-1),prices=brent.slice(-21);
    const returns=prices.slice(1).map((t,i)=>pct(t.value,prices[i].value));
    const ok=span(prices,21,36)&&returns.every(finite)&&prices.slice(1).every((t,i)=>shift(prices[i].period,5)>=t.period);
    const rv=ok?sd(returns)*Math.sqrt(252):null;
    scaled("rv",last,rv,55);
    scaled("jumps",last,ok?returns.filter(x=>Math.abs(x)>2.5).length:null,5);
    scaled("tail",last,ok?Math.max(...returns.map(Math.abs)):null,8);
    const speed=ok?(sd(returns.slice(-5))-sd(returns.slice(0,-5)))*Math.sqrt(252):null;
    scaled("acceleration",last,finite(speed)?Math.max(0,speed):null,30);
    const result=aggregate(rows,end);
    const used=Object.values(result.dims).flatMap(d=>d.items).filter(t=>t.used);
    return {...result,excluded,quality:{used:used.length,estimatedAvailability:used.filter(t=>t.estimated).length,
      lagged:used.filter(t=>t.status==="lagged").map(t=>t.id),snapshotBuilt:s.meta?.built??null}};
  }
  function history(s){
    const end=s.kpis.latest_date;
    const cache=new Map();
    const risk=evaluate(s,end,cache);
    const dates=new Set(s.geoObservations?.brent??[]);
    dates.add(end);
    const empty=()=>Array(s.dates.length).fill(null);
    const composite=empty(),geoParts=empty();
    const dims=Object.fromEntries(Object.keys(weights).map(k=>[k,empty()]));
    s.dates.forEach((date,i)=>{
      if(date>end||!dates.has(date))return;
      const row=date===end?risk:evaluate(s,date,cache);
      composite[i]=row.score;
      for(const [key,dim] of Object.entries(row.dims))dims[key][i]=dim.score;
      const geo=row.dims.geo;
      if(geo.score!==null){
        geoParts[i]=Object.fromEntries(geo.items.map(t=>[t.id,t.used?t.score*t.weight/geo.coverage:null]));
      }
    });
    return {risk,composite,dims,geoParts};
  }
  return {evaluate,aggregate,history};
})(typeof RiskRules==="undefined"?require("./governance"):RiskRules);
if(typeof module!=="undefined"&&module.exports)module.exports=RiskEngine;
