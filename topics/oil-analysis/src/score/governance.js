// All weights are percentages. A derived family has exactly one scoring owner.
const RiskRules = (() => {
  const weights={supply:25,demand:20,geo:20,macro:20,other:15};
  const registry={
    supply:{commercial:20,oecd:15,world:30,spare:25,rigOil:10},
    demand:{gasUse:20,gasStock:10,processing:15,imports:15,util:15,pmi:15,weoRevision:10},
    geo:{ovx:35,basis:25,term:25,premiumChange:15},
    macro:{usd:40,yield10:25,policy:20,curve:15},
    other:{rv:35,jumps:30,tail:20,acceleration:15}
  };
  function owners(groups){
    const result=new Map();
    for(const [group,items] of Object.entries(groups)){
      let sum=0;
      for(const [id,w] of Object.entries(items)){
        if(result.has(id)||!(w>0))throw Error("Invalid or duplicated risk family "+id);
        result.set(id,group);
        sum+=w;
      }
      if(Math.abs(sum-100)>1e-8)throw Error("Invalid risk weights "+group);
    }
    return result;
  }
  const owner=owners(registry);
  owners({composite:weights});
  const feeds={
    commercial:"eiaWeekly.total",oecd:"oecdCrude",world:"steoWorldMonthly",spare:"opecSpare",rigOil:"rigDetail.Oil",
    gasUse:"eiaWeekly.gasSupplied",gasStock:"eiaWeekly.gasinv",processing:"cnProc",imports:"cnImport",
    util:"eiaWeekly.util",pmi:"pmiUS+pmiChina+pmiEuro",weoRevision:"imfWoeGrowth.revision",
    ovx:"ovx.level",basis:"brent-wti",term:"brentTermMeta.records",premiumChange:"ovx.change5",
    usd:"macroNative.dxy",yield10:"macroNative.dgs10.change20",policy:"macroNative.dff.change60",
    curve:"macroNative.dgs10-dff.change20",rv:"brent.rv20",jumps:"brent.jumps20",
    tail:"brent.maxAbs20",acceleration:"brent.vol5-vol15"
  };
  if(new Set([...owner.keys()].map(id=>feeds[id])).size!==owner.size||
     [...owner.keys()].some(id=>!feeds[id]))throw Error("Missing or repeated risk input");
  function frequency(id){
    if(["commercial","gasUse","gasStock","util"].includes(id))return "week";
    if(id==="oecd")return "oecd";
    if(id==="weoRevision")return "weo";
    if(["world","spare","rigOil","processing","imports","pmi"].includes(id))return "month";
    return "daily";
  }
  const day=86400000;
  const valid=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const shift=(d,n)=>new Date(Date.parse(d)+n*day).toISOString().slice(0,10);
  // No fabricated release timestamps. Estimates are not historical vintages.
  function timing(period,end,kind="daily",published=null,forecast=false){
    const monthly=["month","oecd","weo"].includes(kind);
    const first=monthly?period+"-01":period;
    if(!valid(first)||!valid(end)||(published!==null&&!valid(published)))return {status:"invalid"};
    const obs=monthly?new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).toISOString().slice(0,10):first;
    const [lag,warn,max]={daily:[0,3,7],week:[5,10,14],month:[15,45,75],oecd:[45,65,95],weo:[0,75,120]}[kind];
    if(published&&published<(kind==="weo"?first:obs))return {status:"invalid"};
    const available=published??shift(obs,lag),age=(Date.parse(end)-Date.parse(obs))/day;
    const status=forecast?"forecast":(age<0&&!(kind==="weo"&&published))||available>end?"unreleased":age>max?"expired":age>warn?"lagged":"ok";
    return {period,published,available,estimated:published===null,age,status};
  }
  function unique(rows){
    const map=new Map();
    for(const row of rows){
      if(!owner.has(row.id))continue;
      const old=map.get(row.id);
      if(!old)map.set(row.id,row);
      else if(old.status==="conflict"||["period","value","score","status","available"].some(k=>old[k]!==row[k]))
        map.set(row.id,{id:row.id,status:"conflict"});
    }
    return map;
  }
  return {registry,weights,feeds,frequency,owners,unique,timing,valid,shift};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=RiskRules;
