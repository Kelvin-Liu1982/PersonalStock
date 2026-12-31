const {chromium}=require("playwright"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await b.newPage({offline:true,viewport:{width:1440,height:960}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(4500);
 await p.goto(pathToFileURL(path.resolve("output/crude_oil_dashboard.html")).href);
 const fs=require("node:fs"),original=fs.readFileSync("data/governance/judgments.json","utf8");
 assert.equal(await p.locator("#oilArchive").textContent(),original);
 const box=p.locator("#judgments");
 await box.evaluate(e=>e.open=true);
 for(const width of [1152,1440]){
   await p.setViewportSize({width,height:920});
   for(const tab of Object.keys(require("../output/oil_analysis.json").modules)){
     await p.click('button[data-d="'+tab+'"]');
     assert.equal(await p.inputValue("#jhScope"),tab);
     await p.selectOption("#jhFilter","全部记录");
     await box.locator(".jhRow>summary").first().click();
     assert(await box.evaluate(e=>e.scrollWidth<=e.clientWidth+1),tab);
   }
 }
 const fixture=JSON.parse(original);
 const first=fixture.entries[0],key="supply/week.total";
 const sample={...first.delta[key],dates:["2026-12-11"],side:1,label:"偏多",text:"测试原文"};
 first.delta[key]=sample;
 fixture.entries=[first];
 for(const [date,side,label,num] of [
   ["2026-12-11",1,"偏多",10],["2026-12-18",1,"偏多",12],["2026-12-18",-1,"偏空",13],
   ["2026-12-25",null,"最新周缺项",null],["2027-01-01",1,"偏多",11]]){
   fixture.entries.push({...first,batch:date,delta:{[key]:{...sample,label,side,dates:[date],values:{value:num,unit:"百万桶"},text:"测试修订 "+num}}});
 }
 const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8").replace(original,()=>JSON.stringify(fixture).replaceAll("<","\\u003c"));
 const q=await b.newPage({offline:true,viewport:{width:1280,height:920}});
 q.on("pageerror",e=>errors.push(e.message));
 const tmp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"oil-history-"));
 const page=path.join(tmp,"fixture.html");
 const base=pathToFileURL(path.resolve("output")+"/").href;
 fs.writeFileSync(page,html.replace("<head>",'<head><base href="'+base+'">'));
 q.setDefaultTimeout(5000);
 try{await q.goto(pathToFileURL(page).href)}finally{fs.unlinkSync(page);fs.rmdirSync(tmp)}
 assert.deepEqual(errors,[]);
 await q.click('button[data-d="supply"]');
 await q.locator("#judgments").evaluate(e=>e.open=true);
 const row=q.locator(".jhRow");
 assert.match(await row.innerText(),/恢复判断/);
 await q.selectOption("#jhTo","3");
 assert.match(await row.innerText(),/方向反转/);
 await q.click("#jhWeek");
 assert.equal(await q.inputValue("#jhFrom"),"1");
 await row.locator(":scope>summary").click();
 assert.match(await row.innerText(),/测试修订 10/);
 assert.match(await row.innerText(),/测试修订 13/);
 await q.selectOption("#jhTo","2");
 assert.match(await row.innerText(),/方向维持[\s\S]*2 期/);
 await q.selectOption("#jhTo","1");
 assert.match(await row.innerText(),/同观测期更新[\s\S]*1 期/);
 await q.selectOption("#jhTo","0");
 assert.match(await q.locator("#judgments>summary").innerText(),/首次留档/);
 await q.selectOption("#jhScope","all");
 assert.equal(await row.count(),Object.keys(first.delta).length);
 const checks=await q.evaluate(()=>{
   const a={label:"中性",side:0,dates:["2026-12-11"],values:{value:1},rule:1};
   const t={...a,side:-1,label:"偏空"};
   return [OilHistory.classify(a,t),OilHistory.classify(t,{...a,rule:2}),OilHistory.classify(t,null),
     OilHistory.classify(t,{...a,label:"历史对照"}),OilHistory.classify(a,a)];
 });
 assert.deepEqual(checks,["转为明确方向","口径变化","退出跟踪","暂停判断","未变化"]);
 assert.deepEqual(errors,[]);
 assert.equal(original,fs.readFileSync("data/governance/judgments.json","utf8"));
 console.log("PASS 8 tabs, 2 desktop widths, 6 isolated editions, weekly comparison, same-period revisions, continuity, reversal, recovery, scope");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
