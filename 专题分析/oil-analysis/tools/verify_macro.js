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
    await p.click('[data-d="macro"]');
    const a=await p.evaluate(()=>Research.macro.model());
    const ref=require("./sample_checks"),s=await p.evaluate(()=>STATE),m=ref.macro(s);
    assert.deepEqual(a.dxy.map(t=>t.d),m.usd);
    ref.near(a.dxy.at(-1).p5,m.p5);
    assert.equal(a.dxy.filter(t=>t.alert).length,m.alerts);
    assert.equal(a.score.at(-1).v,s.risk.dims.macro.score);
    assert.equal(a.spread.at(-1).v,m.spread);
    assert.deepEqual(a.spread.at(-1).attr5,m.attr);
    assert.equal(await p.locator("#p_macro canvas").count(),3);
    const shot=async k=>{
      if(process.env.OIL_SCREENSHOTS)await p.locator(k==="top"?"#dk_macro":"#study_macro_"+k).screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"production-m"+k+".png")});
    };
    await shot("top");await shot("rates");await shot("link");
    const before=await p.evaluate(()=>JSON.stringify([STATE.dims,STATE.composite]));
    ref.near(a.links.dxy.at(-1).c60,ref.regression(ref.dollarPairs(s).slice(-60)).r);
    const summary=p.locator("#macroSummary");
    const initial=await summary.innerText();
    assert(initial.includes(await p.evaluate(()=>Research.analysis.macroView(STATE).signals.state.label)));
    assert.match(initial,/独立展示，不计入评分/);
    assert.equal(await p.locator("#p_macro .geoReading").count(),3);
    await summary.locator("summary").click();
    assert.match(await summary.innerText(),/未经收益回测/);
    await summary.locator("summary").click();
    const buttons=await p.locator("#p_macro .weeklyControls>.choices:first-child button").evaluateAll(bs=>bs.map(b=>[b.dataset.choice,b.dataset.value]));
    const rates=k=>p.click('[data-choice=rateView][data-value='+k+']');
    await rates("spread");
    buttons.push(...await p.locator("[data-choice=macro_spread]").evaluateAll(bs=>bs.map(b=>[b.dataset.choice,b.dataset.value])));
    await rates("rates");
    assert.equal(buttons.length,13);
    for(const [id,mode] of buttons){
      if(id==="macro_spread")await rates("spread");
      const host=id==="macro_spread"?"macro_rates":id;
      await p.click('[data-choice="'+id+'"][data-value="'+mode+'"]');
      const check=async()=>{
        assert.deepEqual(errors,[]);
        assert(await p.evaluate(([id,mode])=>{
          if(mode==="log")return !!document.querySelector("#study_macro_score tbody tr");
          const c=charts[id];
          return !!c&&c.width>300&&c.data.datasets.some(d=>d.data.some(v=>Number.isFinite(v)||Number.isFinite(v?.y)));
        },[id,mode]),id+" "+mode);
      };
      await check();
      for(const b of await p.locator("#study_"+host+" .weeklyControls>.choices:nth-child(2) button").all()){
        await b.click();await check();
        const reading=await p.locator("#study_"+host+" .geoReading").innerText();
        if(mode==="attr"||mode==="change")assert(reading.includes("近 "+await b.getAttribute("data-value")+" "));
        if(id==="macro_link")assert(reading.includes(await b.innerText())||reading.includes("暂不判断"));
      }
    }
    console.log("PASS 13 views and secondary selectors");
    const jumps=p.locator("[data-macro-jump]");
    assert.equal(await jumps.count(),5);
    for(const b of await jumps.all()){
      const k=await b.getAttribute("data-macro-jump"),mode=await b.getAttribute("data-mode");
      await b.click();
      assert.equal(await p.locator('#study_macro_'+(k==='spread'?'rates':k)+' .weeklyControls>.choices:first-child [aria-pressed=true]').getAttribute("data-value"),mode);
    }
    for(const width of [1152,1280,1440,1920]){
      await p.setViewportSize({width,height:960});await p.waitForTimeout(350);
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("body,#p_macro .card,#dk_macro button,#p_macro .rplot,#p_macro .metricBox,#p_macro .choices,#p_macro .weeklyControls,#macroSummary,.macroStudy .geoReading,#macroSummary .horizonRows>div")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)),[]);
    }
    await p.locator("#periods button").last().click();
    assert.equal(await p.locator('#study_macro_link .choices:first-child [aria-pressed=true]').getAttribute("data-value"),"relative");
    assert.equal(initial,await summary.innerText());
    assert.equal(before,await p.evaluate(()=>JSON.stringify([STATE.dims,STATE.composite])));
    await p.evaluate(()=>{STATE={...STATE,macroNative:{}};Research.macro.render()});
    assert.equal(await p.locator("#p_macro canvas").count(),0);
    assert.match(await summary.innerText(),/暂不判断/);
    console.log("PASS 5 jumps, four desktop widths, period, score isolation and empty data");
    await p.route("http://macro.test/",route=>route.fulfill({path:path.resolve(__dirname,"../output/crude_oil_dashboard.html"),contentType:"text/html"}));
    for(const asset of ["chart.umd.min.js","echarts.min.js"]){
      await p.route("http://macro.test/vendor/"+asset,route=>route.fulfill({path:path.resolve(__dirname,"../output/vendor/"+asset),contentType:"text/javascript"}));
    }
    await p.goto("http://macro.test/");
    await p.click('[data-d="macro"]');
    const result=await p.evaluate(async()=>{
      API_KEYS.fred="mock";API_KEYS.eia="";
      const s=SNAPSHOT,d=s.dates.at(-1);
      fetchPrices=async()=>Object.fromEntries(["brent","wti"].map(k=>[k,Object.fromEntries(s.sessions[k].map(i=>[s.dates[i],s[k][i]]))]));
      window.fetch=async()=>({ok:true,json:async()=>({map:{[d]:{DGS10:4.99}}})});
      await loadLive();
      const a=Research.macro.model();
      return [a.source.dxy.cached,a.source.dff.cached,a.source.dgs10.cached,a.dgs10.length,a.dgs10.at(-1).v,a.dxy.at(-1).d,a.spread.at(-1).v];
    });
    const day=s.dates.at(-1);
    s.macroNative.dgs10.values[day]=4.99;
    const size=new Set([...a.dgs10.map(t=>t.d),day]).size;
    assert.deepEqual(result,[true,true,false,size,4.99,m.usd.at(-1),ref.macro(s).spread]);
    assert.match(await summary.innerText(),/沿用缓存/);
    console.log("PASS isolated partial live refresh");
    assert.deepEqual(errors,[]);
    console.log("macro checks passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
