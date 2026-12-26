const {chromium}=require("playwright"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:960},offline:true});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(3000);
  await p.goto(pathToFileURL(path.resolve("output/crude_oil_dashboard.html")).href);
  const original=await p.evaluate(()=>JSON.stringify(STATE));
  await p.click('[data-d="outlook"]');await p.waitForTimeout(400);
  const clean=async()=>{assert.deepEqual(errors,[]);assert.doesNotMatch(await p.locator("#p_outlook").innerText(),/NaN|undefined|Infinity|null/)};
  await clean();
  const shot=async name=>{if(process.env.OIL_SCREENSHOTS)await p.screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"fc_"+name+".png")})};
  await shot("top");
  assert.equal(await p.locator("#longOutlook").evaluate(e=>e.open),false);
  assert.equal(await p.locator("#longOutlook canvas").count(),0);
  await p.click("#longOutlook>summary");
  await p.waitForSelector("#fc_iea");
  assert.equal(await p.locator(".fcReading").count(),7);
  const summary=p.locator("#fcSummary");
  const fixed=await summary.innerText();
  const info=await p.evaluate(()=>{
    const a=Research.forecastData.model(),model=Research.forecastSignals.model(a);
    return {labels:[...model.annual.map(t=>t.label),model.recovery.label],avg:a.focus.avg,
      year:a.focus.year,stale:model.annual.some(t=>t.stale)};
  });
  for(const label of info.labels)assert(fixed.includes(label),label);
  assert.equal(fixed.includes("历史对照 · 待核验"),info.stale);
  for(const route of ["demand","supply","geo","macro","other"]){
    const b=p.locator('[data-fc-route="'+route+'"]'),target=await b.getAttribute("data-target");
    await b.click();
    assert(await p.locator("#p_"+route+" #"+target).isVisible(),target);
    await p.click('[data-d="outlook"]');await clean();
  }
  console.log("PASS forecast interpretation, stale warning, five cross-check routes");
  assert.equal(await p.locator(".fcStudy canvas").count(),7);
  assert.equal(await p.locator("[data-fc]").count(),7);
  assert((await p.locator("#dk_forecast").innerText()).includes(info.avg==null?"—":info.avg.toFixed(2)));
  const box=k=>p.locator("#study_fc_"+k);
  const click=(k,c,v)=>((c==="report"||c==="fcYear")?p.locator(".fcShared"):box(k)).locator('[data-choice="'+c+'"][data-value="'+v+'"]').click();
  async function priceChart(k,v){
    const error=await p.evaluate(({k,v})=>{
      const model=Research.forecastData.model();
      const selected=key=>document.querySelector('#study_fc_'+k+' [data-choice="'+key+'"][aria-pressed=true]')?.dataset.value;
      const panel=k==="imf"?model.imf[selected("fcEdition")||Object.keys(model.imf).at(-1)]:model.price;
      const chart=charts["fc_"+k].data;
      if(chart.labels.join()!==panel.labels.join())return "report months";
      const years=panel.years;
      const adjacent=years.filter(y=>years.includes(String(+y+1)));
      const base=selected(k==="imf"?"fcImfBase":"fcPriceBase")||(adjacent.includes(model.now)?model.now:adjacent.at(-1));
      const actual=years.filter(y=>y===panel.latest.slice(0,4)&&y<model.now&&Number.isFinite(panel.actual[y]));
      if(chart.datasets.length!==(v===2?1:years.length+(v?0:actual.length)))return "annual coverage";
      for(const [i,ds] of chart.datasets.entries()){
        const y=years[i],isActual=i>=years.length;
        for(const [j,m] of panel.labels.entries()){
          const expected=isActual?panel.actual[actual[i-years.length]]:v===0?panel.get(y,m):v===1?panel.change(y,m):
            Research.forecastData.sub(panel.get(String(+base+1),m),panel.get(base,m));
          if(expected==null?ds.data[j]!=null:!Number.isFinite(ds.data[j])||Math.abs(ds.data[j]-expected)>1e-7)return [m,y,expected,ds.data[j]];
        }
      }
      return null;
    },{k,v:+v});
    assert.equal(error,null,k+" "+v+" "+JSON.stringify(error));
  }
  const views=await p.locator(".fcStudy .weeklyControls>.choices:first-child button").evaluateAll(es=>es.map(e=>[e.dataset.choice.slice(3),e.dataset.value]));
  assert.equal(views.length,26);
  for(const [k,v] of views){
   await click(k,"fc_"+k,v);await clean();
   assert.equal(await summary.innerText(),fixed);
   assert.equal(await box(k).locator(".fcReading").count(),1);
   assert.equal(await box(k).locator("canvas,table").count(),1,k+v);
   if(k==="demand"&&v==="1"){
     await click(k,"report","latest");
     for(const n of ["EIA","OPEC","IEA"]){
       await click(k,"fcAgency",n);
       assert((await box(k).locator(".fcReading").innerText()).includes(await p.evaluate(name=>Research.forecastData.model().records.find(r=>r.name===name).latest,n)));
     }
     await click(k,"report","common");
   }
   if(k==="demand"&&v==="2"){
    await click(k,"report","latest");
    const latest=await p.evaluate(()=>Research.forecastData.model(STATE,"latest").focus);
    for(const m of latest.issues.filter(Boolean))assert((await box(k).innerText()).includes(m));
    if(latest.avg==null)assert.equal(await box(k).locator("strong").first().innerText(),"—");
    await click(k,"report","common");
    const years=await p.evaluate(()=>Research.forecastData.model().metrics);
    for(const t of years){
      await click(k,"fcYear",t.year);
      const body=await box(k).innerText();
      for(const value of t.values.filter(Number.isFinite))assert(body.includes(value.toFixed(2)),value+" "+body);
    }
    await click(k,"fcYear",info.year);
   }
   if(k==="brent")await priceChart(k,v);
   if(k==="imf"){
     const editions=await p.evaluate(()=>Object.keys(Research.forecastData.model().imf));
     assert(editions.length);
     for(const e of editions){await click(k,"fcEdition",e);await priceChart(k,v)}
   }
   if(k==="aeo"||k==="opec"){
     const targets=await box(k).locator('[data-choice="fcTarget_'+k+'"]').evaluateAll(es=>es.map(e=>e.dataset.value));
     assert(targets.length);
     for(const y of targets)await click(k,"fcTarget_"+k,y);
   }
  }
  console.log("PASS 26 views, annual targets, agencies, issues and WEO editions");
  for(let i=0;i<7;i++){await p.locator("[data-fc]").nth(i).click();await clean()}
  for(const width of [1152,1280,1440,1920]){
    await p.setViewportSize({width,height:970});await p.waitForTimeout(280);
    assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("body,#fcSummary,.fcReading,#fcSummary .corrReadGrid>div,#p_outlook .card,#dk_forecast button,.fcStudy .rplot,.fcStudy .metricBox,.fcStudy .choices,.fcStudy .weeklyControls,.fcStudy .geoTable")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)),[]);
  }
  assert.equal(original,await p.evaluate(()=>JSON.stringify(STATE)));
  await p.evaluate(()=>{STATE={...SNAPSHOT,ieaOmrMonths:[],ieaOutlookYears:[]};Research.forecast()});
  await clean();assert.equal(await box("brent").locator("canvas").count(),1);
  await p.evaluate(()=>{STATE={kpis:SNAPSHOT.kpis};Research.forecast()});
  await clean();assert.equal(await p.locator(".fcEmpty").count(),7);
  await p.evaluate(()=>{STATE=computeDerived(SNAPSHOT,null);Research.forecast()});
  await clean();assert.equal(await p.locator(".fcStudy canvas").count(),7);
  console.log("PASS 7 jumps, four desktop widths, missing sources, live refresh, state isolation");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
