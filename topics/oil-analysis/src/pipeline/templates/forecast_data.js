  const forecastData=(()=>{
    const agencies=[["IEA","ieaOmr","OMR"],["OPEC","opecMomr","MOMR"],["EIA","eiaSteo","STEO"]];
    const ym=/^\d{4}-(0[1-9]|1[012])$/,year=/^\d{4}$/;
    const shift=(m,n)=>iso(Date.UTC(+m.slice(0,4),+m.slice(5)-1+n,1)).slice(0,7);
    const yearsOf=(s,re)=>Object.keys(s).map(k=>k.match(re)?.[1]).filter(Boolean).sort();
    const list=a=>Array.isArray(a)?a:[];
    const sub=(v,b)=>finite(v)&&finite(b)?Math.round((v-b)*1e8)/1e8:null;
    // Keep missing calendar periods. Reject ambiguous duplicate issues and misaligned arrays.
    function panel(months,columns,end,step=1,published={}){
      const index=new Map(),errors=[];
      list(months).forEach((m,i)=>{
        if(typeof m!=="string"||!ym.test(m)||+m.slice(0,4)<1900||+m.slice(0,4)>2200||(step===3&&![1,4,7,10].includes(+m.slice(5)))){errors.push("期次无效");return}
        if(m>end.slice(0,7))return;
        const d=published?.[m];
        if(d){
          if(!/^\d{4}-\d\d-\d\d$/.test(d)||!finite(Date.parse(d))||iso(Date.parse(d))!==d){errors.push(m+" 发布日异常");return}
          if(d>end)return;
        }
        if(index.has(m)){index.set(m,-1);errors.push(m+" 重复");return}
        index.set(m,i);
      });
      const issues=[...index.keys()].sort(),labels=[];
      if(issues.length)for(let m=issues[0];m<=issues.at(-1);m=shift(m,step))labels.push(m);
      const years=Object.keys(columns).filter(k=>year.test(k)).sort();
      const values={};
      for(const y of years){
        const a=list(columns[y]);
        if(a.length!==list(months).length)errors.push(y+" 年记录长度异常");
        values[y]=Object.fromEntries(labels.map(m=>{
          const v=a[index.get(m)];
          return [m,a.length===list(months).length&&finite(v)?v:null];
        }));
      }
      const get=(y,m)=>values[y]?.[m]??null;
      const change=(y,m,n=1)=>{
        if(!m)return null;
        for(let i=0;i<=n;i++)if(!finite(get(y,shift(m,-step*i))))return null;
        return sub(get(y,m),get(y,shift(m,-step*n)));
      };
      const latest=labels.filter(m=>years.some(y=>finite(get(y,m)))).at(-1);
      return {labels,years,get,change,latest,step,errors,published:published||{}};
    }
    function stats(values){
      const a=values.filter(finite).sort((a,b)=>a-b);
      return a.length===3?{avg:mean(a),median:a[1],range:sub(a[2],a[0]),min:a[0],max:a[2]}:
        {avg:null,median:null,range:null,min:null,max:null};
    }
    function streak(r,y,m){
      const first=r.change(y,m);
      if(!finite(first)||first===0)return first;
      let n=0;
      while(Math.sign(r.change(y,shift(m,-n)))===Math.sign(first))n++;
      return Math.sign(first)*n;
    }
    function status(r,end){
      if(!r?.latest)return "暂无收录";
      const m=end.slice(0,7);
      return m>=shift(r.latest,2*r.step)?"待核验":m>=shift(r.latest,r.step)?"进入更新月":"已收录";
    }
    function model(s=STATE,mode="common"){
      const end=s.kpis?.latest_date||s.dates?.at(-1)||"0001-01-01",now=end.slice(0,4),dates=s.forecastPublished||{};
      const years=[...new Set(yearsOf(s,/^(?:ieaOmr|opecMomr|eiaSteo)(\d{4})Demand$/))];
      const cols=(ys,f)=>Object.fromEntries(ys.map(y=>[y,f(y)]));
      const records=agencies.map(([name,prefix,report])=>({name,report,
        ...panel(s[prefix+"Months"],cols(years.filter(y=>prefix+y+"Demand" in s),y=>s[prefix+y+"Demand"]),end,1,dates[prefix])}));
      const all=records.flatMap(r=>r.labels).sort(),months=[];
      if(all.length)for(let m=all[0];m<=all.at(-1);m=shift(m,1))months.push(m);
      const at=(y,m)=>stats(records.map(r=>r.get(y,m)));
      const metrics=years.map(year=>{
        const common=months.filter(m=>finite(at(year,m).avg)).at(-1);
        const issues=records.map(r=>mode==="latest"?r.latest:common);
        const values=records.map((r,i)=>r.get(year,issues[i]));
        const same=!!issues[0]&&issues.every(m=>m===issues[0]);
        return {year,common,issues,values,same,...stats(same?values:[])};
      });
      const focus=metrics.find(t=>t.year===now)||metrics.find(t=>t.year>now)||metrics.at(-1);
      const rows=records.map((r,i)=>({...r,month:focus?.issues[i],values:metrics.map(t=>t.values[i]),
        changes:metrics.map(t=>r.change(t.year,t.issues[i]))}));
      const price=panel(s.eiaSteoPriceMonths,cols(yearsOf(s,/^eiaSteoBrent(\d{4})$/),y=>s["eiaSteoBrent"+y]),end,1,dates.eiaSteoPrice);
      price.actual=cols(price.years,y=>s["eiaSteoBrentActual"+y]?.[y]);
      const imf={};
      for(const [k,v] of Object.entries(s.imfOilByEdition||{})){
        if(!year.test(k)||!v||k>now)continue;
        const p=panel(v.months,v.price||{},end,3,dates.imfOil);
        if(p.latest)imf[k]={...p,actual:v.actual||{}};
      }
      return {source:s,end,now,mode,years,records,months,metrics,rows,at,focus,common:focus?.common,price,imf};
    }
    return {model,panel,status,streak,stats,shift,sub,yearsOf};
  })();
  const compare=forecastData.model;
