const {chromium}=require("playwright"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await b.newPage({offline:true,viewport:{width:1440,height:960}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(4500);
 await p.goto(pathToFileURL(path.resolve("output/crude_oil_dashboard.html")).href);
 const {modules}=require("../output/oil_analysis.json");
 const report=await p.evaluate(()=>JSON.parse(JSON.stringify(Research.analysis.report())));
 assert.deepEqual(report.issues,[]);
 assert.deepEqual(report.modules,modules);
 const box=p.locator("#analysisNotes");
 for(const width of [1152,1440]){
   await p.setViewportSize({width,height:960});
   for(const [tab,items] of Object.entries(modules)){
     await p.click('button[data-d="'+tab+'"]');
     await box.evaluate(e=>e.open=true);
     assert.equal(await box.locator(":scope > div").count(),items.length,tab);
     assert((await box.innerText()).includes(items[0].name),tab);
     assert(await box.evaluate(e=>e.scrollWidth<=e.clientWidth+1),tab+" "+width);
   }
 }
 const missing=await p.evaluate(()=>{
   const copy=structuredClone(STATE);
   copy.eiaWeekly.gasinv[copy.eiaDates.length-1]=null;
   return Research.analysis.report(copy).modules.demand.find(t=>t.id==="week.gasinv");
 });
 assert.equal(missing.side,null);
 assert.match(missing.label,/缺项|待核验/);
 const paused=await p.evaluate(()=>{
   const copy=structuredClone(STATE);
   for(const k of ["total","gasinv","gasSupplied"])copy.eiaWeekly[k][copy.eiaDates.length-1]=null;
   const m=Research.analysis.report(copy).modules;
   return [m.demand.find(t=>t.id==="gas").side,m.overview.find(t=>t.id==="horizon.0").label];
 });
 assert.deepEqual(paused,[null,"数据不足"]);
 assert.deepEqual(errors,[]);
 console.log("PASS offline dashboard and exported facts, 8 tabs, desktop widths, missing weekly input");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
