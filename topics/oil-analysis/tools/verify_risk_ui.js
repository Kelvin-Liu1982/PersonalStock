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
 await p.click("#riskItems summary >> nth=0");assert.equal(await p.locator("#riskItems details[open]").count(),1);
 assert.equal(await p.locator("#riskItems tbody tr").count(),24);
 assert.equal(await p.locator("#riskItems details").count(),5);
 for(const width of [1152,1280,1440,1920]){
   await p.setViewportSize({width,height:960});
   await p.evaluate(()=>document.querySelectorAll("#riskItems details").forEach(el=>el.open=true));
   for(const mode of ["trend","dim","stack","bridge","rank"]){
     await pick("homeRisk",mode);
     await check();
     assert.doesNotMatch(await p.locator("#p_overview").innerText(),/\bV[12]\b|正式|研究|并行|双模型/);
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
       [...document.querySelectorAll("#riskItems table")].every(t=>t.getBoundingClientRect().right<=innerWidth)));
   }
 }
 await shot("details","riskItems");
 assert.equal(await p.evaluate(()=>JSON.stringify(STATE)),original);
 console.log("PASS five risk views and 24 inputs at four widths");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
