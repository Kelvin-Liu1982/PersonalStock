  // Each topic owns its exact inputs. No score or direction is inferred from prose.
  const analysis=(()=>{
    const cache=new Map(),runs={};
    const groups={
      flow:"steoMonths steoForecastStart steoLastHistorical steoForecastIndex steoWorldMonthly steoOpecMonthly steoNonOpecMonthly steoDoCTotal steoOpecMembers steoDocMembers",
      buffer:"opecSpare opecSpareMonths rigMonths rigWorld rigDetail steoForecastStart risk.dims.supply",
      stock:"oecdMonths oecdCrude oecdProducts oecdTotal oecdDays oecdReportedChanges",
      crude:"eiaDates eiaWeekly.total eiaWeekly.spr eiaWeekly.cushing eiaWeekly.gross",
      fuel:"eiaDates eiaWeekly.gasSupplied eiaWeekly.gasinv eiaWeekly.util",
      china:"cnProcMonths cnProc cnProcMeta cnImportMonths cnImport cnImportMeta",
      lead:"pmiMonths pmiChina pmiEuro pmiUS imfWoeMonths imfWoeMeta",
      market:"dates sessions.brent brent geoObservations.brent meta.calendarApprox",
      grades:"composite dims risk geoParts",
      money:"macroNative dxy dff dgs10 dxy_chg5 dims.macro",
      spread:"wti spread_bw geoObservations.spot geoObservations.wti sessions.wti ovx geoObservations.ovx vol20 brentTerm brentTermMeta",
      fund:"brentCotMeta brentCot dims.geo geoParts",
      pump:"wti crack gas sessions.wti geoObservations.wti",
      forecast:"forecastPublished imfOilByEdition imfOilEditions"
    };
    function memo(s,name,deps,fn){
      const paths=[...new Set(deps.split(" ").flatMap(k=>(groups[k]||k).split(" ")))];
      if(deps.includes("forecast"))paths.push(...Object.keys(s).filter(k=>/^(eiaSteo|ieaOmr|opecMomr|opecWoo|ieaOutlook|eiaAeo)/.test(k)));
      if(deps.includes("lead"))paths.push(...Object.keys(s).filter(k=>/^imfWoe\d{4}Growth$/.test(k)));
      const signature=JSON.stringify([s.kpis?.latest_date,paths.map(p=>[p,p.split(".").reduce((a,k)=>a?.[k],s)])]);
      const last=cache.get(name);
      if(last?.signature===signature)return last.value;
      const value=fn();
      cache.set(name,{signature,value});
      runs[name]=(runs[name]||0)+1;
      return value;
    }
    const supplyDeps="flow stock crude eiaWeekly.prod";
    const demandDeps="fuel china lead market pump";
    const geoDeps="market spread fund stock crude buffer "+demandDeps;
    const supply=s=>memo(s,"supply",supplyDeps,()=>supplyStudy.model(s));
    const cap=s=>memo(s,"capacity",supplyDeps+" buffer",()=>capacity.synthesis(s,supply(s)));
    const demandView=s=>memo(s,"demand",demandDeps,()=>demandSignals.model(s));
    const geoView=s=>memo(s,"geo",geoDeps,()=>{
      const a=geo.model(s);a.signals=geo.signals.evaluate(a,s);return a;
    });
    const macroView=s=>memo(s,"macro","market money sessions.dxy",()=>{
      const a=macro.model(s);a.signals=macro.signals.evaluate(a);return a;
    });
    const shock=s=>memo(s,"other","market dims.other ret",()=>{
      const a=other.model(s);a.signals=other.signals.evaluate(a,null);return a;
    });
    const outlook=s=>memo(s,"outlook","forecast",()=>forecastSignals.model(compare(s)));
    const weekly=(s,k)=>memo(s,"week."+k,"eiaDates eiaWeekly."+k,()=>seasonal(k,s)?.current);
    const corr=s=>memo(s,"corr","market money spread pump",()=>{
      const pts=corrStats.pair(corrStats.source(s),"brent","dxy","daily").points.slice(-60);
      return {date:pts.at(-1)?.date,n:pts.length,r:corrStats.estimate(pts,"daily","pearson",60).r};
    });
    // A signature includes all inputs for the module, including prior periods used as baselines.
    const dependencies={
      supply:supplyDeps+" buffer",demand:demandDeps,geo:geoDeps,macro:"market money sessions.dxy",
      other:"market dims.other ret",corr:"market money spread pump",outlook:"forecast eiaForecastMeta opecForecastMeta",
    };
    dependencies.overview=Object.values(dependencies).join(" ")+" grades";
    function signature(s,key){
      const names=new Set(dependencies[key].split(" ").flatMap(k=>(groups[k]||k).split(" ")));
      if(dependencies[key].includes("forecast"))for(const k in s)if(/^(eiaSteo|ieaOmr|opecMomr|opecWoo|ieaOutlook|eiaAeo)/.test(k))names.add(k);
      if(dependencies[key].includes("lead"))for(const k in s)if(/^imfWoe\d{4}Growth$/.test(k))names.add(k);
      return JSON.stringify([s.kpis?.latest_date,[...names].sort().map(p=>[p,p.split(".").reduce((a,k)=>a?.[k],s)])]);
    }
    function report(s=STATE,reuse={}){
      const end=s.kpis.latest_date;
      const modules=Object.fromEntries(["overview","supply","demand","geo","macro","other","corr","outlook"].map(k=>[k,[]]));
      const issues=[];
      for(const key of Object.keys(modules))if(reuse[key])modules[key]=reuse[key];
      const fmt=(v,n=2)=>finite(v)?fmtNum(v,n):"—";
      const signed=(v,n=2)=>finite(v)?delta(v,n):"—";
      const put=(tab,id,name,period,label,text,inputs,values={},side=null)=>{
        const dates=[...new Set([period].flat().filter(Boolean))];
        const missing=!dates.length||!label;
        modules[tab].push({id,name,dates,inputs,values,side:missing?null:side,
          label:missing?"待核验":label,text:missing?"本期缺少可比数据，暂停判断。":text||"尚无完整依据。"});
      };
      function signal(tab,id,name,r,period,inputs,values={}){
        put(tab,id,name,period||r?.date,r?.label,r?.reason||r?.text,inputs,values,r?.side);
      }
      function group(tab,fn){
        if(reuse[tab])return;
        try{fn()}catch(err){
          issues.push({tab,message:err.message});
          put(tab,tab+".missing","数据核验",null,null,null,[]);
        }
      }
      for(const k of [...Object.keys(stocks),"util"]){
        const tab=["gasinv","gasSupplied","util"].includes(k)?"demand":"supply";
        group(tab,()=>{
          const t=weekly(s,k),u=k==="util"?"个百分点":k==="gasSupplied"?"百万桶/日":"百万桶";
          const v=k==="util"?"%":u;
          const r=t&&k!=="util"?direction(k,t):null;
          const stale=t&&Date.parse(end)-Date.parse(t.date)>14*day;
          const gap=t?.date!==s.eiaDates?.at(-1);
          const state=gap?"最新周缺项":stale?"历史对照":r?.label||"同期对照";
          put(tab,"week."+k,stocks[k]||"炼厂开工率",t?.date,state,
            "本期 "+fmt(t?.value,3)+" "+v+"，周变化 "+signed(t?.change,3)+" "+u+"，超季节性变化 "+signed(t?.excess,2)+" "+u+"。"+
            (gap||stale?"等待完整新周报。":r?.reason||"仅作交叉验证。"),["eiaWeekly."+k],
            {value:t?.value,change:t?.change,seasonal:t?.normal,excess:t?.excess,unit:v},gap||stale?null:r?.side);
        });
      }
      group("supply",()=>{
        const a=supply(s),c=cap(s);
        for(const [k,name] of Object.entries({world:"全球产量",opec:"OPEC 产量",doc:"非 OPEC 合作国产量",other:"其他产油国",us:"美国产量"})){
          const t=a.items[k],unit="百万桶/日";
          const old=t?.date&&(k==="us"?Date.parse(end)-Date.parse(t.date)>14*day:t.date<monthStart(end,2).slice(0,7));
          put("supply","production."+k,name,t?.date,old?"历史对照":t?.signal?.label,
            "产量 "+fmt(t?.value,3)+" "+unit+"，"+(k==="us"?"周":"月")+"变化 "+signed(t?.change,3)+" "+unit+"。"+
            (old?"等待新数据。":k==="world"?c.midText:"仅用于解释供给变化。"),[k==="us"?"eiaWeekly.prod":"steoMonths",k],
            {value:t?.value,change:t?.change,unit},old?null:t?.signal?.side);
        }
        for(const [k,name] of Object.entries({oecdCrude:"OECD 原油",oecdProducts:"OECD 成品油",oecdTotal:"OECD 商业总库存",oecdDays:"远期覆盖天数"})){
          const a=monthlyStocks(s,k==="oecdDays"?"oecdTotal":k),t=a?.latest,m=t?.date,v=t?.[k];
          const published=s.oecdReportedChanges?.[m]?.[k],change=published??difference(v,a?.previous?.[k]),unit=k==="oecdDays"?"天":"百万桶";
          put("supply",k,name,m,finite(v)?(finite(published)?"报告环比":"库存差分"):null,
            "本期 "+fmt(v,1)+" "+unit+"，环比 "+signed(change,1)+" "+unit+"。",
            [k,"oecdReportedChanges"],{value:v,change,unit});
        }
        put("supply","capacity","产能缓冲",c.cap?.ref,c.cap?.stale?"历史对照":c.cap?.label,
          (c.cap?.ref>=c.cap?.forecast?"预测参考 ":"历史参考 ")+fmt(c.cap?.value)+" 百万桶/日。"+c.shortText,
          ["opecSpare","steoForecastStart"],{value:c.cap?.value});
        put("supply","rig","石油钻井",c.rig?.m,c.long,c.longText,["rigDetail"],{value:c.rigValue});
      });
      group("demand",()=>{
        const a=demandView(s);
        for(const [k,name] of Object.entries({util:"开工验证",crack:"零售端价差",cnproc:"中国加工",cnimp:"中国进口",pmi:"制造业景气",gdp:"全球增长修订"})){
          const r=a.items[k];
          signal("demand","demand."+k,name,r,r?.date,[k],{yoy:r?.yoy});
        }
        signal("demand","gas","汽油消化",a.short,null,["week.gasinv","week.gasSupplied"]);
        signal("demand","china","中国需求",a.medium,null,["demand.cnproc","demand.cnimp"]);
        signal("demand","lead","需求前瞻",a.forward,[a.items.pmi?.date,a.items.gdp?.date],["demand.pmi","demand.gdp"]);
        signal("demand","physical","实物需求",a.physical,[a.short.date,a.medium.date],["gas","china"]);
      });
      group("geo",()=>{
        const a=geoView(s),g=a.signals;
        signal("geo","geo","市场定价",g.state,g.m?.end,["brent","ovx","spread_bw","brentTerm"],{start:g.m?.start,oil:g.m?.oil,ovx:g.m?.v,spread:g.m?.b,term:g.m?.diff});
        for(const [k,name] of Object.entries({ovx:"波动预期",bw:"区域价差",term:"实物验证",cot:"基金持仓",score:"压力变化"}))
          signal("geo","geo."+k,name,g.items[k],k==="cot"?a.series.cot.at(-1)?.d:k==="score"?a.latest?.d:g.m?.end,[k]);
      });
      group("macro",()=>{
        const a=macroView(s).signals;
        for(const [i,n] of [5,20,60].entries()){
          const r=a.horizons[i];
          if(r)put("macro","macro."+n,n+" 期共同窗口",r.end,r.label,[r.evidence,r.reason].filter(Boolean).join(""),
            ["macroNative.dxy","macroNative.dgs10","macroNative.dff"],{usd:r.usd,long:r.long,short:r.short},r.side);
        }
      });
      group("other",()=>{
        const a=shock(s),t=a.latest,g=a.signals;
        for(const [k,name] of Object.entries({state:"冲击方向",intensity:"跳变强度",rv:"波动结构",price:"近期价格"}))
          signal("other","shock."+k,name,g[k],t?.d,["brent"],{rv20:t?.rv20,count:t?.count});
      });
      group("corr",()=>{
        const t=corr(s),ok=finite(t.r)&&Date.parse(end)-Date.parse(t.date)<=7*day;
        put("corr","corr","Brent 与广义美元",t.date,ok?(Math.abs(t.r)<.3?"弱":Math.abs(t.r)<.6?"中等":"强")+"相关":"待核验",
          ok?"最近 "+t.n+" 个共同观测的日收益率 Pearson 系数为 "+fmt(t.r,3)+"。仅反映同期联动。":"共同样本不足或滞后。",
          ["brent","macroNative.dxy"],t);
      });
      group("outlook",()=>{
        const a=compare(s),f=outlook(s);
        for(const [k,name] of [["iea","IEA Oil"],["opec","OPEC WOO"],["aeo","美国 EIA AEO"]]){
          const annual=outlookPage.annualData(a,k);
          const paths=annual.cols?.map(t=>({label:t.label,data:t.values}))||[];
          const r=forecastSignals.path(k,paths,annual.labels||[]);
          signal("outlook","annual."+k,name,r,annual.issue,[k],{years:annual.labels,series:paths});
        }
        for(const y of f.annual){
          put("outlook","joint."+y.y,y.y+" 年 EIA 量价",y.m,y.stale?"历史对照":y.label,
            "需求修订 "+signed(y.d)+" 百万桶/日，Brent 修订 "+signed(y.v)+" 美元/桶。"+y.text,["eiaSteo","eiaSteoPrice"],{demand:y.d,price:y.v},y.side);
        }
        for(const panel of [...a.records,a.price,...Object.values(a.imf)]){
          const price=!panel.name,name=panel.name|| (panel===a.price?"Brent":"IMF 三油均价 "+panel.latest.slice(0,4));
          for(const y of panel.years.filter(y=>y>=a.now)){
            const m=panel.latest,value=panel.get(y,m),change=panel.change(y,m),unit=price?"美元/桶":"百万桶/日";
            put("outlook",name+"."+y,name+" · "+y+" 年",m,finite(value)?forecastData.status(panel,end):null,
              (price?"年均价 ":"需求增量 ")+fmt(value)+" "+unit+"，"+(finite(change)?"较上期 "+signed(change)+" "+unit:"缺相邻可比期")+"。",
              [name,y],{value,change,unit});
          }
        }
        for(const t of a.metrics.filter(t=>t.year>=a.now)){
          put("outlook","common."+t.year,t.year+" 年三机构同期",t.common,finite(t.avg)?"同月对照":null,
            "平均增量 "+signed(t.avg,3)+" 百万桶/日，极差 "+fmt(t.range)+" 百万桶/日。",["ieaOmr","opecMomr","eiaSteo"],{average:t.avg,range:t.range});
        }
      });
      group("overview",()=>{
        const a=overviewData.model(s);home.read(a);
        const r=overviewSignals.model(a);
        const last=a.rows.brent.at(-1),vol=a.rows.vol20.at(-1);
        put("overview","market","行情观察",last?.d,"Brent 现货","最新 "+fmt(last?.v)+" 美元/桶，20 日年化波动率 "+fmt(vol?.v)+"%。",
          ["brent","vol20"],{brent:last?.v,rv20:vol?.v});
        for(const [i,t] of r.horizons.entries())
          put("overview","horizon."+i,t.title,t.inputs.map(x=>x.date),t.label,t.reason,t.inputs.map(x=>x.id),{},t.side);
        put("overview","validation","价格验证",a.rows.brent.at(-1)?.d,r.check,"Brent 近 5 期 "+signed(r.move)+"%。",["brent","horizon.0"],{change:r.move});
        put("overview","risk","波动压力",r.risk.last,r.risk.label,r.risk.text,["composite","dims"],{value:r.risk.value,diff:r.risk.diff});
      });
      return {asOf:end,batch:s.eiaDates?.at(-1)||s.weeklyBatch?.period,modules,issues};
    }
    let displayed=null,view=null;
    function render(tab,s){
      const el=$("analysisNotes");
      if(!el)return;
      if(displayed!==s){view=report(s);displayed=s}
      const items=view.modules[tab]||[];
      const status=s===SNAPSHOT?"快照":"临时预览";
      const age=(Date.now()-Date.parse(s.kpis.latest_date))/day;
      const batch=s===SNAPSHOT?s.weeklyBatch:null;
      const warning=batch?.missing?.length?"周报缺项 "+batch.missing.join("、"):batch?.retry?.length?"部分来源沿用缓存":"";
      const dateNote=[status+" · 行情 "+view.asOf,age>=8?"行情超过 7 天，请核对新一期":"",
        batch?.period?"周报 "+batch.period:"",warning].filter(Boolean).join("　");
      const anchor=s.risk?.dims?.supply?.items?.find(t=>t.id==="commercial");
      const stamp=anchor?.period&&view.batch&&anchor.period!==view.batch?
        "周报分析采用最新收录期 "+view.batch+"。截至 "+view.asOf+" 的风险评分采用 "+anchor.period+" 商业库存，按可用日筛选。":"";
      const basis={
        overview:"风险评分按 Brent 观测日冻结。分位按标注窗口计算，库存区间位置按往年同期高低值计算。",
        supply:"库存按周末或月末所属期比较。产量及剩余产能的预测参考月与历史月份分开标注。",
        demand:"周度数据按报告截止日列示。中国加工与进口按日均口径比较，预测修订须匹配同一目标年。",
        geo:"价差按同日配对，持仓按报告期列示。滚动分位与全期分位的样本范围见图内说明。",
        macro:"美元和利率分别使用原生观测日。利差及联动按共同观测日比较，期数不等于自然日。",
        other:"观察窗口按有效 Brent 行情计算。风险评分与价格冲击方向分开解读。",
        corr:"相关系数取决于频率、配对方式和有效样本数。比较前请先核对窗口与变换口径。",
        outlook:"报告期代表预测版本，目标年代表预测所属年份。跨机构比较需核对范围、单位与版本。"
      };
      el.innerHTML='<summary>分析依据 · '+items.length+' 项 <small>'+esc(dateNote)+'</small></summary>'+
        '<p>'+esc(basis[tab]||"")+' 缺失值不作零值，方向信号不计入风险评分。</p>'+
        (stamp?'<p>'+esc(stamp)+'</p>':'')+
        items.map(t=>'<div><b>'+esc(t.name)+'</b><span>'+esc(t.dates.join(" / ")||"缺期")+'</span><strong>'+
          esc(t.label)+'</strong><span>'+esc(t.text)+'</span></div>').join("");
    }
    return {render,signature,supply,cap,demandView,geoView,macroView,shock,outlook,corr,weekly,report,counts:()=>({...runs})};
  })();
