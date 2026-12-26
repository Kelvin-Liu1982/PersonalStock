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
    await p.goto(pathToFileURL(path.resolve(__dirname,"../output/crude_oil_dashboard.html")).href);
    const click=(key,v)=>p.click('[data-choice="'+key+'"][data-value="'+v+'"]');
    const active=k=>p.locator('[data-choice="'+k+'"][aria-pressed=true]').getAttribute("data-value");
    const shot=async(k,id=k)=>{
      if(!process.env.OIL_SCREENSHOTS)return;
      const el=p.locator(k==="top"?"#dk_corr":k==="toolbar"?".corrTool":"#study_corr_"+k);
      await el.screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"production-c"+id+".png")});
    };
    const original=await p.evaluate(()=>JSON.stringify([STATE.dims,STATE.composite]));
    await p.click('[data-d="corr"]');
    assert.deepEqual(errors,[]);
    assert.equal(await p.locator(".matrix button").count(),100);
    assert.equal(await p.locator("[data-corr-jump]").count(),4);
    const axes=async()=>p.locator("[data-axis]").evaluateAll(es=>es.map(el=>el.value));
    const coeff=()=>p.locator('#dk_corr .geoMain strong').allInnerTexts();
    const initial=await coeff();
    const ref=require("./sample_checks"),s=await p.evaluate(()=>STATE);
    const pairs=ref.dollarPairs(s),start=ref.month(s.kpis.latest_date,-12);
    const section=pairs.filter(t=>t.date>=start),full=ref.regression(section);
    const roll=ref.regression(pairs.slice(-60)).r;
    assert.equal(initial[0],full.r.toFixed(3));
    assert.equal(initial[1],roll.toFixed(3));
    assert.equal(Number(initial[3]),section.length);
    const read=()=>p.locator("#corrRead").innerText();
    const strength=v=>v===0?"零相关":(Math.abs(v)>=.6?"强":Math.abs(v)>=.3?"中等":"弱")+(v>0?"正":"负")+"相关";
    assert((await read()).includes(strength(roll)));
    assert.match(await read(),/60 期滚动/);
    assert((await read()).includes((100*full.r2).toFixed(1)+"%"));
    for(const k of ["toolbar","top","matrix","rolling","scatter"])await shot(k);
    const views=await p.locator(".corrStudy .weeklyControls>.choices:first-child button").evaluateAll(es=>es.map(e=>[e.dataset.choice,e.dataset.value]));
    assert.equal(views.length,14);
    for(const [k,v] of views){
      await click(k,v);
      assert.deepEqual(errors,[]);
      const root=p.locator("#study_"+k);
      assert.equal(await active(k),v);
      assert(await root.locator("canvas, tbody tr").count(),k+" "+v);
      if(v==="event")for(const filter of ["rest","big","all"])await click("corrEvent",filter);
      if(v==="rank")await click("rankType","abs");
      if(v==="table"){
        await click("corrFilter","excluded");
        assert(await root.locator("tbody tr").count());
        await click("corrFilter","all");await p.click("[data-sort=x]");
      }
      if(v==="change"){
        const before=await p.locator(".matrix [aria-pressed=true]").innerText();
        await p.locator("#study_corr_matrix [data-choice=rolling][data-value='20']").click();
        assert.match(await read(),/20 期滚动/);
        assert.notEqual(await p.locator(".matrix [aria-pressed=true]").innerText(),before);
      }
    }
    console.log("PASS 14 views and filtering");
    await p.click('.matrix [data-y=brent][data-x=wti]');
    assert.deepEqual(await axes(),["brent","wti"]);
    const oilText=await p.locator(".corrContext").innerText();
    assert.match(oilText,/库欣/);
    await p.click("#corrSwap");
    assert.equal(await p.locator(".corrContext").innerText(),oilText);
    assert.deepEqual(await axes(),["wti","brent"]);
    await p.selectOption("[data-axis=x]","dgs10");
    await click("method","spearman");await click("sample","common");await click("mode","weekly");
    await p.locator("#periods button").first().click();
    assert.equal(await active("method"),"spearman");
    assert.equal(await active("sample"),"common");
    assert.equal(await active("mode"),"weekly");
    assert.equal((await coeff())[0],"—");
    assert.match(await read(),/暂不解读基本面/);
    assert.match(await read(),/周度变化 · Spearman · 共同样本/);
    assert.equal(await p.locator("#study_corr_rolling [data-choice=rolling]").first().innerText(),"13 周");
    assert.deepEqual(errors,[]);
    await p.evaluate(()=>setRange(12));
    await click("mode","level");
    assert.match(await read(),/长期趋势/);
    for(const mode of ["diff","daily"])await click("mode",mode);
    await click("sample","pair");await click("method","pearson");
    for(const factor of ["dxy","dff","dgs10","spread"]){
      await p.click('[data-d=macro]');
      await click("macroFactor",factor);
      const value=await p.locator("#study_macro_link .metricBox strong").innerText();
      await p.click("#openCorrelation");
      assert.deepEqual(await axes(),["brent",factor]);
      assert.match(value,/同向变化|反向变化|一方持平|样本不足/);
      if(factor==="dxy")assert.equal((await coeff())[0],full.r.toFixed(3));
      if(factor==="dff"&&(await coeff())[0]==="—")assert.match(await read(),/不足|恒定/);
      assert.doesNotMatch(await read(),/NaN|undefined|Infinity|null/);
      assert.equal(await p.evaluate(()=>periodMonths),12);
      await p.click("[data-macro-back]");
      assert.equal(await active("macroFactor"),factor);
      assert.equal(await active("macro_link"),"level");
    }
    console.log("PASS 4 round trips, swap, shared parameters, interval r");
    await click("macroFactor","dxy");await p.click("#openCorrelation");
    assert.deepEqual(await coeff(),initial);
    for(let i=0;i<4;i++)await p.locator("[data-corr-jump]").nth(i).click();
    await click("corr_matrix","coef");
    for(const width of [1152,1280,1440,1920]){
      await p.setViewportSize({width,height:960});await p.waitForTimeout(300);
      if(width===1152)await shot("matrix","small");
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("body,#corrRead,.corrReadGrid>div,.corrContext,#p_corr .card,#dk_corr button,.corrStudy .rplot,.corrStudy .metricBox,.corrStudy .choices,.corrStudy .weeklyControls,.corrInputs,.matrix")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)),[]);
    }
    assert.equal(original,await p.evaluate(()=>JSON.stringify([STATE.dims,STATE.composite])));
    assert.doesNotMatch(await p.locator("#p_corr").innerText(),/NaN|undefined|Infinity/);
    console.log("PASS 8 jumps, desktop layout, score isolation");
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
