  // Shared calendar, transforms and estimates for the two research panels.
  const corrStats=(()=>{
    const fields={
      brent:["Brent","Brent","美元/桶","return",["Brent"]],
      wti:["WTI","WTI","美元/桶","return",["WTI"]],
      spread_bw:["B−W","Brent−WTI 价差","美元/桶","delta",["Brent","WTI"]],
      crack:["汽油价差","汽油零售−WTI","美元/桶","delta",["WTI","汽油周价"]],
      dxy:["美元","广义美元指数","点","return",["美元"]],
      dgs10:["10Y","10 年期美债收益率","%","rate",["10Y"]],
      dff:["DFF","联邦基金有效利率","%","rate",["DFF"]],
      spread:["10Y−DFF","10Y−DFF 利差","bp","delta",["10Y","DFF"]],
      vol20:["RV20","Brent 已实现波动率","%","delta",["Brent"]],
      ovx:["OVX","OVX 隐含波动率指数","点","delta",["OVX"]]
    };
    const keys=Object.keys(fields),factors=["dxy","dgs10","dff","spread"];
    const modes={daily:"日度变化",weekly:"周度变化",level:"水平值",diff:"统一差分"};
    const windows=m=>m==="weekly"?[13,26,52,104]:[20,60,120,252];
    const name=k=>fields[k][1];
    function unit(k,m){
      const [, ,u,kind]=fields[k];
      if(m==="level")return u;
      if(m==="diff")return u==="%"?"百分点":u;
      if(kind==="return")return "%";
      return kind==="rate"?"bp":u==="%"?"百分点":u;
    }
    function transform(k,v,b,m){
      if(!finite(v))return null;
      if(m==="level")return v;
      if(!finite(b))return null;
      if(m==="diff")return v-b;
      if(fields[k][3]==="return")return b>0&&v>0?(v/b-1)*100:null;
      return fields[k][3]==="rate"?Math.round((v-b)*1e8)/1e6:v-b;
    }
    function source(s=STATE){
      const dates=s.dates,end=s.kpis?.latest_date||dates.at(-1),geo=s.geoObservations||{};
      const index=new Map(dates.map((d,i)=>[d,i]));
      const calendar=k=>geo[k]??s.meta?.observations?.[k]??(s.meta?.calendarApprox?[]:(s.sessions[k]||[]).map(i=>dates[i]));
      const maps=Object.fromEntries(keys.map(k=>[k,new Map()]));
      const add=(k,d,v)=>{if(d<=end&&d>=dates[0]&&finite(v))maps[k].set(d,v)};
      for(const k of ["brent","wti","ovx"]){
        for(const d of calendar(k))add(k,d,s[k]?.[index.get(d)]);
      }
      for(const k of ["dxy","dff","dgs10"]){
        const values=s.macroNative?.[k]?.values;
        if(values)for(const [d,v] of Object.entries(values))add(k,d,v);
        else if(!s.macroNative)for(const d of calendar(k))add(k,d,s[k]?.[index.get(d)]);
      }
      for(const [d,v] of maps.dgs10)if(maps.dff.has(d))add("spread",d,Math.round((v-maps.dff.get(d))*1e8)/1e6);
      for(const [d,v] of maps.wti){
        if(maps.brent.has(d))add("spread_bw",d,maps.brent.get(d)-v);
        add("crack",d,s.crack?.[index.get(d)]);
      }
      if(s.dims?.other)for(const t of other.model(s).rows)add("vol20",t.d,t.rv20);
      // DFF is published on weekends. Non-trading days do not enter the coverage denominator.
      const days=dates.filter(d=>d<=end&&![0,6].includes(new Date(d).getUTCDay()));
      return {maps,days,end,index,meta:s.macroNative||{}};
    }
    function pair(db,y,x,mode="daily",common=false){
      const {maps,days,end}=db,scope=common?keys:[y,x];
      const axis=!common&&x==="dff"&&y==="dff"?"dff":scope.some(k=>fields[k][4].includes("Brent"))?"brent":
        scope.some(k=>fields[k][4].includes("WTI"))?"wti":scope.includes("ovx")?"ovx":
        scope.includes("dxy")?"dxy":"dgs10";
      const sequence=new Map(),rejected=[],matched=[];
      const weekly=mode==="weekly",weeks=new Map(),candidate=new Map();
      const fridayOf=d=>iso(Date.parse(d)+(5-new Date(d).getUTCDay())*day);
      for(const date of days){
        if(maps[axis].has(date))sequence.set(date,sequence.size);
        const missing=scope.filter(k=>!maps[k].has(date));
        if(!missing.length)matched.push(date);
        if(!maps[axis].has(date))continue;
        if(weekly){
          const fri=fridayOf(date);
          candidate.set(fri,date);
          if(!missing.length&&fri<=end)weeks.set(fri,date);
        }else if(missing.length)rejected.push({date,reason:missing.map(k=>fields[k][0]).join("、")+" 缺观测"});
      }
      // Count at most one exclusion per week, including an unfinished terminal week.
      for(const [fri,date] of candidate){
        if(!weeks.has(fri))rejected.push({date,reason:fri>end?"本周未结束":"本周无共同观测"});
      }
      const sampled=weekly?[...weeks.values()]:matched,fridays=[...weeks.keys()];
      const points=[];
      for(const [i,date] of sampled.entries()){
        const prev=sampled[i-1];
        if(mode!=="level"){
          const gap=(Date.parse(date)-Date.parse(prev))/day;
          const skip=weekly?Date.parse(fridays[i])-Date.parse(fridays[i-1])!==7*day||gap>11:
            gap>5||sequence.get(date)-sequence.get(prev)!==1;
          if(!prev||skip){rejected.push({date,reason:!prev?"缺少基期":"非连续配对"});continue}
        }
        const read=k=>transform(k,maps[k].get(date),maps[k].get(prev),mode);
        const u=read(x),v=read(y);
        if(!finite(u)||!finite(v)){rejected.push({date,reason:"基期不适用"});continue}
        points.push({date,prev:mode==="level"?date:prev,x:u,y:v,x0:maps[x].get(date),y0:maps[y].get(date)});
      }
      return {points,rejected,matched,axis};
    }
    function ranks(xs){
      const items=xs.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v),out=[];
      for(let i=0;i<items.length;){
        let j=i+1;
        while(j<items.length&&items[j].v===items[i].v)j++;
        for(let n=i;n<j;n++)out[items[n].i]=(i+j+1)/2;
        i=j;
      }
      return out;
    }
    function estimate(points,mode="daily",method="pearson",size=0){
      const n=points.length,min=windows(mode)[0];
      const empty=reason=>({n,r:null,r2:null,slope:null,alpha:null,fit:[],reason});
      if(n<Math.max(min,size))return empty("不足 "+Math.max(min,size)+" 组");
      if(size&&Date.parse(points.at(-1).date)-Date.parse(points[0].date)>day*size*(mode==="weekly"?10:2))return empty("窗口跨度过长");
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
      const changes=a=>a.reduce((z,v,i)=>z+Number(mode==="level"?i>0&&v!==a[i-1]:v!==0),0);
      const nz=Math.min(changes(xs),changes(ys));
      if(xs.every(v=>v===xs[0])||ys.every(v=>v===ys[0]))return empty("序列恒定");
      if(nz<3)return empty("非零变化不足 3 次");
      const ols=regression(points);
      if(!finite(ols.r))return empty("方差不足");
      const [lo,hi]=ols.fit,slope=(hi.y-lo.y)/(hi.x-lo.x);
      const r=method==="spearman"?pearson(ranks(xs),ranks(ys)):ols.r;
      return {...ols,pearson:ols.r,r,slope,alpha:lo.y-lo.x*slope,nz,reason:""};
    }
    function roll(points,n,mode="daily",method="pearson",start=""){
      return points.flatMap((p,i)=>{
        if(p.date<start)return [];
        const est=estimate(points.slice(Math.max(0,i+1-n),i+1),mode,method,n);
        return [{date:p.date,n:est.n,r:est.r,slope:est.slope,reason:est.reason}];
      });
    }
    function warnings(db,y,x,mode,last){
      const out=[],shared=fields[x][4].filter(v=>fields[y][4].includes(v));
      if(shared.length)out.push("共同计算成分含 "+shared.join("、")+"，相关性可能来自指标构造。");
      if([x,y].includes("crack"))out.push("汽油周价沿用至下次更新，日度价差变化可能主要来自 WTI。");
      if([x,y].includes("dff"))out.push("DFF 变动稀疏，少数观测可能主导结果。");
      if(mode==="level")out.push("水平值可能受共同趋势影响。");
      if([x,y].some(k=>k==="spread"?db.meta.dff?.cached||db.meta.dgs10?.cached:db.meta[k]?.cached))out.push("宏观序列使用缓存。");
      if(last&&Date.parse(db.end)-Date.parse(last)>(mode==="weekly"?14:7)*day)out.push("最新有效配对滞后，仅供历史对照。");
      return out;
    }
    return {fields,keys,factors,modes,windows,name,unit,transform,source,pair,estimate,roll,warnings};
  })();
  function pairSeries(y,x,mode,s=STATE){
    return corrStats.pair(corrStats.source(s),y,x,mode).points;
  }
  function rolling(points,n,start){
    return corrStats.roll(points,n,"daily","pearson",start);
  }
