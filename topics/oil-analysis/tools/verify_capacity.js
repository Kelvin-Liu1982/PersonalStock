// Offline desktop regression against the generated dashboard.
const {chromium}=require("playwright");
const {pathToFileURL}=require("node:url");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:960},offline:true});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(4000);
    await p.goto(pathToFileURL(path.resolve(__dirname,"../output/crude_oil_dashboard.html")).href);
    await p.click('[data-d="supply"]');
    const pick=(key,v)=>p.click('.panel.on [data-choice="'+key+'"][data-value="'+v+'"]');
    const shot=async (id,name)=>{
      if(!process.env.OIL_SCREENSHOTS)return;
      const el=p.locator("#"+id);
      await el.evaluate(e=>e.scrollIntoView({block:"center"}));await p.waitForTimeout(220);
      await el.screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"production-"+name+".png")});
    };
    const overview=p.locator("#supplyHorizon");
    const initial=await overview.innerText();
    await shot("supplyHorizon","horizons");
    assert.equal(await overview.locator("[data-study]").count(),4);
    assert.equal(await p.locator(".supplyStudy .studyReadout").count(),2);
    assert.equal(await overview.locator("[data-aux]").count(),5);
    assert.equal(await p.locator("#p_supply > .card").first().getAttribute("id"),"supplyHorizon");
    assert.equal(await p.locator("#p_supply .dimkpi").count(),0);
    assert.equal(await overview.locator(".horizonRows>div").count(),3);
    assert.deepEqual(await overview.locator(".miniTrend path").evaluateAll(paths=>
      paths.map(el=>(el.getAttribute("d").match(/[ML]/g)||[]).length)),[26,24,24,24]);
    assert(await p.evaluate(()=>{
      const last=a=>a.filter(Number.isFinite).at(-1);
      const s=STATE,w=s.eiaWeekly,model=Research.capacity.synthesis(s);
      const actual=[...document.querySelectorAll("#dk_supply strong,#dk_supply .auxValue b")]
        .map(el=>Number(el.textContent.replaceAll(",","")));
      const expected=[last(w.total),model.w.value,model.cap.value,model.rigValue,last(w.cushing),
        last(w.spr),last(s.oecdCrude),last(w.prod),last(w.util)];
      const precision=[2,2,2,1,2,2,0,2,1];
      return actual.length===9&&actual.every((x,i)=>Math.abs(x-expected[i])<=0.50001*10**-precision[i]);
    }));
    const jump=async (name,id,key,value)=>{
      await overview.locator('[data-aux="'+name+'"]').click();
      const el=p.locator("#"+id);
      assert(await el.evaluate(e=>e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().top<innerHeight),name);
      if(key)assert.equal(await el.locator('[data-choice="'+key+'"][aria-pressed="true"]').getAttribute("data-value"),value);
    };
    await jump("cushing","season_supply","supply","cushing");
    await jump("spr","season_supply","supply","spr");
    await pick("oecdKey","oecdProducts");
    await jump("oecd","oecdStudy","oecdKey","oecdCrude");
    await pick("usView","annual");
    await jump("prod","output_us","usView","trend");
    await jump("util","box_demand_refinery_util");
    assert(await p.isVisible("#p_demand.on"));
    await p.click('[data-d="supply"]');
    assert.equal(await overview.innerText(),initial);
    await pick("worldView","changes");
    await pick("spareMode","ratio");
    await pick("rigKind","gas");
    await overview.locator("summary").click();
    assert((await overview.innerText()).includes("不合成总分"));
    await overview.locator("summary").click();
    for(const target of ["season_supply","output_world","sparecap","rigActivity"]){
      await overview.locator('[data-study="'+target+'"]').click();
      assert(await p.locator("#"+target).evaluate(el=>el.getBoundingClientRect().top<innerHeight));
    }
    assert(await p.evaluate(()=>{
      const {ref,last,series,forecast,today}=Research.capacity.spareData();
      const d=STATE.rigDetail;
      const rigs=new Map(STATE.rigMonths.map((m,i)=>[m,STATE.rigWorld[i]]));
      return d.months.every((m,i)=>Math.abs(d.countries.reduce((a,c)=>a+(c.values[i]?.slice(0,3).reduce((u,v)=>u+v)??0),0)-rigs.get(m))<0.051)
        &&Research.capacity.move(rigs,"2024-01")===null&&Research.capacity.move(rigs,"2024-10",12)===null
        &&ref<=today&&last>ref&&forecast===STATE.steoForecastStart
        &&document.querySelector("#dk_supply [data-study=sparecap] .tileValue").textContent.includes(fmtNum(series.get(ref),2)+" 百万桶/日")
        &&charts.sparePlot.config.plugins.some(p=>p.id==="zeroPoints")
        &&charts.sparePlot.data.datasets[0].data.every((v,i)=>v===series.get(charts.sparePlot.data.labels[i]));
    }),errors.join());
    for(const [key,value] of [["supply","total"],["worldView","trend"],["spareMode","level"],["rigKind","oil"]]){
      assert.equal(await p.locator('.panel.on [data-choice="'+key+'"][aria-pressed="true"]').getAttribute("data-value"),value);
    }
    console.log("PASS merged supply overview, nine values and jumps, four sparklines, three horizons");
    await pick("rigKind","total");
    await pick("spareFuture","history");
    assert(await p.evaluate(()=>charts.sparePlot.data.labels.length===12&&charts.sparePlot.data.labels.at(-1)===STATE.steoLastHistorical));
    await pick("spareFuture","off");
    for(const n of [1,3,6,36,60,0,12]){
      await p.evaluate(n=>setRange(n),n);
      assert(await p.evaluate(n=>{
        const {dates,ref}=Research.capacity.spareData();
        return JSON.stringify(charts.sparePlot.data.labels)===JSON.stringify(dates.filter(m=>m<=ref).slice(-n))
          &&JSON.stringify(charts.rigPlot.data.labels)===JSON.stringify(STATE.rigMonths.slice(-n));
      },n),"range "+n);
    }
    await pick("spareFuture","on");
    await shot("sparecap","spareP0");
    await pick("spareMode","ratio");
    assert(await p.evaluate(()=>charts.sparePlot.data.datasets[0].data.every((v,i)=>{
      const m=charts.sparePlot.data.labels[i],j=STATE.steoMonths.indexOf(m);
      return Math.abs(v-100*STATE.opecSpare[STATE.opecSpareMonths.indexOf(m)]/STATE.steoWorldMonthly[j])<1e-8;
    })));
    await shot("sparecap","ratio");
    await pick("spareMode","price");
    await shot("sparecap","price");
    assert(await p.evaluate(()=>{
      const plot=charts.sparePlot.data,idx=plot.labels.indexOf(STATE.kpis.latest_date.slice(0,7));
      return plot.datasets[1].pointRadius[idx]===4&&plot.datasets[1].data.slice(idx+1).every(v=>v===null);
    }));
    await pick("rigKind","oil");
    const checkRig=async (kind,active)=>assert(await p.evaluate(({kind,active})=>{
      const {months,countries}=STATE.rigDetail,{labels,datasets}=charts.rigPlot.data;
      const series=active?datasets:[datasets[0]];
      const keys=active?[0,1,2]:[["oil","gas","other"].indexOf(kind)];
      return labels.length>0&&labels.every((m,j)=>{
        const i=months.indexOf(m);
        const entries=countries.map(c=>c.values[i]).filter(Boolean);
        if(!entries.length)return series.every(d=>d.data[j]==null);
        const expected=entries.reduce((sum,v)=>sum+keys.reduce((a,k)=>a+v[k]-(active?v[k+3]:0),0),0);
        return Math.abs(series.reduce((a,d)=>a+d.data[j],0)-expected)<1e-4;
      });
    },{kind,active}),kind);
    for(const kind of ["gas","other","oil"]){
      await pick("rigKind",kind);await checkRig(kind,false);
    }
    await shot("rigActivity","activity");
    await pick("rigMode","mix");
    assert(await p.evaluate(()=>charts.rigPlot.data.labels.every((m,i)=>Math.abs(charts.rigPlot.data.datasets.reduce((a,d)=>a+d.data[i],0)-STATE.rigWorld[STATE.rigMonths.indexOf(m)])<0.051)));
    await shot("rigActivity","mixRigs");
    await p.click('#rigActivity [data-value="active"]');
    await checkRig("total",true);
    assert.equal(await overview.innerText(),initial);
    await p.click('#rigActivity [data-value="all"]');
    await pick("rigMode","long");
    await p.click('#rigActivity [data-zoom="all"]');
    assert(await p.evaluate(()=>charts.rigPlot.data.labels.length===STATE.rigMonths.length));
    await shot("rigActivity","longRigs");
    await p.locator('#rigActivity input').first().press("ArrowRight");
    assert(await p.evaluate(()=>charts.rigPlot.data.labels[0]===STATE.rigMonths[1]));
    await pick("rigMode","trend");
    await pick("rigScope","region");
    await pick("geoScale","index");
    assert(await p.evaluate(()=>charts.regionPlot.data.datasets.every(d=>Math.abs(d.data[0]-100)<1e-6)));
    await p.click('#rigActivity [data-preset="none"]');
    assert.equal(await p.locator("#regionPlot").count(),0);
    await p.click('#rigActivity [data-preset="all"]');
    await shot("rigActivity","geo");
    await pick("geoMode","changes");
    await shot("rigActivity","geoChange");
    for(const kind of ["total","oil"])for(const period of ["month","year"]){
      await pick("rigKind",kind);await pick("geoPeriod",period);
      assert(await p.evaluate(({kind,period})=>{
        const d=Research.capacity.rigData(),m=d.d.months.at(-1);
        return Math.abs(charts.regionPlot.data.datasets[0].data.reduce((a,b)=>a+b,0)-Research.capacity.move(d.series(kind),m,period==="month"?1:12))<1e-5;
      },{kind,period}));
    }
    await pick("geoMode","country");
    await shot("rigActivity","country");
    for(const region of ["中东","非洲","美国","亚太","欧洲","加拿大","拉丁美洲"]){
      await p.selectOption("#geoArea",region);
      assert(await p.evaluate(region=>{
        const d=Research.capacity.rigData(),m=d.d.months.at(-1);
        const sum=[...document.querySelectorAll("#rigActivity tbody tr")].reduce((a,r)=>a+(Number(r.cells[1].innerText.replace(",",""))||0),0);
        return Math.abs(sum-d.series("oil",d.buckets.get(region)).get(m))<0.06;
      },region),region);
    }
    for(const width of [1024,1280,1440,1920]){
      await p.setViewportSize({width,height:960});await p.waitForTimeout(240);
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("#supplyHorizon,.horizonCards button,.supplyAux button,.horizonRows>div,.supplyStudy,.supplyStudy .metricBox,.supplyStudy dl>div,.supplyStudy .rplot,.supplyStudy .choices,.geoTable")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)),[]);
    }
    await p.setViewportSize({width:1024,height:950});
    await p.evaluate(()=>setRange(1));
    await pick("geoMode","trend");
    await shot("rigActivity","smallGeo");
    await shot("rigActivity","smallRig");
    await shot("sparecap","smallSpare");
    await shot("supplyHorizon","horizonsSmall");
    assert.equal(await overview.innerText(),initial);
    assert(!/NaN|undefined|Infinity/.test(await p.locator("#p_supply").innerText()));
    await p.evaluate(()=>{STATE.rigDetail=null;Research.capacity.render()});
    assert(await p.isVisible("#rigPlot"));
    assert((await overview.innerText()).includes("石油钻井明细滞后或可比样本不足"));
    assert.equal(await p.locator("[data-choice=rigScope]").count(),0);
    assert.equal(await p.locator("#__missbanner").count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS 9 views, country and regional sums, Active basis, zoom, 4 desktop widths");
    console.log("PASS reference vs forecast, original zeroes, drill detail totals, definition break, 7 ranges");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

