const {chromium}=require("playwright"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:940},offline:true});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(3000);
  await p.goto(pathToFileURL(path.resolve("output/crude_oil_dashboard.html")).href);
  const choose=(k,v)=>p.click('[data-choice="'+k+'"][data-value="'+v+'"]');
  const scores=await p.evaluate(()=>Object.entries(STATE.risk.dims).map(([k,v])=>[k,v.score,v.weight]));
  assert.equal(scores.length,5);
  assert.equal(await p.locator('[data-metric=composite] strong').innerText(),await p.evaluate(()=>STATE.risk.score.toFixed(2)));
  for(const [k,v,w] of scores){
    await p.click('[data-d="'+k+'"]');
    const strip=p.locator('.scoreStrip[data-risk-open="'+k+'"]');
    const label=await strip.innerText();
    assert(label.includes(v.toFixed(2))&&label.includes((v*w/100).toFixed(2)),label);
    await strip.click();
    assert.equal(await p.evaluate(()=>currentTab),"overview");
    assert.equal(await p.evaluate(()=>charts.riskTrend.data.datasets[0].data.at(-1)),v);
    for(const mode of ["change","weighted","rank","revision"]){
      await choose("dimMode",mode);
      const x=await p.evaluate(()=>charts.riskTrend.data.datasets[0].data.at(-1));
      if(mode==="weighted")assert(Math.abs(x-v*w/100)<1e-9);
      if(mode==="revision")assert.equal(x,v);
      if(mode==="rank")assert(x>=0&&x<=100);
    }
    if(["geo","macro","other"].includes(k)){
      await choose("dimMode","detail");
      assert.deepEqual(errors,[]);
      const id=k+"_score";
      await choose(id,({geo:"parts",macro:"z",other:"count"})[k]);
      assert(await p.locator("#"+id).isVisible());
      if(k==="geo")assert(Math.abs(await p.evaluate(()=>charts.geo_score.data.datasets.reduce((s,d)=>s+d.data.at(-1),0))-v)<1e-8);
      await choose(id,"log");
      assert(await p.locator("#study_"+id+" tbody tr").count());
    }
    await p.click("[data-return]");
    assert.equal(await p.evaluate(()=>currentTab),k);
    assert.deepEqual(errors,[]);
  }
  console.log("PASS five score cards, contributions, trends, diagnostics and return links");
  await p.evaluate(()=>switchTab("overview"));
  const paths={commercial:"season_supply",oecd:"oecdStudy",world:"output_world",spare:"sparecap",rigOil:"rigActivity",gasUse:"season_demand",gasStock:"season_demand",processing:"study_cnproc",imports:"study_cnimp",util:"study_util",pmi:"study_pmi",weoRevision:"study_gdp",ovx:"study_geo_ovx",basis:"study_geo_bw",term:"study_geo_term",premiumChange:"study_geo_ovx",usd:"study_macro_dxy",yield10:"study_macro_rates",policy:"study_macro_rates",curve:"study_macro_rates",rv:"study_other_rv",acceleration:"study_other_rv",jumps:"study_other_price",tail:"study_other_price"};
  assert.equal(await p.locator("[data-input]").count(),24);
  for(const [key,id] of Object.entries(paths)){
    const link=p.locator('[data-input="'+key+'"]');
    await link.evaluate(e=>e.closest("details").open=true);
    const tab=await link.getAttribute("data-source");
    await link.click();
    assert.deepEqual(errors,[],key);
    assert.equal(await p.evaluate(()=>currentTab),tab,key);
    assert(await p.locator("#"+id).evaluate(e=>{
      const r=e.getBoundingClientRect();
      return r.bottom>0&&r.top<innerHeight&&r.width>0&&Array.from(e.querySelectorAll(".choices")).every(g=>g.querySelector('[aria-pressed=true]'));
    }),key);
    await p.evaluate(()=>switchTab("overview"));
  }
  assert.deepEqual(await p.evaluate(()=>Object.keys(window.__miss||{})),[]);
  console.log("PASS 24 score input destinations");
  // Check actual revisions over the full history before injecting a synthetic change.
  await p.evaluate(()=>setRange(0));
  for(const scope of ["all",...scores.map(([k])=>k)]){
    await choose("homeScope",scope);
    await choose(scope==="all"?"homeRisk":"dimMode","revision");
    const result=await p.evaluate(k=>{
      const chart=charts.riskTrend.data,s=SNAPSHOT;
      const history=k==="all"?s.composite:s.dims[k];
      const dates=s.sessions.brent.map(i=>s.dates[i]);
      const frozen=s.sessions.brent.map(i=>history[i]),revised=frozen.slice();
      for(const t of s.riskRevisions.changes){
        const pair=k==="all"?[t.first,t.revised]:t.dims[k];
        if(pair)revised[dates.indexOf(t.date)]=pair[1];
      }
      return {dates,frozen,revised,labels:chart.labels,series:chart.datasets.map(d=>d.data)};
    },scope);
    assert.deepEqual(result.labels,result.dates,scope);
    const changed=result.frozen.some((x,i)=>x!==result.revised[i]);
    assert.deepEqual(result.series,changed?[result.frozen,result.revised]:[result.frozen],scope);
  }
  console.log("PASS complete revision charts for composite and five dimensions");
  const orig=await p.evaluate(()=>JSON.stringify(SNAPSHOT.riskRevisions));
  const f=await p.evaluate(()=>{
    const a=SNAPSHOT.riskRevisions,v=STATE.risk.dims.macro.score;
    a.revised=a.first+.08;
    a.changes=[{date:a.asOf,first:a.first,revised:a.revised,dims:{macro:[v,v+.4]},kind:"发布"}];
    a.inputs=[{id:"usd",firstPeriod:a.asOf,period:a.asOf,first:60.12,revised:61.07}];
    renderOverview();return a.first;
  });
  const ends=()=>p.evaluate(()=>charts.riskTrend.data.datasets.map(d=>d.data.at(-1)));
  await choose("homeScope","all");await choose("homeRisk","revision");
  assert.deepEqual(await ends(),[f,f+.08]);
  await p.click("[data-show-items]");
  assert.match(await p.locator("#riskRevisions").innerText(),/60.12 → 61.07/);
  for(const k of ["macro","supply"]){
    await choose("homeScope",k);await choose("dimMode","revision");
    const v=scores.find(t=>t[0]===k)[1];
    assert.deepEqual(await ends(),k==="macro"?[v,v+.4]:[v]);
  }
  await p.evaluate(raw=>{SNAPSHOT.riskRevisions=JSON.parse(raw);STATE={...SNAPSHOT};renderOverview()},orig);
  assert.equal(await p.locator('[data-choice=dimMode][data-value=revision]').count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS revision overlay, dimension isolation and preview");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
