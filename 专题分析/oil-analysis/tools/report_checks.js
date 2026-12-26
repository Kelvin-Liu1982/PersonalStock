// Independent issue-by-target lookup from raw columns, without the dashboard model.
const {month,mean}=require("./sample_checks");
const offset=(m,n)=>month(m+"-01",n).slice(0,7);
const diff=(a,b)=>[a,b].every(Number.isFinite)?Number((a-b).toFixed(8)):null;
function reports(s){
  const end=s.kpis.latest_date;
  function table(key,dates,columns,step=1){
    const years=Object.keys(columns).sort(), rows=new Map();
    dates.forEach((m,i)=>{
      const release=s.forecastPublished?.[key]?.[m]||m+"-01";
      if(m>end.slice(0,7)||release>end)return;
      if(rows.has(m))throw Error("duplicate "+key+" "+m);
      rows.set(m,Object.fromEntries(years.map(y=>[y,columns[y][i]??null])));
    });
    const get=(y,m)=>rows.get(m)?.[y]??null;
    const issues=[...rows.keys()].sort().filter(m=>years.some(y=>Number.isFinite(get(y,m))));
    const change=(y,m)=>m?diff(get(y,m),get(y,offset(m,-step))):null;
    return {years,issues,get,change,latest:issues.at(-1)};
  }
  const cols=re=>Object.fromEntries(Object.keys(s).flatMap(k=>re.test(k)?[[k.match(re)[1],s[k]]]:[]));
  const agencies=["ieaOmr","opecMomr","eiaSteo"].map(k=>table(k,s[k+"Months"],cols(new RegExp("^"+k+"([0-9]{4})Demand$"))));
  const price=table("eiaSteoPrice",s.eiaSteoPriceMonths,cols(/^eiaSteoBrent([0-9]{4})$/));
  const imf={};
  for(const [y,v] of Object.entries(s.imfOilByEdition||{})){
    const p=table("imfOil",v.months,v.price,3);
    if(y<=end.slice(0,4)&&p.latest)imf[y]=p;
  }
  const years=[...new Set(agencies.flatMap(a=>a.years))].sort();
  const common=(...targets)=>agencies[0].issues.findLast(m=>targets.every(y=>agencies.every(a=>Number.isFinite(a.get(y,m)))));
  function stats(y,months){
    const v=agencies.map((a,i)=>a.get(y,months[i])).sort((a,b)=>a-b);
    return v.every(Number.isFinite)&&new Set(months).size===1
      ? {avg:mean(v),median:v[1],range:diff(v[2],v[0])}:{avg:null,median:null,range:null};
  }
  return {years,agencies,price,imf,common,stats};
}
module.exports={reports,offset,diff};
