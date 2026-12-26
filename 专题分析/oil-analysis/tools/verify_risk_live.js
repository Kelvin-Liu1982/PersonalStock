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
    const root="http://risk.test/";
    await p.route(root,route=>route.fulfill({path:path.resolve("output/crude_oil_dashboard.html"),contentType:"text/html"}));
    for(const name of ["chart.umd.min.js","echarts.min.js"])
      await p.route(root+"vendor/"+name,route=>route.fulfill({path:path.resolve("output/vendor",name),contentType:"text/javascript"}));
    await p.goto(root);
    const result=await p.evaluate(async()=>{
      const s=SNAPSHOT,d=s.dates.at(-1),base=JSON.stringify(s),first=STATE.risk;
      API_KEYS.fred="mock";API_KEYS.eia="";
      fetchPrices=async()=>Object.fromEntries(["brent","wti"].map(k=>[k,Object.fromEntries(s.sessions[k].map(i=>[s.dates[i],s[k][i]]))]));
      window.fetch=async()=>({ok:true,json:async()=>({map:{[d]:{DGS10:4.99}}})});
      await loadLive();
      const fresh=STATE.risk;
      const liveParity=JSON.stringify(fresh)===JSON.stringify(RiskEngine.evaluate(STATE));
      const aligned=Research.homeReport().risk.value===fresh.score&&fresh.score===STATE.kpis.composite;
      resetSnapshot();
      const restored=JSON.stringify(STATE.risk)===JSON.stringify(first)&&JSON.stringify(STATE)===base;
      const degraded=structuredClone(STATE);
      degraded.composite[degraded.dates.indexOf(first.asOf)]=null;
      const a=Research.overviewData.model(degraded);
      renderKPIs(a);
      const missing=document.querySelector('[data-metric="composite"]').innerText.includes("缺失")&&
        Research.overviewData.move(a,"composite",5)===null;
      resetSnapshot();
      return {missing,changed:first.score!==fresh.score,liveParity,aligned,restored};
    });
    for(const [k,v] of Object.entries(result))assert(v,k);
    assert.deepEqual(errors,[]);
    console.log("PASS partial refresh, score alignment and snapshot reset");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
