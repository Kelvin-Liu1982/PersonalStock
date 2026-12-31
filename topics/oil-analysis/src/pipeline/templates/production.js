// Included in Research so production and inventory use the same chart lifecycle.
  const producers={
    world:{title:"全球原油产量",field:"steoWorldMonthly",source:"COPR_WORLD、COPR_OPEC、COPR_NONOPEC、COPR_OPECPLUS_OTHER。其他产油国为非 OPEC 扣除合作国。"},
    opec:{title:"OPEC 原油产量",field:"steoOpecMonthly",members:"steoOpecMembers",source:"COPR_OPEC 及 11 国分项，不含阿联酋。"},
    doc:{title:"非 OPEC 合作国原油产量",field:"steoDoCTotal",members:"steoDocMembers",source:"COPR_OPECPLUS_OTHER 及 DoC 10 国分项。"},
    us:{title:"美国原油产量",source:"PET.WCRFPUS2.W。"}
  };
  const prodColors=[...colors,"#8558be","#bd4754","#478cae","#83981a","#a75d31","#dc6598","#345065","#5274c2"];
  choices.projection="off";
  const memberSelection={};
  function outputRows(k,s=STATE){
    if(k==="us")return weeklyHistory("prod",0,s);
    const months=s.steoMonths||[], spec=producers[k];
    const ends=[months.indexOf(s.steoLastHistorical)+1,months.indexOf(s.steoForecastStart),s.steoForecastIndex]
      .filter(i=>Number.isInteger(i)&&i>0&&i<=months.length);
    if(!ends.length)return [];
    const end=Math.min(...ends);
    return months.map((date,i)=>({date,value:s[spec.field]?.[i]??null,forecast:i>=end,i}));
  }
  function outputWindow(rows,k){
    const latest=rows.findLast(r=>!r.forecast&&finite(r.value));
    if(!latest)return [];
    const start=!periodMonths?"":k==="us"?monthStart(STATE.kpis.latest_date,periodMonths):
      monthStart(latest.date+"-01",periodMonths-1).slice(0,7);
    return rows.filter(r=>r.forecast?k==="world"&&choices.projection==="on":r.date>=start&&r.date<=latest.date);
  }
  // Retain the dashboard's existing event annotations, separate from the EIA series.
  const outputEvents={
    us:[["2024-01-13","冬季风暴 Heather"],["2026-10-07","飓风 Isaias"]],
    doc:[["2022-02","俄乌冲突"],["2022-12","欧盟禁运"],["2023-11","OPEC+ 自愿减产"]],
    opec:[["2026-02","霍尔木兹关闭"]]
  };
  function outputPlot(id,labels,sets,forecast,scales,horizontal,events){
    const shade={id:"steoShade",beforeDraw({ctx,chartArea:a,scales:{x}}){
      if(forecast<1)return;
      const left=(x.getPixelForValue(forecast)+x.getPixelForValue(forecast-1))/2;
      ctx.save();ctx.fillStyle="#fff5e6";ctx.fillRect(left,a.top,a.right-left,a.height);
      ctx.strokeStyle="#c27b21";ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(left,a.top);ctx.lineTo(left,a.bottom);ctx.stroke();ctx.restore();
    }};
    const datasets=sets.map((d,i)=>{
      const color=d.color||prodColors[i];
      if(d.type==="bar")return {backgroundColor:color,...d};
      return {borderColor:color,backgroundColor:color,pointRadius:labels.length<2?4:labels.length<25?2:0,
        borderWidth:2,pointHoverRadius:4,fill:false,...d,...(forecast>0?{segment:{
          borderDash:c=>c.p1DataIndex>=forecast?[5,4]:undefined}}:{})};
    });
    const values={id:"countryChanges",afterDatasetsDraw(c){
      const {ctx,chartArea}=c;
      ctx.save();ctx.fillStyle="#334155";ctx.font="11px "+Chart.defaults.font.family;ctx.textBaseline="middle";
      c.getDatasetMeta(0).data.forEach((bar,i)=>{
        const val=sets[0].data[i];
        if(!finite(val))return;
        const str=sets[0].label==="月变化"?signedOutput(val):fmtNum(val,2),width=ctx.measureText(str).width+6;
        const right=val>=0?bar.x+width<chartArea.right:bar.x-width<chartArea.left;
        ctx.textAlign=right?"left":"right";
        ctx.fillText(str,bar.x+(right?5:-5),bar.y);
      });
      ctx.restore();
    }};
    const plugins=[shade];
    if(horizontal)plugins.push(values);
    if(events.length)plugins.push(makeEventVlines({id,events}));
    chart(id,{type:horizontal?"bar":"line",data:{labels,datasets},plugins,options:{
      indexAxis:horizontal?"y":"x",animation:false,responsive:true,maintainAspectRatio:false,
      interaction:{mode:"index",axis:horizontal?"y":"x",intersect:false},
      plugins:{legend:{display:false},tooltip:{callbacks:{
        title:items=>items[0].label+(forecast>0&&items[0].dataIndex>=forecast?" · STEO 预测":""),
        label:c=>c.dataset.label+"  "+fmtNum(c.raw,3)
      }}},scales:{x:{grid:{display:false},ticks:xTime(8,labels)},y:{ticks:{maxTicksLimit:7}},...scales}
    }});
  }
  let latestSupply;
  function production(){
    latestSupply=analysis.supply(STATE);
    $("production").innerHTML=Object.keys(producers).map(k=>`<section class="card study" id="output_${k}"></section>`).join("");
    Object.keys(producers).forEach(renderOutput);
  }
  const prodViews={
    world:[["trend","产量趋势"],["mix","供给结构"],["changes","产量变化归因"]],
    group:[["trend","合计与月变化"],["members","成员国趋势"],["changes","增减产贡献"]],
    us:[["trend","历史趋势与周变化"],["annual","季节性分析"]]
  };
  const contributionMonth={};
  for(const key of Object.keys(producers)){
    choices[key+"View"]="trend";
    choices[key+"Scale"]="level";
  }
  const difference=(a,b)=>finite(a)&&finite(b)?a-b:null;
  const signedOutput=v=>delta(finite(v)?Math.round(v*1000)/1000:null,3);
  const gain="#db7568",loss="#168b82";
  const barColors=data=>data.map(v=>v>=0?gain:loss);
  function worldParts(i){
    const doc=STATE.steoDoCTotal?.[i];
    return [STATE.steoOpecMonthly?.[i],doc,difference(STATE.steoNonOpecMonthly?.[i],doc)];
  }
  // Use calendar neighbours before windowing, including the first visible change.
  function outputHistory(rows,us){
    const byDate=new Map(rows.map(r=>[r.date,r]));
    const prior=(r,n=1)=>byDate.get(us?iso(Date.parse(r.date)-n*7*day):monthStart(r.date+"-01",n).slice(0,7));
    const avg=(r,n)=>{const values=Array.from({length:n},(_,i)=>prior(r,i)?.value);
      return values.every(finite)?mean(values):null;};
    const change=r=>difference(r.value,prior(r)?.value);
    return {prior,avg,change};
  }
  function renderOutput(k){
    const root=$("output_"+k),id="prod_"+k,spec=producers[k],us=k==="us",world=k==="world";
    chart(id,null);
    const rows=outputRows(k),visible=outputWindow(rows,k),last=rows.findLast(r=>!r.forecast&&finite(r.value));
    const source=us?"EIA 周报":"EIA STEO 月报";
    if(!visible.length){root.innerHTML=`<h3>${spec.title}</h3><p class="rnote">当前区间暂无可用历史数据。</p>`;return;}
    const h=outputHistory(rows,us),view=choices[k+"View"];
    const refresh=()=>renderOutput(k);
    let labels=visible.map(r=>r.date),fc=visible.findIndex(r=>r.forecast);
    const members=STATE[spec.members]||{};
    const names=Object.keys(members).sort((a,b)=>(members[b][last.i]??-1)-(members[a][last.i]??-1));
    const selected=(memberSelection[k]??names.slice(0,5)).filter(n=>names.includes(n));
    const toggle=world&&rows.some(r=>r.forecast)?controls("projection",[["off","仅历史"],["on","含预测"]]):"";
    let toolbar="",sets=[],scales={},horizontal=false,keyHtml="",empty="";
    let analysis=latestSupply.items[k];
    if(analysis?.date!==last.date)analysis=supplyStudy.assess(k,STATE,last.date);
    let note=`历史 ${labels[0]===last.date?last.date:labels[0]+" 至 "+last.date}${fc>0?"　·　浅橙区为 STEO 预测 "+labels[fc]+" 至 "+labels.at(-1):""}`;
    const levels=visible.map(r=>r.value);
    if(world){
      if(view==="trend"){
        sets=[{label:spec.title,data:levels,borderWidth:2.5}];
        if(fc>0)note+="，虚线表示预测产量。";
      }else{
        const mix=view==="mix",single=mix&&visible.length===1,parts=visible.map(r=>{
          const now=worldParts(r.i),before=worldParts(h.prior(r)?.i);
          const data=mix?now:now.map((v,i)=>difference(v,before[i]));
          return data.every(finite)?data:[null,null,null];
        });
        sets=["OPEC","非 OPEC 合作国","其他产油国"].map((label,i)=>({
          label,data:parts.map(p=>p[i]),stack:"parts",
          ...(mix&&!single?{fill:i?"-1":"origin",backgroundColor:prodColors[i]+"66",pointRadius:0}:
            {type:"bar",order:2,maxBarThickness:single?100:38})
        }));
        scales.y={stacked:true,beginAtZero:true};
        if(!mix){
          sets.push({label:"全球净变化",data:visible.map(h.change),stack:"net",color:"#233c5d",pointRadius:labels.length<40?3:0});
          scales.x={stacked:true,ticks:xTime(8,labels),grid:{display:false}};
          note+="　·　柱为各主体环比增减量，折线为全球净变化。";
        }else{
          if(single)scales.x={stacked:true,offset:true,grid:{display:false}};
          note+="　·　三类产量逐层相加，最上沿为全球总量。";
        }
      }
    }else if(view==="trend"){
      const count=us?4:3,changes=visible.map(h.change);
      sets=[{label:(us?"周":"月")+"变化",type:"bar",data:changes,yAxisID:"change",order:2,
        backgroundColor:barColors(changes),maxBarThickness:36},
        {label:us?"美国原油产量":"合计产量",data:levels,color:colors[0],borderWidth:2.4},
        {label:us?"4 周均值":"3 月均值",data:visible.map(r=>h.avg(r,count)),color:colors[2],borderDash:[5,3]}];
      const bound=Math.max(0.001,...changes.filter(finite).map(Math.abs))*1.15;
      scales.x={offset:true,grid:{display:false},ticks:xTime(8,labels)};
      scales.change={position:"right",min:-bound,max:bound,grid:{drawOnChartArea:false},
        ticks:{maxTicksLimit:7,callback:v=>delta(v,3)}};
      keyHtml=legend([sets[1].label+"（左轴）",sets[2].label,"增产（右轴）","减产（右轴）"],[colors[0],colors[2],gain,loss]);
    }else if(us){
      const {points,year}=seasonal("prod");
      labels=points.map(p=>p.date);
      sets=[{label:year+" 年",data:points.map(p=>p.value),borderWidth:2.5},
        {label:"前五年同期均值",data:points.map(p=>p.avg),borderDash:[5,4]},
        {label:"同期最低",data:points.map(p=>p.low),color:"#b4d0f1",borderWidth:1},
        {label:"同期最高",data:points.map(p=>p.high),color:"#b4d0f1",fill:"-1",backgroundColor:"#dbe9faad",borderWidth:1}];
      keyHtml=legend([sets[0].label,sets[1].label,"前五年高低区间"],[colors[0],colors[1],"#b4d0f1"]);
      scales.x={grid:{display:false},ticks:{autoSkip:false,callback:i=>i===0||labels[i].slice(5,7)!==labels[i-1].slice(5,7)?Number(labels[i].slice(5,7))+"月":""}};
      note=`${year-5}–${year-1} 年同周（±3 天），至少三个有效年份。季节性按自然年展示，独立于顶部区间。`;
    }else if(view==="members"){
      const indexed=choices[k+"Scale"]==="index";
      const single=visible.length===1,baseRow=single?h.prior(last):visible[0];
      const buttons=names.map(n=>`<button data-country="${n}" aria-pressed="${selected.includes(n)}">${n}</button>`).join("");
      toolbar=`<div class="prodTools"><div class="choices countryPick">${buttons}
        <button data-preset="top">前五</button><button data-preset="all">全选</button><button data-preset="none">清空</button></div>
        ${controls(k+"Scale",[["level","产量"],["index","基期 100"]])}</div>`;
      sets=selected.map(n=>{
        const base=members[n][baseRow?.i];
        return {label:n,color:prodColors[names.indexOf(n)],data:visible.map(r=>{
          const v=members[n][r.i];
          return indexed?(finite(v)&&base>0?v/base*100:null):v??null;
        })};
      });
      if(!selected.length)empty="请选择要比较的成员国。";
      else if(!sets.some(d=>d.data.some(finite)))empty="当前区间无有效基期，请调整区间或切换至产量。";
      if(single&&!empty){
        horizontal=true;
        labels=sets.map(d=>d.label);
        sets=[{type:"bar",label:indexed?"产量指数":"产量",data:sets.map(d=>d.data[0]),
          backgroundColor:sets.map(d=>d.color),maxBarThickness:22}];
        keyHtml=legend([indexed?"上月 = 100":"当月产量"]);
        scales={x:{beginAtZero:true,grace:"12%"},y:{ticks:{autoSkip:false},grid:{display:false}}};
      }
      if(indexed)note+="　·　以"+(single?"上月":"窗口首月")+"产量为 100，基期缺失或为零时不绘制该国指数。";
      else note+="　·　可切换至基期 100 比较不同规模产油国的相对变化。";
    }else{
      horizontal=true;
      const available=visible.filter(r=>finite(h.prior(r)?.value)&&finite(r.value));
      const focus=available.find(r=>r.date===contributionMonth[k])||available.at(-1);
      if(!focus)empty="当前区间缺少可供环比的相邻月份。";
      else{
        const prev=h.prior(focus);
        const contributions=names.map(n=>({name:n,v:difference(members[n][focus.i],members[n][prev.i])}))
          .filter(d=>finite(d.v)).sort((a,b)=>b.v-a.v);
        labels=contributions.map(d=>d.name);
        const data=contributions.map(d=>d.v);
        sets=[{label:"月变化",type:"bar",data,backgroundColor:barColors(data),maxBarThickness:19}];
        scales={x:{beginAtZero:true,grace:"12%",ticks:{maxTicksLimit:6}},
          y:{ticks:{autoSkip:false},grid:{display:false}}};
        toolbar=`<div class="prodTools"><label>比较月份　<select aria-label="${spec.title}贡献月份">${available.slice().reverse().map(r=>
          `<option${r===focus?" selected":""}>${r.date}</option>`).join("")}</select></label>
          <small>${focus.date} 对比 ${prev.date}　·　按月变化排序</small></div>`;
        if(focus.date!==last.date)analysis=supplyStudy.assess(k,STATE,focus.date);
        keyHtml=legend(["增产","减产"],[gain,loss]);
        note=`${focus.date} 各国环比变化 · 百万桶/日　·　有效样本 ${data.length} / ${names.length} 国，按未取整数据计算。`;
        if(!data.length)empty="没有可比较的成员国数据。";
      }
    }
    const events=(view==="trend"||view==="members" ? outputEvents[k]||[] : [])
      .filter(([date])=>date>=labels[0]&&date<=last.date)
      .map(([date,name],i)=>({date,name,label:"["+(i+1)+"]"}));
    if(events.length)note+="　·　原看板标注　"+events.map(e=>e.label+" "+e.date+" "+e.name).join("　");
    const views=prodViews[k]||prodViews.group;
    const keys=keyHtml||legend(sets.map(d=>d.label),sets.map((d,i)=>d.color||prodColors[i]));
    root.innerHTML=`<div class="card-hd"><h3>${spec.title} <small>${source} · 百万桶/日　截至 ${last.date}</small></h3>
      <div class="prodSwitch">${toggle}${controls(k+"View",views)}</div></div>
      ${toolbar}<div class="seasonLayout"><div>${keys}
      <div class="rplot">${empty||'<canvas id="'+id+'"></canvas>'}</div></div>${supplyStudy.panel(analysis)}</div>
      ${world&&view==="changes"?supplyStudy.attributionPanel(latestSupply):""}
      <p class="rnote">${note}</p>
      <details class="signalRules"><summary>数据来源与说明</summary>${world?supplyStudy.outputRules:""}<p>${source} · ${spec.source} 产量和变化量均为百万桶/日。均值仅使用连续完整的报告期。</p></details>`;
    bind(root,refresh);
    const select=root.querySelector("select");
    if(select)select.onchange=()=>{contributionMonth[k]=select.value;refresh();};
    root.querySelectorAll("[data-country],[data-preset]").forEach(b=>b.onclick=()=>{
      const {country:n,preset}=b.dataset;
      memberSelection[k]=preset?({all:names,top:names.slice(0,5),none:[]})[preset]:
        selected.includes(n)?selected.filter(x=>x!==n):[...selected,n];
      refresh();
    });
    if(labels.length===1&&!horizontal)scales.x={...scales.x,offset:true};
    if(!empty)outputPlot(id,labels,sets,fc,scales,horizontal,events);
  }
