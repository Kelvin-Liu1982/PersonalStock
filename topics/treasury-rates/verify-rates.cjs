const {chromium}=require('playwright'),{pathToFileURL}=require('url'),assert=require('node:assert');
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
const page=await browser.newPage(), errors=[];
page.on('pageerror',e=>errors.push(String(e)));
await page.route(/^https?:/,r=>r.abort());
for(const file of ['output/flows.html','output/framework.html','output/drivers.html','国债传导研究.html','dividend-index/红利与国债.html','sector-dividends/行业红利与国债.html']){
await page.setViewportSize({width:1360,height:860});
await page.goto(pathToFileURL(file).href);
console.log(file,await page.title(),errors);
assert.deepEqual(errors,[]);
if(file.includes('flows')){
console.log(await page.locator('#summary').innerText());
assert.equal(await page.locator('#heat tbody tr').count(),15);
assert.equal(await page.locator('#holding tbody tr').count(),5);
for(const [id,v] of [['basis','月末'],['curve','不含2年期'],['win','60'],['month','2017-10'],['period','托管长样本']])await page.selectOption('#'+id,v);
assert.equal(await page.locator('#heat tbody tr').count(),10);
await page.locator('#heat tbody tr').last().click();
assert.equal(await page.locator('#metric').inputValue(),'非法人产品');
assert.equal(await page.locator('#errors tbody tr').count(),59);
assert(!/NaN|undefined/.test(await page.locator('body').innerText()));
}else if(file.includes('framework')){
assert.equal(await page.locator('.state').count(),24);
const pdf=await page.pdf({format:'A4',printBackground:true});console.log('PDF pages',pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length);
}else if(file.includes('drivers')){
assert.equal(await page.locator('#tests tbody tr').count(),9);
assert.equal(await page.locator('#extended tbody tr').count(),1);
console.log(await page.locator('#gain').innerText());
for(const k of ['政策利率','政府债净融资','对政府债权增量','信用利差']){
 await page.selectOption('#viewFactor',k);
 assert.equal(await page.locator('#seriesPlot svg').count(),1);
}
for(const [k,v] of [['basis','月末'],['model','含2年期'],['windowSize','60']])await page.selectOption('#'+k,v);
await page.selectOption('#month',{index:100});assert(await page.locator('#expandMonth').isHidden());await page.click('#recent');assert(await page.locator('#expandMonth').isVisible());
console.log(await page.locator('#tiles').innerText());
assert.equal(await page.locator('#variants tbody tr').count(),8)
}else{
await page.click('#timing summary');
await page.selectOption('#horizon','0');
assert((await page.locator('#timingTable tbody').innerText()).includes('—'));
await page.selectOption('#horizon','11');
console.log(await page.locator('#timingTable tbody tr').first().innerText());
await Promise.all([page.waitForURL(/basis=end/),page.selectOption('#rateBasis','end')]);
console.log(await page.locator('header .ui-note').innerText());
for(const id of ['mode','model','line','metric']){
 if(await page.locator('#'+id).count())for(const value of await page.locator('#'+id+' option').evaluateAll(opts=>opts.map(o=>o.value)))await page.selectOption('#'+id,value)
}
}
await page.setViewportSize({width:390,height:844});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390,file+' 手机宽度溢出');
assert.deepEqual(errors,[]);
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
