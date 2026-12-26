const {chromium}=require("playwright"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await b.newPage({offline:true,viewport:{width:1440,height:960}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(4500);
 await p.goto(pathToFileURL(path.resolve("output/crude_oil_dashboard.html")).href);
 const pick=(k,v)=>p.click('#p_overview [data-choice="'+k+'"][data-value="'+v+'"]');
 const check=async()=>{assert.deepEqual(errors,[]);assert.doesNotMatch(await p.locator("#p_overview").innerText(),/NaN|undefined|Infinity|null/)};
 const shot=async(k,id)=>{if(process.env.OIL_SCREENSHOTS)await p.locator("#"+id).screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"ov-"+k+".png")})};
 const original=await p.evaluate(()=>JSON.stringify(STATE));
 await check();assert.equal(await p.locator("#kpis svg").count(),6);
 for(const n of [0,36,12,6,3,1]){
  await p.evaluate(n=>setRange(n),n);await check();
  if(n===1){
   const {change,start}=await p.evaluate(()=>{
     const points=k=>STATE.sessions[k].map(i=>({d:STATE.dates[i],v:STATE[k][i]}));
     const base=rows=>rows.findLast(t=>t.d<=monthStart(rows.at(-1).d,1));
     const b=points("brent"),w=points("wti");
     return {change:delta(100*(b.at(-1).v/base(b).v-1),2,"%"),start:[base(b).d,base(w).d].sort()[0]};
   });
   for(const k of ["#brief","#home_market","[data-metric=brent]"])assert((await p.locator(k).innerText()).includes(change),k+" "+change);
   assert.equal(await p.evaluate(()=>charts.market.data.labels[0]),start);
  }
 }
 for(const v of ["return","draw","spot"]){
  await pick("homePrice",v);
  for(const o of ["wti","brent","both"])await pick("homeOil",o);
  await check();
 }
 await pick("homePrice","spot");
 for(const v of ["dim","stack","trend","bridge"]){
  await pick("homeRisk",v);
  for(const n of [1,20,60,5])await pick("homeSpan",n);
  await check();
 }
 const expected=await p.evaluate(()=>{const x=STATE.sessions.brent.map(i=>STATE.composite[i]);return [x.at(-1),x.at(-6)].every(Number.isFinite)?(x.at(-1)-x.at(-6)).toFixed(2):"—"});
 assert((await p.locator("#home_riskTrend").innerText()).includes(expected));
 await shot("bridge","home_riskTrend");
 for(const v of ["global","buffer","us"]){
  await pick("homeBalance",v);await check();
  if(v!=="us"){assert.equal(await p.locator(".homeTiles button").count(),4);await shot(v,"homePhysical")}
 }
 for(const v of ["finance","physical","price"]){
  await pick("homeRank",v);await check();
  if(v!=="physical")for(const n of [12,0,36])await pick("history",n);
 }
 console.log("PASS six periods, prices, risk, bridge, physical comparisons, ranks");
 for(const width of [1152,1280,1440,1920]){
  await p.setViewportSize({width,height:960});await p.waitForTimeout(330);
  const over=await p.evaluate(()=>[...document.querySelectorAll("body,#p_overview .card,#kpis button,#kpis .moves,#drivers .rvDim,.homePlot .metricBox,#ranks .percentile,#balance button")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
  assert.deepEqual(over,[],width+" "+JSON.stringify(over));
 }
 assert.equal(await p.locator("#news,#alerts,.feeds").count(),0);
 assert(await p.evaluate(()=>!["crudeNews","crudeNewsMeta","alerts"].some(k=>k in SNAPSHOT)));
 const back=()=>p.click("[data-d=overview]");
 await back();
 for(const [k,tab] of Object.entries({brent:"overview",wti:"overview",spread_bw:"geo",vol20:"other",dxy:"macro",composite:"overview"})){
  await p.click('[data-metric="'+k+'"]');assert(await p.locator("#p_"+tab).isVisible());await back();
 }
 for(const key of ["global","buffer"]){
  await pick("homeBalance",key);
  for(let i=0;i<4;i++){
   const el=p.locator(".homeTiles button").nth(i),target=await el.getAttribute("data-focus");
   await el.click();assert(await p.locator("#"+target).isVisible(),target);await back();
  }
 }
 await pick("homeBalance","us");
 for(const k of ["supply","demand","geo","macro","other"]){
  await p.click('#drivers [data-tab="'+k+'"]');assert(await p.locator("#p_"+k).isVisible());await back();
 }
 assert.equal(await p.evaluate(()=>JSON.stringify(STATE)),original);
 console.log("PASS removed feeds, 20 jumps, four desktop widths and state isolation");
 await p.evaluate(()=>{STATE={...SNAPSHOT,geoObservations:{},meta:{calendarApprox:true},eiaWeekly:{},eiaDates:[],macroNative:{}};renderOverview()});
 await check();assert.equal(await p.locator("#home_market canvas").count(),0);
 await p.evaluate(()=>{STATE=computeDerived(SNAPSHOT,null);STATE.kpis.latest_date=STATE.dates.at(-1);renderAll()});
 await check();assert.equal(await p.locator("#home_market canvas").count(),1);
 console.log("PASS missing and live data");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
