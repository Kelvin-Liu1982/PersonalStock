const {chromium}=require("playwright"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),path=require("node:path");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await b.newPage({offline:true,viewport:{width:1440,height:960}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(4500);
 await p.goto(pathToFileURL(path.resolve("output/crude_oil_dashboard.html")).href);
 const state=require('../output/oil_update.json');
 const box=p.locator("#oilOps");
 const dates=await p.evaluate(()=>[STATE.kpis.latest_date,STATE.eiaDates.at(-1)]);
 assert.deepEqual(dates,[state.asOf,state.period]);
 assert.deepEqual(await p.locator("#asof time").allTextContents(),dates);
 assert.deepEqual(await p.locator("#asof time").evaluateAll(es=>es.map(e=>e.dateTime)),dates);
 assert.equal(await p.locator(".operationRow .controls").count(),0);
 assert(await p.evaluate(()=>STATE===SNAPSHOT&&Research.homeReport().risk.value===STATE.kpis.composite));
 await box.locator("summary").click();
 for(const width of [1152,1440]){
   await p.setViewportSize({width,height:920});
   assert(await p.locator("header.top").evaluate(el=>el.scrollWidth<=el.clientWidth+1&&
     el.querySelector("time").getBoundingClientRect().right<=el.getBoundingClientRect().right));
   assert(await box.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   assert((await box.innerText()).includes(state.period));
   assert((await box.innerText()).includes(state.status));
 }
 assert.equal(await p.evaluate(()=>STATE.kpis.composite),state.score);
 assert.equal(await p.evaluate(()=>JSON.parse(document.getElementById('oilArchive').textContent).entries.length),state.edition);
 await p.click('#oilOps a[href="oil_data_inventory.html"]');
 // Read the source registry against the disk dataset independently of both HTML tables.
 const python=process.env.OIL_TEST_PYTHON||(
   require("node:fs").existsSync(".venv/bin/python")?".venv/bin/python":"python3");
 const source=JSON.parse(require("node:child_process").execFileSync(python,["-c",`
import json
from src.dataio import load_data
from src.pipeline.catalog import catalog
print(json.dumps(catalog(load_data())))
`],{encoding:"utf8"}));
 const unique=rows=>{
   const names=rows.map(r=>r[0]);
   assert(names.length&&names.every(n=>n.trim()),"empty group");
   assert.equal(new Set(names).size,names.length,"duplicate group");
   return rows.sort(([a],[b])=>a.localeCompare(b,"en"));
 };
 // Multiple groups share brent/wti keys. Verify the group name, field and cadence together.
 const rows=()=>p.locator("section:visible tbody tr:visible").evaluateAll(es=>
   es.map(e=>Array.from(e.cells,c=>c.textContent)));
 const group=([cadence,name,grain,coverage,,,,key])=>[name,key,cadence,grain,coverage];
 assert.deepEqual(unique((await rows()).map(group)),unique(source.map(group)));
 await p.getByRole("button",{name:/更新监控/}).click();
 const all=await rows();
 assert.deepEqual(unique(all.map(r=>[r[0],r[3]])),unique(source.map(r=>[r[1],r[3]])));
 const names=source.filter(r=>r[7]==="ovx").map(r=>r[1]);
 assert(names.length,"missing OVX registration");
 await p.fill('input[type=search]','ovx');
 const matches=all.filter(r=>r.join("").toLowerCase().includes("ovx"));
 assert.deepEqual(await rows(),matches);
 assert(names.every(n=>matches.some(r=>r[0]===n)));
 await p.fill('input[type=search]','');
 assert.deepEqual(await rows(),all);
 console.log("PASS registry and monitoring",all.length,"groups");
 assert.deepEqual(errors,[]);
 console.log('PASS desktop operations panel, report, monitoring and search');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
