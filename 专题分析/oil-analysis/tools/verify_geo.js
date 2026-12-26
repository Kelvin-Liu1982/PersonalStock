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
    await p.click('[data-d="geo"]');
    const summary=p.locator("#geoSummary");
    const initial=await summary.innerText();
    assert.match(initial,/独立展示，不计入评分/);
    assert.equal(await summary.locator(".horizonRows>div").count(),3);
    assert.equal(await p.locator(".geoReading").count(),4);
    await summary.locator("summary").click();
    assert(await summary.locator("details p").first().isVisible());
    await summary.locator("summary").click();
    const check=async()=>p.evaluate(()=>{
      const model=Research.geo.model(),s=model.series;
      const check=(test,why)=>{if(!test)throw new Error(why)};
      check(Research.geo.structure(0)==="平坦","flat");
      check(s.cot.length>0&&s.cot.every(r=>r.v===r.long-r.short&&r.d<=model.end),"CFTC");
      check(s.term.length>0&&s.term.every(r=>Math.abs(r.front-r.far-r.v)<.0006&&r.substitute===(r.contract!==r.target)),"contracts");
      check(s.bw.every(r=>Math.abs(r.v-r.brent+r.wti)<1e-6),"spot");
      check(!charts.geo_score,"duplicate score");
      for(const k of ["bw","ovx","cot","term"]){
        const a=s[k].filter(r=>r.d>=windowDates()[0]),c=charts["geo_"+k];
        check(a.length===c.data.labels.length&&a.every((r,i)=>c.data.labels[i]===r.d&&c.data.datasets[0].data[i]===r.v),k+" dates");
      }
      const missing=Research.geo.model({...STATE,brentCotMeta:{},brentTermMeta:{},geoObservations:{}});
      check(!missing.series.cot.length&&!missing.series.term.length&&!missing.series.ovx.length&&missing.issues.length>0,"missing");
      return Object.fromEntries(Object.entries(s).map(([k,v])=>[k,v.length]));
    });
    for(const n of [1,3,6,12,36,60,0]){
      await p.evaluate(n=>setRange(n),n);
      await check();
      assert.equal(await summary.innerText(),initial);
    }
    await p.evaluate(()=>setRange(12));
    const shot=async k=>{
      if(!process.env.OIL_SCREENSHOTS)return;
      const el=p.locator(k==="top"?"#dk_geo":"#study_geo_"+k);
      await el.evaluate(e=>e.scrollIntoView({block:"center"}));
      await p.waitForTimeout(240);
      await el.screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"production-geo"+k+".png")});
    };
    await shot("top");await shot("term");
    const state=await p.evaluate(()=>JSON.stringify([STATE.dims,STATE.composite]));
    const buttons=await p.locator("#p_geo [data-choice]").evaluateAll(bs=>bs.map(b=>[b.dataset.choice,b.dataset.value]));
    assert.equal(buttons.length,15);
    for(const [id,mode] of buttons){
      await p.click('#p_geo [data-choice="'+id+'"][data-value="'+mode+'"]');
      const error=await p.evaluate(([id,mode])=>{
        const c=charts[id],root=document.getElementById("study_"+id),k=id.slice(4);
        if(mode==="log")return root.querySelector("tbody tr")?null:"missing log";
        if(!c||!root.querySelector("canvas"))return "missing canvas";
        const a=Research.geo.model().series[k],last=a.at(-1);
        const sets=c.data.datasets,v=sets[0].data.at(-1);
        if(sets.some(d=>!d.data.some(Number.isFinite)))return "no observations";
        if(mode==="parts"&&Math.abs(sets.reduce((s,d)=>s+d.data.at(-1),0)-last.v)>1e-8)return "score breakdown";
        if(mode==="rank"&&!(v>=0&&v<=100))return "rank";
        if(mode==="prices"&&Math.abs(v-sets[1].data.at(-1)-last.v)>1e-6)return "prices";
        if(mode==="legs"&&v-sets[1].data.at(-1)!==last.v)return "positions";
        if(mode==="ratio"&&Math.abs(v-100*last.v/last.front)>1e-6)return "strength";
        if(mode==="annual"&&sets.length!==new Set(a.map(r=>r.d.slice(0,4))).size)return "years";
        if(mode==="change"){
          const map=new Map(a.map(r=>[r.d,r.v]));
          for(const [i,d] of c.data.labels.entries()){
            const prior=map.get(new Date(Date.parse(d)-604800000).toISOString().slice(0,10));
            if(sets[0].data[i]!== (prior==null?null:map.get(d)-prior))return "weekly change";
          }
        }
        return null;
      },[id,mode]);
      assert.equal(await summary.innerText(),initial);
      assert.equal(error,null,[id,mode,error].join(" "));
    }
    console.log("PASS 15 views");
    for(const k of ["ovx","bw","term","cot","spare"]){
      await p.click('[data-geo-jump="'+k+'"]');
      const supply=k==="spare";
      assert(await p.locator(supply?"#sparecap":"#study_geo_"+k).evaluate(el=>el.getBoundingClientRect().top>=0&&el.getBoundingClientRect().top<innerHeight),k);
      if(supply)await p.click('[data-d="geo"]');
    }
    for(const width of [1152,1280,1440,1920]){
      await p.setViewportSize({width,height:960});await p.waitForTimeout(350);
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("body,#p_geo .card,#dk_geo button,#p_geo .rplot,#p_geo .metricBox,#p_geo .choices,#geoSummary,.geoReading,#geoSummary header,#geoSummary .horizonRows>div")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)),[]);
    }
    assert.equal(await summary.innerText(),initial);
    assert.equal(await p.evaluate(s=>JSON.stringify([STATE.dims,STATE.composite])===s,state),true);
    console.log("PASS 5 jumps, four desktop widths and score isolation");
    assert.deepEqual(errors,[]);
    console.log("PASS native axes, exposure, term, missing sources, discrete scale");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
