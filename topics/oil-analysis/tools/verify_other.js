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
    await p.click('[data-d="other"]');
    const summary=p.locator("#otherSummary");
    assert.equal(await summary.locator(".horizonRows>div").count(),3);
    assert.equal(await summary.locator(".oilContext>div").count(),0);
    assert.equal(await p.locator("#p_other .geoReading").count(),2);
    assert.match(await summary.innerText(),/独立展示，不计入评分/);
    await summary.locator("summary").click();
    assert.match(await summary.innerText(),/未经收益回测/);
    await summary.locator("summary").click();
    const text=await p.locator("#dk_other").innerText();
    assert(text.includes(await p.evaluate(()=>STATE.risk.dims.other.score.toFixed(2))));
    const ref=require("./sample_checks"),s=await p.evaluate(()=>STATE),oil=ref.oil(s);
    const events=oil.filter(t=>Math.abs(t.ret)>2.5+1e-10);
    const fraction=oil.slice(-20).filter(t=>events.includes(t)).length*5;
    assert(text.includes(fraction.toFixed(2)+"%"));
    const scope=k=>p.click('[data-choice=shockView][data-value='+k+']');
    await scope("cal");
    const cells=p.locator("#p_other [data-oil-date]");
    const start=await p.evaluate(()=>windowDates()[0]),dates=[];
    for(let d=start;d<=s.kpis.latest_date;d=ref.shift(d,1))if(![0,6].includes(new Date(d).getUTCDay()))dates.push(d);
    assert.deepEqual((await cells.evaluateAll(es=>es.map(e=>e.dataset.oilDate))).sort(),dates);
    const valid=oil.filter(t=>t.date>=start);
    assert.deepEqual((await p.locator("[data-oil-date]:enabled").evaluateAll(es=>es.map(e=>e.dataset.oilDate))).sort(),valid.map(t=>t.date));
    const focus=valid.at(-1).date,cell=p.locator('[data-oil-date="'+focus+'"]');
    const xs=oil.slice(-20).map(t=>t.ret),avg=ref.mean(xs);
    const rv=Math.sqrt(252*ref.mean(xs.map(x=>(x-avg)**2)));
    assert((await cell.getAttribute("title")).includes("RV20 "+rv.toFixed(2)+"%"));
    assert.equal(await cell.evaluate(el=>el.style.gridRow),String(new Date(focus).getUTCDay()+1));
    assert.deepEqual(errors,[]);
    console.log("PASS native calendar and intensity");
    const shot=async(k,name=k)=>{
      if(process.env.OIL_SCREENSHOTS)await p.locator(k==="top"?"#dk_other":"#study_other_"+k).screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"production-o"+name+".png")});
    };
    await scope("price");for(const k of ["top","price","rv"])await shot(k);
    const before=await p.evaluate(()=>JSON.stringify([STATE.dims,STATE.composite]));
    const buttons=await p.locator("#p_other .weeklyControls>.choices:first-child button").evaluateAll(bs=>bs.map(b=>[b.dataset.choice,b.dataset.value]));
    for(const key of ["freq","cal"]){
      await scope(key);
      buttons.push(...await p.locator("[data-choice=other_"+key+"]").evaluateAll(bs=>bs.map(b=>[b.dataset.choice,b.dataset.value])));
    }
    assert.equal(buttons.length,15);
    for(const [id,mode] of buttons){
      const shared=["other_price","other_freq","other_cal"].includes(id);
      if(shared)await scope(id.slice(6));
      const root=p.locator(shared?"#study_other_price":"#study_"+id);
      await root.locator('[data-choice="'+id+'"][data-value="'+mode+'"]').click();
      const check=async()=>{
        assert.deepEqual(errors,[]);
        if(mode==="log")return assert(await root.locator("tbody tr").count());
        if(id==="other_cal")return assert(await root.locator(".oilGrid button").count());
        assert(await p.evaluate(id=>{
          const c=charts[id];
          return c&&c.width>300&&c.data.datasets.some(d=>!d.guide&&d.data.some(Number.isFinite));
        },id),id+" "+mode);
      };
      await check();
      if(id==="other_price"&&mode==="log"){
        assert.equal(await root.locator("th").count(),10);
        await root.locator('[data-choice=oilFilter][data-value=all]').click();
        const shown=events.filter(t=>t.date>=start);
        const dates=await root.locator("tbody tr td:first-child").allInnerTexts();
        if(!shown.length){
          assert.deepEqual(dates,["所选区间没有匹配记录"]);
        }else{
          assert.deepEqual(dates,shown.map(t=>t.date).reverse());
          const last=shown.at(-1);
          if(oil.indexOf(last)+20>=oil.length)assert.match(await root.locator("tbody tr").first().innerText(),/待观察/);
          await root.locator('[data-sort="ret"]').click();
          const first=await root.locator("tbody tr td:first-child").first().innerText();
          assert.equal(shown.find(t=>t.date===first)?.ret,Math.max(...shown.map(t=>t.ret)));
        }
        await shot("price","log");
      }
      for(const b of await root.locator(".weeklyControls>.choices:nth-child(2) button").all()){
        await b.click();await check();
      }
    }
    console.log("PASS 15 views, sorting, filters and years");
    await p.click('#study_other_price [data-value="all"]');
    await cell.click();
    assert((await p.locator("#study_other_price .rnote").innerText()).includes(focus));
    const jumps=p.locator("[data-other-jump]");
    assert.equal(await jumps.count(),5);
    for(const b of await jumps.all()){
      const k=await b.getAttribute("data-other-jump"),mode=await b.getAttribute("data-mode");
      await b.click();
      assert.equal(await p.locator('#study_other_'+(k==='freq'?'price':k)+' .weeklyControls>.choices:first-child [aria-pressed=true]').getAttribute("data-value"),mode);
    }
    for(const width of [1152,1280,1440,1920]){
      await p.setViewportSize({width,height:960});await p.waitForTimeout(350);
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("body,#p_other .card,#dk_other button,#p_other .rplot,#p_other .metricBox,#p_other .choices,#p_other .weeklyControls,.oilGrid,#otherSummary .horizonRows>div,#otherSummary,.oilStudy .geoReading")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)),[]);
    }
    for(const n of [1,3,6,12,36,0]){
      await p.evaluate(n=>setRange(n),n);
      assert.equal(await p.locator('#study_other_price .weeklyControls>.choices:first-child [aria-pressed=true]').getAttribute("data-value"),"log");
      assert.equal(await p.locator("#dk_other").innerText(),text);
      await scope("cal");assert.equal(await p.locator("[data-oil-date]:enabled").count(),await p.evaluate(()=>STATE.geoObservations.brent.filter(d=>d>=windowDates()[0]).length));await scope("price");
    }
    assert.equal(before,await p.evaluate(()=>JSON.stringify([STATE.dims,STATE.composite])));
    await p.evaluate(()=>{STATE={...STATE,geoObservations:{brent:[]}};Research.other.render()});
    assert.match(await p.locator("#dk_other").innerText(),/缺失/);
    assert.match(await summary.innerText(),/暂不判断/);
    assert.doesNotMatch(await p.locator("#p_other").innerText(),/NaN|undefined|Infinity/);
    console.log("PASS calendar jump, five tiles, four widths, six ranges, score isolation, missing data");
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
