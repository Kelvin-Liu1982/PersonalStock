// Offline browser regression for the two inventory panels. Run after run.py html.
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
    p.setDefaultTimeout(3500);
    await p.goto(pathToFileURL(path.resolve(__dirname,"../output/crude_oil_dashboard.html")).href);
    const tab=k=>p.click('[data-d="'+k+'"]');
    const choose=(k,v)=>p.click('.panel.on [data-choice="'+k+'"][data-value="'+v+'"]');
    const shot=async name=>{
      if(!process.env.OIL_SCREENSHOTS)return;
      await p.waitForTimeout(350);
      await p.screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"orev"+name+".png")});
    };
    const checkWidth=async()=>{
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('body,.deskNav,.panel.on .study,.panel.on .metricBox,.panel.on .choices,.panel.on .card,.panel.on .rplot')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className)),[]);
    };
    for(const [key,fields] of Object.entries({supply:["total","cushing","spr","gross"],demand:["gasinv","gasSupplied"]})){
      await tab(key);
      assert.equal(await p.locator('[id^="box_supply_inv_"], #box_demand_apparent_gas').count(),0);
      await shot("dual"+key);
      for(const k of fields){
        await choose(key,k);
        const panel=p.locator("#season_"+key+" .metricBox");
        const detail=await panel.innerText();
        const heading=p.locator("#season_supply .card-hd h3 small");
        if(key==="supply"){
          assert.equal(await p.locator(".subhead:has(+ #season_supply) .subnum").innerText(),"库存指标");
          const reportDate=detail.match(/\d{4}-\d{2}-\d{2}/)[0];
          assert.equal(await heading.textContent(),"EIA 周报 · 百万桶　截至 "+reportDate);
        }
        await choose(key+"View","weekly");
        assert.equal(await panel.innerText(),detail);
        if(key==="supply")assert(detail.includes((await heading.textContent()).slice(-10)));
        const checkData=async share=>{
          assert.equal(await p.evaluate(({k,share})=>{
            const {labels,datasets}=charts["annual_"+currentTab].data;
            if(!labels.length||datasets.length!==2||datasets[1].type!==(share?"line":"bar"))return false;
            const byDate=new Map(STATE.eiaDates.map((d,i)=>[d,i]));
            const w=STATE.eiaWeekly;
            return labels.every((d,i)=>{
              const j=byDate.get(d),prev=byDate.get(new Date(Date.parse(d)-604800000).toISOString().slice(0,10));
              const v=w[k][j];
              const expected=share?(w.gross[j]>0?v/w.gross[j]*100:null):
                (v!=null&&w[k][prev]!=null?v-w[k][prev]:null);
              const value=datasets[1].data[i];
              return datasets[0].data[i]===v&&(expected==null?value==null:value!=null&&Math.abs(value-expected)<1e-8);
            });
          },{k,share}),true,k);
        };
        await checkData(k==="spr");
        await shot("week"+k);
        if(k==="spr"){
          await choose("sprAxis","change");await checkData(false);await choose("sprAxis","share");
          await choose("supplyView","month");
          assert.equal(await panel.innerText(),detail);
          await checkWidth();
          for(const range of ["1M","全部","1Y"]){
            await p.locator("#periods").getByText(range,{exact:true}).click();
            assert(await p.evaluate(()=>{
              const chart=charts.annual_supply.data,rows=Research.sprMonthEnds(STATE,periodMonths);
              return rows.length===chart.labels.length&&chart.datasets.length===1&&
                rows.every((v,i)=>v.month===chart.labels[i]&&v.value===chart.datasets[0].data[i]);
            }));
          }
          await choose("supply","gross");
          assert.equal(await p.locator('[data-choice="supplyView"][data-value="month"]').count(),0);
          await choose("supply","spr");
          await choose("supplyView","weekly");
          await checkData(true);
        }
        if(k===fields[0]){
          for(const name of ["1M","5Y","全部","1Y"]){
            await p.locator("#periods").getByText(name,{exact:true}).click();
            await checkData(false);
            const length=await p.evaluate(()=>charts["annual_"+currentTab].data.labels.length);
            console.log(k,name,length);
          }
        }
        await choose(key+"View","annual");
        assert.equal(await panel.innerText(),detail);
      }
      if(key==="supply"){
        await p.locator('#oecdStudy').evaluate(e=>e.scrollIntoView({block:"center"}));
        await shot("oecd");
        assert.equal(await p.locator("#oecdStudy .choices").count(),1);
        const expected=await p.evaluate(()=>{
          const keys=["oecdCrude","oecdProducts","oecdTotal"],s=STATE;
          const i=s.oecdMonths.findLastIndex((m,j)=>m<=s.kpis.latest_date.slice(0,7)&&keys.some(k=>Number.isFinite(s[k][j])));
          const m=s.oecdMonths[i],prev=new Date(m+"-01");
          prev.setUTCMonth(prev.getUTCMonth()-1);
          const j=s.oecdMonths.indexOf(prev.toISOString().slice(0,7));
          if(Number.isFinite(s.oecdDays?.[i]))keys.push("oecdDays");
          return keys.map(k=>{
            const reported=s.oecdReportedChanges?.[m]?.[k],days=k==="oecdDays";
            const value=s[k][i],diff=reported??(Number.isFinite(value)&&Number.isFinite(s[k][j])?value-s[k][j]:null);
            return [value==null?"—":value.toFixed(days?1:0)+(days?" 天":""),
              "环比 "+(diff==null?"—":(diff>0?"+":"")+diff.toFixed(days||reported!=null?1:0))];
          });
        });
        const cards=await p.locator(".monthlyKpis>div").evaluateAll(es=>es.map(e=>
          [e.querySelector("strong").textContent.replaceAll(",",""),e.lastElementChild.textContent]));
        assert.deepEqual(cards,expected);
        for(const field of ["oecdProducts","oecdTotal","oecdCrude"]){
          await choose("oecdKey",field);
          assert.equal(await p.locator('#oecdStudy [aria-pressed=true]').getAttribute("data-value"),field);
          assert(await p.evaluate(field=>{
            const {labels,datasets}=charts.oecdTrend.data;
            return datasets.length===1&&labels.length===datasets[0].data.length&&
              labels.every((m,i)=>datasets[0].data[i]===(STATE[field][STATE.oecdMonths.indexOf(m)]??null));
          },field));
          if(field==="oecdTotal")await shot(field);
          assert(await p.evaluate(field=>charts.oecdSeason.data.datasets.every(ds=>
            ds.data.every((v,i)=>v===(STATE[field][STATE.oecdMonths.indexOf(ds.label.slice(0,4)+"-"+String(i+1).padStart(2,"0"))]??null))),field));
        }
      }
      await choose(key+"View","weekly");
      for(const width of [1024,1280,1440,1920]){
        await p.setViewportSize({width,height:960});await p.waitForTimeout(180);
        await checkWidth();
        if(width===1024)await shot("narrow"+key);
      }
      await p.setViewportSize({width:1440,height:960});
    }
    await tab("overview");
    assert.equal(await p.locator("[data-stock]").count(),3);
    await p.click('[data-stock="total"]');
    assert(await p.isVisible('#season_supply'));
    assert.deepEqual(errors,[]);
    console.log("PASS inventory views, weekly values, SPR ratios, OECD years, navigation and layout");
  }finally{ await browser.close(); }
})();
