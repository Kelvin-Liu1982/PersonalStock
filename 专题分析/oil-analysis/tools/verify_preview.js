// Offline desktop regression against the generated dashboard.
const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:960},offline:true});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(4000);
    const root="http://preview.test/";
    await p.route(root,route=>route.fulfill({path:path.resolve("output/crude_oil_dashboard.html"),contentType:"text/html"}));
    for(const name of ["chart.umd.min.js","echarts.min.js"])
      await p.route(root+"vendor/"+name,route=>route.fulfill({path:path.resolve("output/vendor",name),contentType:"text/javascript"}));
    await p.goto(root);
    await p.evaluate(async()=>{
      function check(ok,msg){if(!ok)throw Error(msg)}
      const s=SNAPSHOT,before=JSON.stringify(s),ids=EIA_PRICE_IDS.ids,fb=EIA_PRICE_IDS.fallback;
      const common=s.sessions.brent.filter(i=>s.sessions.wti.includes(i));
      const d=s.dates[common.at(-1)],price={},weekly={},weeks=s.eiaDates.slice(-5);
      for(const k of ["brent","wti"])price[ids[k]]=Object.fromEntries(common.map(i=>[s.dates[i],s[k][i]]));
      for(const [k,id] of Object.entries(EIA_SERIES.ids)){
        weekly[id]=Object.fromEntries(weeks.flatMap(date=>{
          const v=s.eiaWeekly[k][s.eiaDates.indexOf(date)];
          return v==null?[]:[[date,v*(k==="util"?1:1000)]];
        }));
      }
      const fred={[d]:{[fb.brent]:71,[fb.wti]:69}};
      let failWeekly=false;
      window.fetch=async url=>{
        const map=url.includes("/api/fred")?fred:url.includes(ids.brent)?price:failWeekly?null:weekly;
        return {ok:!!map,json:async()=>({map})};
      };
      check((await fetchPrices("mock","mock")).__src==="EIA日度","same date priority");
      const last=price[ids.wti][d];
      delete price[ids.wti][d];
      const pair=await fetchPrices("mock","mock");
      check(pair.__src==="FRED回落"&&pair.brent[d]===71&&pair.wti[d]===69&&Object.keys(pair.brent).length===1,"mixed sources");
      price[ids.wti][d]=last;
      API_KEYS.eia="mock";API_KEYS.fred="mock";
      await loadLive();
      check(STATE!==s&&STATE.kpis.latest_date===d&&JSON.stringify(STATE.eiaDates)===JSON.stringify(weeks),"preview axes "+$("status").textContent);
      for(const k of [...Object.keys(EIA_SERIES.ids),"gross"]){
        check(STATE.eiaWeekly[k].every((v,i)=>{
          const expected=s.eiaWeekly[k][s.eiaDates.indexOf(weeks[i])];
          return expected==null?v===null:Number.isFinite(v)&&Math.abs(v-expected)<1e-6;
        }),k);
      }
      delete weekly[EIA_SERIES.ids.spr];
      await loadLive();
      check($("status").textContent.includes("spr")&&STATE.eiaWeekly.gross.every(v=>v===null),"missing SPR");
      failWeekly=true;
      await loadLive();
      check($("status").textContent.includes("EIA周度")&&STATE.eiaDates.length===s.eiaDates.length&&STATE.brent.at(-1)===price[ids.brent][d],"weekly failure isolation");
      resetSnapshot();
      check(STATE===s&&JSON.stringify(s)===before,"snapshot changed");
    });
    assert.deepEqual(errors,[]);
    console.log("PASS price fallback, weekly units, missing SPR, source isolation, snapshot reset");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
