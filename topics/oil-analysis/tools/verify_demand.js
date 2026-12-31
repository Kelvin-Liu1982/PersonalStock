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
    await p.click('[data-d="demand"]');
    const summary=p.locator("#demandSummary");
    const text=await summary.innerText();
    assert.match(text,/不计入风险评分/);
    assert.equal(await summary.locator(".direction").count(),4);
    const choose=async(k,v)=>p.click('#p_demand [data-choice="'+k+'"][data-value="'+v+'"]');
    const order=k=>p.locator('#p_demand [data-choice="'+k+'"]').evaluateAll(bs=>bs.map(b=>[b.innerText,b.getAttribute("aria-pressed")]));
    assert.deepEqual((await order("cnimpMode")).slice(0,2),[["历史趋势","true"],["分年度对比","false"]]);
    assert.deepEqual((await order("utilMode")).slice(0,2),[["季节性分析","true"],["历史趋势与周变化","false"]]);
    assert(await p.evaluate(()=>{
      const chart=charts.demand_refinery_util,gas=charts.annual_demand;
      const style=c=>JSON.stringify(c.data.datasets.map(({borderColor,borderDash,fill,backgroundColor})=>[borderColor,borderDash,fill,backgroundColor]));
      const a=Research.seasonal("util");
      return style(chart)===style(gas)&&chart.data.datasets[3].fill==="-1"&&
        ["value","avg","low","high"].every((k,i)=>a.points.every((pt,j)=>pt[k]===chart.data.datasets[i].data[j]))&&
        charts.demand_apparent_cnimp.data.labels.at(-1)===STATE.cnImportMonths.at(-1);
    }));
    await choose("utilMode","weekly");
    assert(await p.evaluate(()=>{
      const c=charts.demand_refinery_util,rows=Research.weeklyHistory("util",periodMonths);
      return c.data.datasets[1].type==="bar"&&c.options.scales.y1.title.text.includes("百分点")&&
        rows.every((r,i)=>r.change===c.data.datasets[1].data[i]&&r.value===c.data.datasets[0].data[i]);
    }));
    console.log("PASS default order, seasonal band and weekly percentage-point changes");
    await choose("demand","crack");
    assert.match(await p.innerText("#season_demand .demandReading"),/仅观察/);
    assert.equal(await p.locator(".demandReading").count(),6);
    await choose("utilMode","month");
    await p.evaluate(()=>{
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const c=charts.demand_refinery_util;
      check(!("usUtil" in STATE||"usUtilMonths" in STATE||"usUtilMeta" in STATE),"retired monthly payload");
      const monthly=utilizationView();
      c.data.labels.forEach((m,i)=>check(c.data.datasets[0].data[i]===monthly.get(m).value,"trend "+m));
      // Generate every Friday across a year boundary, including four- and five-week months.
      const y=Number(STATE.eiaDates.at(-1).slice(0,4));
      const dates=[],values=[];
      for(let t=Date.UTC(y-1,11,1);t<Date.UTC(y+1,0,1);t+=86400000){
        const d=new Date(t);
        if(d.getUTCDay()===5){dates.push(d.toISOString().slice(0,10));values.push(80+dates.length%11);}
      }
      const view=(ds,vs)=>utilizationView({dates:[dates[0]],eiaDates:ds,eiaWeekly:{util:vs}});
      const rows=view(dates,values);
      check(rows.size===13&&new Set([...rows.values()].map(r=>r.n)).size===2,"month/annual rollover");
      for(const [m,r] of rows){
        const v=values.filter((_,i)=>dates[i].startsWith(m));
        check(r.complete&&r.n===v.length&&r.value===v.reduce((x,y)=>x+y,0)/v.length,"full "+m);
      }
      const early=[...view(dates.slice(0,2),values.slice(0,2)).values()][0];
      check(!early.complete&&early.caption.includes(dates[1])&&early.value===(values[0]+values[1])/2,"month to date");
      const drop=a=>a.filter((_,i)=>i!==1);
      const missing=[...view(drop(dates),drop(values)).values()][0];
      check(missing.value===null&&missing.missing[0]===dates[1],"absent week");
      const revised=values.slice();
      revised[1]=null;
      check([...view(dates,revised).values()][0].value===null,"missing weekly value");
      revised[1]=values[1]+1;
      const first=[...rows.values()][0];
      check(Math.abs([...view(dates,revised).values()][0].value-first.value-1/first.n)<1e-8,"revised month");
    });
    console.log("PASS derived utilization, calendar boundary, month-to-date, gaps and revision");
    await choose("utilMode","compare");
    await choose("cnimpMode","season");
    for(const n of [1,3,6,12,36,60,0]){
      assert.equal(await summary.innerText(),text);
      await p.evaluate(n=>setRange(n),n);
      const result=await p.evaluate(n=>{
        const s=STATE,spread=charts.demand_refinery_crack,ref=charts.demand_refinery_util;
        const imports=charts.demand_apparent_cnimp;
        const pmi=ecCharts.demand_macro_leading_pmi.getOption();
        const weo=ecCharts.demand_macro_leading_gdp.getOption();
        const check=(ok,msg)=>{if(!ok)throw Error(msg+" range "+n);};
        const close=(a,b)=>Math.abs(a-b)<1e-7;
        const k=document.querySelector("#dk_demand").innerText;
        const end=s.eiaWeekly.util.findLastIndex(Number.isFinite);
        check(k.includes(s.eiaDates[end])&&k.includes(s.eiaWeekly.util[end].toFixed(1)+"%"),"native week");
        check(k.includes("WEO "+s.imfWoeMonths.at(-1)),"vintage");
        check(weo.xAxis[0].data.length===s.imfWoeMonths.length,"WEO independence");
        check(pmi.tooltip[0].valueFormatter(50)==="50.0 点","points");
        const axis=(actual,months,label)=>{
          const unique=[...new Set(months)].sort(),last=unique.at(-1);
          const serial=m=>Number(m.slice(0,4))*12+Number(m.slice(5));
          const expected=unique.filter(m=>!n||serial(last)-serial(m)<n);
          check(expected.length&&JSON.stringify(actual)===JSON.stringify(expected),label);
        };
        axis(pmi.xAxis[0].data,s.pmiMonths.filter((m,i)=>[s.pmiUS,s.pmiChina,s.pmiEuro].some(a=>Number.isFinite(a[i]))),"PMI range");
        check(imports.data.labels.length===12,"annual independence");
        axis(spread.data.labels,s.sessions.wti.filter(i=>Number.isFinite(s.gas[i])).map(i=>s.dates[i].slice(0,7)),"spread range");
        const us=s.eiaDates.filter((d,i)=>d>=s.dates[0].slice(0,7)&&Number.isFinite(s.eiaWeekly.util[i])).map(d=>d.slice(0,7));
        const china=s.cnProcMonths.filter((m,i)=>{
          if(!Number.isFinite(s.cnProc[i]))return false;
          const mo=m.slice(5);
          if(mo!=="01"&&mo!=="02")return true;
          return Number.isFinite(s.cnProc[s.cnProcMonths.indexOf(m.slice(0,5)+(mo==="01"?"02":"01"))]);
        });
        axis(ref.data.labels,us.concat(china),"refinery range");
        const m=spread.data.labels.at(-1);
        const ix=s.sessions.wti.filter(i=>s.dates[i].startsWith(m)&&s.gas[i]!=null);
        const avg=ix.reduce((a,i)=>a+s.gas[i]*42-s.wti[i],0)/ix.length;
        check(close(avg,spread.data.datasets[0].data.at(-1))&&statText("crack").includes(avg.toFixed(2)),"monthly spread");
        check(spread.config.options.plugins.tooltip.callbacks.label({parsed:{y:avg},dataIndex:spread.data.labels.length-1}).includes(ix.length+" 个交易日"),"spread tooltip");
        ref.data.labels.forEach((month,j)=>{
          const weeks=s.eiaWeekly.util.filter((v,i)=>Number.isFinite(v)&&s.eiaDates[i].startsWith(month));
          const row=utilizationView().get(month),point=ref.data.datasets[0].data[j];
          if(!row||row.missing.length)check(point===null,"month gap "+month);
          else check(close(point,weeks.reduce((a,b)=>a+b,0)/weeks.length),"month mean "+month);
        });
        const cn=ref.data.datasets[1];
        if(cn)ref.data.labels.forEach((m,i)=>{
          const [y,mo]=m.split("-").map(Number),j=s.cnProcMonths.indexOf(m);
          if(j===-1)return check(cn.data[i]==null,"no forward fill");
          const expected=mo<3?(s.cnProc[j]+s.cnProc[j+(mo===1?1:-1)])/(31+new Date(y,2,0).getDate()):s.cnProc[j]/new Date(y,mo,0).getDate();
          check(close(cn.data[i],expected),"processing "+m);
        });
        s.cnImportMonths.forEach((m,i)=>{
          const [y,mo]=m.split("-").map(Number);
          const ds=imports.data.datasets.find(d=>d.label.startsWith(y));
          check(close(ds.data[mo-1],s.cnImport[i]/new Date(y,mo,0).getDate()),"imports "+m);
        });
        return [n,m,avg,statText("refinery")];
      },n);
      console.log(result.join(" "));
    }
    const snap=async k=>{
      if(!process.env.OIL_SCREENSHOTS)return;
      await p.waitForTimeout(400);
      const card=k==="top"?p.locator("#dk_demand").locator(".."):p.locator("#study_"+k);
      await card.screenshot({path:path.join(process.env.OIL_SCREENSHOTS,"production-p1"+k+".png")});
    };
    await p.evaluate(()=>setRange(12));
    await choose("utilMode","season");await choose("cnimpMode","trend");
    await snap("top");await snap("util");await snap("pmi");await snap("cnimp");
    const n=await p.evaluate(()=>document.querySelectorAll("#p_demand .demandStudy").length);
    assert.equal(n,5);
    const score=()=>p.evaluate(()=>JSON.stringify([STATE.composite,STATE.dims]));
    const initial=await score();
    await p.evaluate(()=>setRange(0));
    for(const key of ["util","crack","cnproc","cnimp","pmi","gdp"]){
      const root=p.locator(key==="crack"?"#season_demand":"#study_"+key);
      const combinations=await root.locator(".choices").evaluateAll(nodes=>nodes.map(node=>[...node.children].map(b=>[b.dataset.choice,b.dataset.value])));
      const modes=combinations.pop(),filters=key==="crack"?[null]:combinations[0]||[null];
      for(const [k,v] of modes){
        await choose(k,v);
        for(const pair of filters){
          if(pair&&v!=="annual")await choose(...pair);
          const check=await root.evaluate((el,{key,v})=>{
            const id=el.querySelector(".rplot").id.slice(4),ch=charts[id],ec=ecCharts[id];
            if(el.querySelectorAll("canvas").length!==1||(!ch&&!ec))return "missing chart "+id;
            if(!el.querySelector("aside strong").textContent.trim())return "missing stat";
            if(!ch)return "ok";
            const datasets=ch.data.datasets,s=STATE,last=datasets[0].data.at(-1);
            if(!datasets.some(d=>d.data.some(Number.isFinite)))return "empty";
            if(datasets.some(d=>d.data.some(x=>x!=null&&!Number.isFinite(x))))return "invalid";
            const near=(a,b)=>Math.abs(a-b)<1e-7;
            if(key.startsWith("cn")){
              const proc=key==="cnproc",raw=proc?s.cnProc:s.cnImport,m=proc?s.cnProcMonths:s.cnImportMonths;
              const total=el.querySelector('[data-choice$="Unit"][aria-pressed=true]').dataset.value==="total";
              const level=i=>total?raw.at(i):raw.at(i)/monthDays(m.at(i));
              if(v==="trend"&&!near(last,level(-1)))return "units";
              if(v==="season"&&!near(datasets.at(-1).data[Number(m.at(-1).slice(5))-1],level(-1)))return "annual";
              if(["mom","yoy"].includes(v)){
                const cur=m.at(-1),base=new Date(cur+"-01");
                base.setUTCMonth(base.getUTCMonth()-(v==="mom"?1:12));
                const j=m.indexOf(base.toISOString().slice(0,7));
                const split=proc&&v==="mom"&&Number(cur.slice(5))<4;
                if(j<0||split||!raw[j]?last!=null:!near(last,100*(level(-1)/level(j)-1)))return "change";
              }
              if(proc&&v==="mom"&&datasets[0].data.some((a,i)=>Number(ch.data.labels[i].slice(5))<4&&a!=null))return "split months";
            }
            if(key==="util"&&v==="weekly"&&last!==s.eiaWeekly.util.at(-1))return "weekly util";
            if(key==="crack"&&v==="daily"&&last!==s.crack[s.sessions.wti.at(-1)])return "daily spread";
            if(key==="crack"&&v==="parts"&&!near(last-datasets[1].data.at(-1),s.crack[s.sessions.wti.at(-1)]))return "parts";
            if(key==="pmi"){
              const a={"美国 ISM":s.pmiUS,"中国":s.pmiChina,"欧元区":s.pmiEuro}[datasets[0].label];
              if(!near(last,a.at(-1)-(v==="gap"?50:v==="change"?a.at(-2):0)))return "PMI";
            }
            if(key==="gdp"&&v==="change"){
              if(ch.data.labels.join()!==s.imfWoeMonths.join())return "WEO axis";
              for(const series of datasets){
                const source=s["imfWoe"+series.label.slice(0,4)+"Growth"];
                if(!source||series.data.length!==source.length)return "WEO coverage";
                for(let j=0;j<source.length;j++){
                  const valid=Number.isFinite(source[j])&&Number.isFinite(source[j-1]);
                  if(valid?!near(series.data[j],source[j]-source[j-1]):series.data[j]!=null)return "WEO change";
                }
              }
            }
            return "ok";
          },{key,v});
          assert.equal(check,"ok",[key,v,pair,check].join(" "));
        }
      }
      console.log("PASS",key,modes.length,"views");
    }
    for(const b of await p.locator("#dk_demand button").all()){
      const k=await b.getAttribute("data-jump");
      await b.click();
      const selector=["gasinv","gasSupplied","crack"].includes(k)?"#season_demand":"#study_"+k;
      assert(await p.locator(selector).evaluate(e=>e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().top<innerHeight),k);
    }
    await choose("cnimpUnit","total");
    await choose("cnimpMode","trend");
    await p.evaluate(()=>setRange(6));
    // Anchor on the latest usable month. Empty slots consume calendar time.
    const imports=()=>p.evaluate(()=>{
      const {labels,datasets}=charts.demand_apparent_cnimp.data;
      return labels.map((m,i)=>[m,datasets[0].data[i]]);
    });
    const {offset}=require("./report_checks");
    const observed=await p.evaluate(()=>STATE.cnImportMonths.map((m,i)=>[m,STATE.cnImport[i]]));
    const values=new Map(observed.filter(([,v])=>Number.isFinite(v)));
    const last=[...values.keys()].sort().at(-1);
    assert(last,"missing import history");
    const window=Array.from({length:6},(_,i)=>offset(last,i-5));
    assert.deepEqual(await imports(),window.filter(m=>values.has(m)).map(m=>[m,values.get(m)]));
    const fixture={
      cnImportMonths:["2023-09","2023-10","2023-11","2024-01","2024-02","2024-03","2024-04"],
      cnImport:[910,1000,null,1100,1160,1200,1300]
    };
    try{
      await p.evaluate(data=>{STATE={...SNAPSHOT,...data};setRange(6)},fixture);
      // November is null and December absent. October must stay outside the range.
      assert.deepEqual(await imports(),[["2024-01",1100],["2024-02",1160],["2024-03",1200],["2024-04",1300]]);
      await choose("cnimpMode","mom");
      const changes=await imports();
      assert.deepEqual(changes[0],["2024-01",null]);
      assert(Math.abs(changes[1][1]-100*(1160/1100-1))<1e-7);
      await choose("cnimpMode","trend");
    }finally{
      await p.evaluate(()=>{STATE=SNAPSHOT;setRange(6)});
    }
    console.log("PASS six calendar months, null and absent months, no gap bridging");
    assert.equal(initial===await score(),true);
    assert.equal(await summary.innerText(),text);
    await summary.locator("summary").click();
    assert(await summary.locator("details p").first().isVisible());
    await summary.locator("summary").click();
    console.log("PASS KPI jumps, view persistence, unchanged scores");

    for(const width of [1152,1280,1440,1920]){
      await p.setViewportSize({width,height:960});
      await p.waitForTimeout(350);
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("body,#p_demand .card,#p_demand h3,#dk_demand,#dk_demand button,#p_demand .metricBox,#p_demand .choices,#p_demand .rplot,#demandSummary,.demandReading,#demandSummary .horizonRows>div")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)),[]);
    }
    await p.evaluate(()=>{
      const original=STATE;
      try{
        STATE={...STATE,cnProcMonths:["2024-01","2024-03"],cnProc:[500,310]};
        const rates=chinaRates(true);
        if(rates.has("2024-01")||rates.get("2024-03").value!==10)throw Error("missing February");
        const id="demand_macro_leading_pmi";
        ecCharts[id].dispose();
        delete ecCharts[id];
        SUPPLY_RENDERERS.pmi({box:document.getElementById("box_"+id),id,c:{ec:false}});
        const tip=charts[id].config.options.plugins.tooltip.callbacks.label({dataset:{label:"PMI"},parsed:{y:50}});
        if(!tip.endsWith(" 点"))throw Error("fallback unit");
      }finally{STATE=original;}
    });
    assert.deepEqual(errors,[]);
    console.log("PASS demand units, windows, missing data, desktop widths and fallback");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
