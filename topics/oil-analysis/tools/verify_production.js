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
    await p.click('[data-d="supply"]');
    const pick=(key,v)=>p.click(`#production [data-choice="${key}"][data-value="${v}"]`);
    const shot=async (k,name=k)=>{
      if(!process.env.OIL_SCREENSHOTS)return;
      const el=p.locator("#output_"+k);
      await el.evaluate(e=>e.scrollIntoView({block:"center"}));
      await p.waitForTimeout(160);
      await el.screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"production-"+name+".png")});
    };
    const summary=p.locator("#output_world");
    await pick("worldView","changes");
    assert.match(await summary.locator(".outputAttribution").innerText(),/OPEC/);
    const initial=await summary.locator(".prodFacts").innerText();
    await pick("worldView","trend");
    assert.equal(await p.locator("#production .prodFacts").count(),4);
    assert(!/NaN|undefined|Infinity/.test(await p.locator("#production").innerText()));
    await shot("world");
    await shot("opec","latestOpec");
    await shot("doc","latestDoc");
    await summary.locator("summary").click();
    assert(await summary.getByText(/仅全球历史产量/).isVisible());
    await summary.locator("summary").click();
    for(const m of [1,3,6,36,60,0,12]){
      await p.evaluate(m=>setRange(m),m);
      assert(await p.evaluate(m=>{
        const all=STATE.steoMonths.slice(0,STATE.steoForecastIndex);
        const expected=all.slice(-m);
        const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const us=STATE.eiaDates.filter((d,i)=>d<=STATE.kpis.latest_date&&(!m||d>=monthStart(STATE.kpis.latest_date,m))&&Number.isFinite(STATE.eiaWeekly.prod[i]));
        return ["world","doc","opec"].every(k=>same(charts["prod_"+k].data.labels,expected))&&
          same(charts.prod_us.data.labels,us)&&same(charts.prod_world.data.datasets[0].data,STATE.steoWorldMonthly.slice(0,all.length).slice(-m));
      },m),"range "+m+" "+errors);
    }
    await pick("projection","on");
    assert(await p.evaluate(()=>{
      const {labels,datasets}=charts.prod_world.data;
      const dash=datasets[0].segment.borderDash;
      const boundary=labels.indexOf(STATE.steoForecastStart);
      return boundary>0&&labels.at(-1)===STATE.steoMonths.at(-1)&&
        labels.every((m,j)=>datasets[0].data[j]===STATE.steoWorldMonthly[STATE.steoMonths.indexOf(m)])&&
        !dash({p1DataIndex:boundary-1})&&dash({p1DataIndex:boundary}).length===2;
    }));
    await shot("world");
    await pick("worldView","mix");
    assert(await p.evaluate(()=>{
      const {labels,datasets}=charts.prod_world.data;
      return labels.every((m,i)=>Math.abs(datasets.reduce((s,d)=>s+d.data[i],0)-STATE.steoWorldMonthly[STATE.steoMonths.indexOf(m)])<1e-6);
    }));
    await shot("world","mix");
    await pick("worldView","changes");
    assert(await p.evaluate(()=>{
      const {labels,datasets}=charts.prod_world.data;
      return labels.every((m,i)=>Math.abs(datasets.slice(0,3).reduce((s,d)=>s+d.data[i],0)-datasets[3].data[i])<1e-6);
    }));
    await shot("world");
    await pick("projection","off");
    await pick("worldView","trend");
    for(const k of ["opec","doc","us"]){
      assert(await p.evaluate(k=>{
        const {labels,datasets:[change,level,avg]}=charts["prod_"+k].data;
        const us=k==="us",dates=us?STATE.eiaDates:STATE.steoMonths;
        const raw=us?STATE.eiaWeekly.prod:k==="opec"?STATE.steoOpecMonthly:STATE.steoDoCTotal;
        return labels.every((d,i)=>{
          const j=dates.indexOf(d),n=us?4:3;
          return level.data[i]===raw[j]&&Math.abs(change.data[i]-(raw[j]-raw[j-1]))<1e-8&&
            Math.abs(avg.data[i]-raw.slice(j-n+1,j+1).reduce((a,b)=>a+b)/n)<1e-8;
        });
      },k),k+" change and moving average");
    }
    await shot("us");
    await pick("usView","annual");
    assert(await p.evaluate(()=>charts.prod_us.data.datasets.length===4&&charts.prod_us.data.datasets[0].data.filter(Number.isFinite).at(-1)===Research.seasonal("prod").current.value));
    await pick("usView","trend");
    for(const k of ["opec","doc"]){
      await pick(k+"View","members");
      const root=p.locator("#output_"+k);
      assert.equal(await root.locator('[data-country][aria-pressed=true]').count(),5);
      await root.locator("[data-country]").first().click();
      assert.equal(await p.evaluate(k=>charts["prod_"+k].data.datasets.length,k),4);
      await pick(k+"Scale","index");
      assert(await p.evaluate(k=>charts["prod_"+k].data.datasets.every(d=>d.data[0]===100),k));
      await root.locator('[data-preset="none"]').click();
      assert.equal(await root.locator("canvas").count(),0);
      await root.locator('[data-preset="all"]').click();
      assert.equal(await p.evaluate(k=>charts["prod_"+k].data.datasets.length,k),k==="opec"?11:10);
      await pick(k+"View","changes");
      for(const index of [0,1]){
        await root.locator("select").selectOption({index});
        assert((await root.locator(".prodFacts header").innerText()).includes(await root.locator("select").inputValue()));
        assert.equal(await summary.locator(".prodFacts").innerText(),initial);
        assert(await p.evaluate(k=>{
          const data=charts["prod_"+k].data, date=document.querySelector("#output_"+k+" select").value;
          const i=STATE.steoMonths.indexOf(date),countries=STATE[k==="opec"?"steoOpecMembers":"steoDocMembers"];
          const total=STATE[k==="opec"?"steoOpecMonthly":"steoDoCTotal"];
          return data.labels.every((n,j)=>Math.abs(countries[n][i]-countries[n][i-1]-data.datasets[0].data[j])<1e-8)
            &&Math.abs(data.datasets[0].data.reduce((a,b)=>a+b)-(total[i]-total[i-1]))<0.05;
        },k));
      }
      await shot(k);
    }
    for(const width of [1024,1280,1440,1920]){
      await p.setViewportSize({width,height:960});await p.waitForTimeout(240);
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("#production,#production section,#production .choices,#production .rplot,#production .metricBox,#production dd,#production dl>div,#production .outputAttribution")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)),[]);
      assert(await p.evaluate(()=>[...document.querySelectorAll("#production section")].every(el=>el.clientWidth>=document.querySelector("#production").clientWidth-3)));
    }
    await p.setViewportSize({width:1024,height:900});
    await p.evaluate(()=>setRange(1));
    await pick("worldView","mix");
    assert(await p.evaluate(()=>{
      const c=charts.prod_world;
      return c.data.labels.length===1&&c.data.datasets.every((d,i)=>d.type==="bar"&&c.getDatasetMeta(i).data[0].height>0);
    }));
    await shot("world","smallsummary");
    await shot("world","single");
    await pick("docView","members");
    await p.click('#output_doc [data-preset="all"]');
    await shot("doc","narrow");
    await p.evaluate(()=>setRange(12));
    await pick("usView","annual");
    await shot("us","annual");
    assert.deepEqual(errors,[]);
    console.log("PASS all 11 production views, 7 ranges, forecast boundary, changes, moving averages, member filters, 4 desktop widths");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
