const {chromium}=require("playwright"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await b.newPage({offline:true,viewport:{width:1440,height:960}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(4500);
 await p.goto(pathToFileURL(path.resolve("output/crude_oil_dashboard.html")).href);
 const initial=await p.evaluate(()=>JSON.stringify(STATE));
 const brief=p.locator("#brief");
 const view=()=>p.locator(".homeHorizons").innerText();
 const original=await view();
 for(const width of [1280,1440,1600,1920]){
  await p.setViewportSize({width,height:960});
  assert(await brief.evaluate(b=>[b,...b.querySelectorAll(".homeHorizons>div,.homeGroups,.homeWatch")].every(el=>el.scrollWidth<=el.clientWidth+1)));
 }
 await p.evaluate(()=>setRange(1));assert.equal(await view(),original);
 await p.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async value=>window.saved=value},configurable:true}));
 await p.click("#copyBrief");
 const text=await p.evaluate(()=>window.saved);
 for(const word of ["分期限研判","市场验证","后续关注","不参与风险评分"])assert(text.includes(word));
 assert.doesNotMatch(text,/undefined|NaN|Infinity|null/);
 await p.evaluate(()=>navigator.clipboard.writeText=async()=>{throw Error("blocked")});
 await p.click("#copyBrief");
 assert.equal(await brief.locator("textarea").inputValue(),text);
 assert(await brief.locator("textarea").evaluate(b=>b.selectionEnd===b.value.length&&b.selectionStart===0));
 // Independent navigation contract. Swapping two otherwise valid destinations must fail.
 const destinations={
   crude:["supply","season_supply"],gas:["demand","season_demand"],
   production:["supply","output_world"],china:["demand","study_cnproc"],
   rig:["supply","rigActivity"],lead:["demand","study_pmi"],
   buffer:["supply","sparecap"],geo:["geo","study_geo_term"],
   macro:["macro","study_macro_dxy"],other:["other","study_other_price"],
   corr:["corr","study_corr_rolling"],forecast:["outlook","fcSummary"]
 };
 const entries=await p.evaluate(()=>Research.homeReport().entries);
 const keys=Object.keys(destinations).sort();
 assert.deepEqual(Object.keys(entries).sort(),keys);
 const rendered=await p.locator(".homeSources [data-evidence]").evaluateAll(es=>es.map(e=>e.dataset.evidence).sort());
 assert.deepEqual(rendered,keys);
 for(const [id,[tab,target]] of Object.entries(destinations)){
  const entry=entries[id];
  assert.deepEqual([entry.id,entry.tab,entry.target],[id,tab,target]);
  await p.evaluate(()=>document.querySelector("#moreBrief").open=true);
  await p.click('.homeSources [data-evidence="'+id+'"]');
  assert(await p.locator("#p_"+tab).isVisible(),tab);
  assert(await p.locator("#p_"+tab+" #"+target).isVisible(),target);
  await p.click("[data-d=overview]");
 }
 assert.equal(await p.evaluate(()=>JSON.stringify(STATE)),initial);
 await p.evaluate(()=>{STATE={...STATE,eiaWeekly:{},eiaDates:[],geoObservations:{},meta:{calendarApprox:true},macroNative:{}};renderOverview()});
 assert.match(await view(),/数据不足/);
 assert.doesNotMatch(await brief.innerText(),/undefined|NaN|Infinity|null/);
 assert.deepEqual(errors,[]);
 console.log("PASS widths, fixed horizons, clipboard, fallback, evidence IDs and destinations, isolation, missing data");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
