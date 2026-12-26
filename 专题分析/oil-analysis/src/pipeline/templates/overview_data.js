  // Keep missing scores on the Brent calendar so change windows remain aligned.
  const overviewData=(()=>{
    const rel=new Set(["brent","wti","dxy"]);
    function scoreDays(s,end){
      const native=new Set(s.geoObservations?.brent||[]);
      return native.size?s.dates.flatMap((d,i)=>d<=end&&native.has(d)?[i]:[]):(s.sessions?.brent||[]).filter(i=>s.dates[i]<=end);
    }
    function model(s=STATE){
      const end=s.kpis?.latest_date||s.dates.at(-1);
      const safe={...s,kpis:{...s.kpis,latest_date:end},sessions:s.sessions||{},meta:s.meta||{},
        dims:{...s.dims,other:s.dims?.other||[]},ret:s.ret||[],brent:s.brent||[]};
      safe.sessions={brent:[],...safe.sessions};
      const db=corrStats.source(safe),shock=other.model(safe);
      const dates=i=>s.dates[i],sc=scoreDays(s,end);
      const rows=Object.fromEntries(Object.entries(db.maps).map(([k,map])=>[k,[...map].map(([d,v])=>({d,v})).sort((a,b)=>a.d.localeCompare(b.d))]));
      rows.composite=sc.map(i=>({d:dates(i),v:s.composite?.[i]??null}));
      rows.term=Object.keys(s.brentTermMeta?.records||{}).sort().filter(d=>d<=end)
        .map(d=>({d,v:s.brentTerm?.[db.index.get(d)]})).filter(t=>finite(t.v));
      const risk=sc.map(i=>({d:dates(i),v:s.composite?.[i],scores:Object.fromEntries(Object.keys(DRIVER_WEIGHTS).map(k=>[k,s.dims?.[k]?.[i]])),i}));
      return {s:safe,end,rows,risk,shock,db};
    }
    function series(a,k){return a.rows[k]||[]}
    function windowOf(a,k,months){
      const r=series(a,k);
      if(!months||!r.length)return r;
      const start=monthStart(r.at(-1).d,months);
      const i=r.findLastIndex(t=>t.d<=start);
      return r.slice(Math.max(0,i));
    }
    function diff(k,t,b){
      if(!finite(t?.v)||!finite(b?.v))return null;
      return rel.has(k)?b.v>0?(t.v/b.v-1)*100:null:t.v-b.v;
    }
    function move(a,k,n,calendar=false){
      const r=series(a,k),t=r.at(-1);
      if(!t)return null;
      const b=calendar?windowOf(a,k,n)[0]:r.at(-n-1);
      if(calendar&&n&&b?.d>monthStart(t.d,n))return null;
      return diff(k,t,b);
    }
    function history(k,months,a=model()){
      const r=series(a,k),t=r.at(-1);
      if(!finite(t?.v))return null;
      const ref=r.slice(0,-1).filter(x=>finite(x.v)&&(!months||x.d>=monthStart(t.d,months)));
      return {value:t.v,start:ref[0]?.d,end:t.d,n:ref.length,rank:ref.length>=20?rank(t.v,ref.map(x=>x.v)):null};
    }
    function drivers(a,n=1){
      const t=a.risk.at(-1),b=a.risk.at(-1-n);
      return Object.entries(DRIVER_WEIGHTS).map(([key,weight])=>{
        const score=t?.scores[key],old=b?.scores[key],change=finite(old)&&finite(score)?score-old:null;
        return {key,weight,score,points:finite(score)?score*weight:null,change,impact:finite(change)?change*weight:null};
      }).sort((x,y)=>(y.points??-1)-(x.points??-1));
    }
    function status(date,end,days=7){
      if(!date)return "缺失";
      if(date.length===7)return date<monthStart(end,days).slice(0,7)?"待核验":"已收录";
      return Date.parse(end)-Date.parse(date)>days*day?"待核验":"已收录";
    }
    return {scoreDays,model,series,windowOf,diff,move,history,drivers,status,rel};
  })();
  const history=overviewData.history;
