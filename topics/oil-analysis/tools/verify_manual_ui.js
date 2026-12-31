const {chromium}=require("playwright"),path=require("node:path"),assert=require("node:assert/strict");
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1152,height:920}});
  p.setDefaultTimeout(8000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const file=path.resolve("output/crude_oil_dashboard.html");
  await p.goto(pathToFileURL(file).href);
  await p.click("#checkWeek");
  assert.match(await p.innerText("#weekProgress"),/只读文件/);
  let posts=0,checks=0;
  const root="http://127.0.0.1:8765/";
  await p.route(root,r=>r.fulfill({path:file,contentType:"text/html"}));
  for(const name of ["chart.umd.min.js","echarts.min.js"])
   await p.route(root+"vendor/"+name,r=>r.fulfill({path:path.resolve("output/vendor",name),contentType:"text/javascript"}));
  const state=require("../output/oil_update.json");
  await p.route(root+"api/update/status",route=>{
    const running=posts&&++checks===1;
    const result=posts?{status:"success",message:"更新完成",period:state.period,previous:state.period,
      asOf:state.asOf,previousAsOf:state.asOf,weeks:[],daily:[],weekly:[],coverage:{},edition:state.edition,
      validation:"通过",revisionCount:state.revisionCount}:{};
    return route.fulfill({json:{running,token:"mock",phase:"采集测试",result}});
  });
  await p.route(root+"api/update/weekly",route=>{
    assert.equal(route.request().method(),"POST");
    assert.equal(route.request().headers()["x-oil-token"],"mock");
    posts++;
    return route.fulfill({status:202,json:{accepted:true}});
  });
  await p.goto(root);
  await p.waitForFunction(()=>document.querySelector("#checkWeek").disabled===false);
  await p.click("#checkWeek");
  await p.waitForSelector("#checkWeek:disabled");
  await p.waitForSelector("#weekBody button");
  await p.click("#weekBody button");
  assert(await p.locator("#judgments").evaluate(el=>el.open));
  assert.equal(posts,1);
  assert.deepEqual(errors,[]);
  console.log("PASS file guidance, single POST, progress, reload, history link");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
