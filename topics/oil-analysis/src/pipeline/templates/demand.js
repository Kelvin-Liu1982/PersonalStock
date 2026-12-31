  // Desktop demand studies. All display choices stay local to the dashboard.
  const demand=(()=>{
    let activeSignals;
    const modes={
      util:[["season","季节性分析"],["weekly","历史趋势与周变化"],["month","月均趋势"],["compare","中美月度对照"]],
      crack:[["month","月均价差"],["daily","日度价差"],["parts","价格构成"],["season","分年度对比"]],
      cnproc:[["trend","历史趋势"],["season","分年度对比"],["mom","环比"],["yoy","同比"]],
      cnimp:[["trend","历史趋势"],["season","分年度对比"],["mom","环比"],["yoy","同比"]],
      pmi:[["trend","历史趋势"],["gap","距荣枯线"],["change","月度变化"]],
      gdp:[["trend","预测路径"],["change","逐期修订"],["annual","年度对照"]]
    };
    for(const [key,items] of Object.entries(modes))choices[key+"Mode"]=items[0][0];
    Object.assign(choices,{cnprocUnit:"value",cnimpUnit:"value",pmiRegion:"all",gdpTarget:"all"});
    const groups=()=>DIMS.demand.groups;
    const idOf=(g,c)=>"demand_"+g.id+"_"+c.id;
    const fmt=(v,n=2,u="")=>finite(v)?fmtNum(v,n)+u:"—";
    const lag=(m,n=1)=>monthStart(m+"-01",n).slice(0,7);
    const pct=(v,p)=>finite(v)&&p>0?(v/p-1)*100:null;
    const block=(label,value,unit,rows,note)=>`<aside class="metricBox"><header><small>${label}</small></header>
      <strong>${value} <small>${unit}</small></strong>
      <dl>${rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl><p>${note}</p></aside>`;
    function build(cfg){
      $("p_demand").innerHTML=`<section class="card study"><div class="card-hd"><h3><span class="dot" style="background:${cfg.color}"></span>需求侧 · 关键指标与综合研判</h3>
        <small>箭头表示较上次观测的变化 · 迷你图最多展示近 12 期 · 点击查看明细</small></div><div class="dimkpi" id="dk_demand"></div><div id="demandSummary"></div></section>`+
        groups().map(g=>`<div class="subgroup"><div class="subhead"><span class="subnum">${g.title}</span><span class="subdesc">${g.desc}</span></div>
          ${g.id==="gas"?'<section class="card study" id="season_demand"></section>':g.charts.filter(c=>c.id!=="crack").map(c=>`<section class="card study demandStudy" id="study_${c.id}"></section>`).join("")}</div>`).join("");
    }
    function tiles(){
      const s=STATE,w=s.eiaWeekly||{},root=$("dk_demand"),{ix}=retailView();
      const weekly=(k,title,unit,n)=>[k,title,unit,n,s.eiaDates,w[k]];
      const china=proc=>{
        const rates=chinaRates(proc);
        return [proc?"cnproc":"cnimp",proc?"中国原油日均加工":"中国原油日均进口","万吨/日",2,[...rates.keys()],[...rates.values()].map(r=>r.value)];
      };
      const items=[weekly("gasSupplied","汽油表观需求","百万桶/日",3),weekly("gasinv","汽油库存","百万桶",2),
        weekly("util","美国炼厂开工率（周）","%",1),china(true),china(false),
        ["crack","汽油零售－WTI（日）","美元/桶",2,ix.map(i=>s.dates[i]),ix.map(i=>s.crack[i])],
        ["pmi","美国 ISM 制造业 PMI","点",1,s.pmiMonths,s.pmiUS],
        ["gdp",s.kpis.latest_date.slice(0,4)+" 年全球 GDP 增速预测","%",1,s.imfWoeMonths,s["imfWoe"+s.kpis.latest_date.slice(0,4)+"Growth"]||[]]];
      root.innerHTML=items.map(([k,title,u,n,dates=[],v=[]])=>{
        const i=v.findLastIndex(finite),d=dates[i];
        return `<button data-jump="${k}"><span>${title} ›</span><b>${fmt(v[i],n,u==="%"?u:" "+u)}${dirMark(v)}</b>
          <small>${!d?"暂无数据":k==="gdp"?"WEO "+d+" 期":"截至 "+d}</small>${sparkline(v.slice(0,i+1).slice(-12),colors[0])}</button>`;
      }).join("");
      root.querySelectorAll("button").forEach(b=>b.onclick=()=>{
        const k=b.dataset.jump,gas=demandKeys.includes(k)||k==="crack";
        if(gas){if(k==="crack")choices.crackMode="daily";choices.demand=k;season("demand");}
        else{
          Object.assign(choices,{[k+"Mode"]:modes[k][0][0]});
          if(k.startsWith("cn"))choices[k+"Unit"]="value";
          if(k==="pmi")choices.pmiRegion="all";
          if(k==="gdp")choices.gdpTarget="all";
          const g=groups().find(g=>g.charts.some(c=>c.id===k));
          draw(g,g.charts.find(c=>c.id===k));
        }
        $(gas?"season_demand":"study_"+k).scrollIntoView({block:"center"});
      });
    }
    function plot(id,labels,series,unit,decimals=2){
      const box=$("box_"+id);
      if(!series.some(s=>s.data.some(finite))){box.innerHTML='<p class="rnote">当前区间没有可比数据。</p>';return;}
      box.innerHTML=canvasBox(id,{});
      const sets=series.map(({name,data,bar,style,color=colors[0]})=>({
        label:name,data,type:bar?"bar":"line",borderColor:color,backgroundColor:bar?color+"c9":color,
        maxBarThickness:40,borderRadius:3,borderWidth:bar?0:2.3,pointStyle:style||"circle",
        pointRadius:labels.length<=36?3:0,pointHoverRadius:5,spanGaps:false
      }));
      charts[id]=new Chart($("cv_"+id),{type:"line",data:{labels,datasets:sets},options:{
        responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
        plugins:{legend:{display:sets.length>1,labels:{boxWidth:13}},tooltip:{callbacks:{label:ctx=>{
          const s=series[ctx.datasetIndex];
          return s.tip?s.tip(ctx.dataIndex):s.name+"　"+fmt(ctx.raw,decimals," "+unit);
        }}}},
        scales:{x:{grid:{display:false},ticks:xTime(10,labels),offset:true},
          y:{title:{display:true,text:unit},beginAtZero:series.some(s=>s.bar),ticks:{maxTicksLimit:8}}}
      }});
    }
    function annual(id,rows,unit){
      const months=Array.from({length:12},(_,i)=>String(i+1).padStart(2,"0"));
      const years=[...new Set([...rows.keys()].map(m=>m.slice(0,4)))];
      const sets=years.map((year,i)=>{
        const points=months.map(m=>rows.get(year+"-"+m));
        return {name:year+" 年",color:prodColors[i%prodColors.length],data:points.map(r=>r?.v??null),
          style:points.map(r=>r?.style||"circle"),tip:j=>points[j].tip};
      });
      plot(id,months,sets,unit);
    }
    function china(c,mode){
      const proc=c.id==="cnproc",key=c.id+"Unit",field=choices[key],daily=field==="value";
      const rows=chinaRates(proc),months=demandMonths([...rows.keys()]),m=months.at(-1);
      if(!m)return null;
      const unit=daily?"万吨/日":"万吨/月",r=rows.get(m);
      const change=(date,n)=>{
        const now=rows.get(date),prev=rows.get(lag(date,n));
        if(!prev||!now||(n===1&&(now.joint||prev.joint)))return null;
        return pct(now[field],prev[field]);
      };
      for(const [date,a] of rows){
        a.v=a[field];a.style=a.estimate||a.joint?"rectRot":"circle";
        a.tip=[date+" · "+a.label,a.detail];
        if(a.joint)a.tip.push("单月均分估算 "+fmt(a.total,1)+" 万吨");
      }
      const note=proc?"1–2 月按合并日均或均分估算月量展示，涉及合并期的单月环比留空。":"折线图中的菱形表示预估值。进口量受补库和到港节奏影响。";
      const n=mode==="mom"?1:mode==="yoy"?12:0;
      const side=block(c.title+" · "+m+(r.estimate?"（预估）":""),n?delta(change(m,n),2):fmt(r.v,daily?2:1),n?(n===1?"% 环比":"% 同比"):unit,[
        ["日均量",fmt(r.value,2," 万吨/日")],[r.joint?"月总量（估算）":"月总量",fmt(r.total,1," 万吨")],
        ...(n===1?[]:[["环比",delta(change(m,1),2,"%")]]),...(n===12?[]:[["同比",delta(change(m,12),2,"%")]]),
        ["上年同期",fmt(rows.get(lag(m,12))?.v,2," "+unit)]],note);
      return {meta:unit+" · 截至 "+m,side,tools:controls(key,[["value","日均量"],["total","月总量"]]),
        paint:id=>{
          if(mode==="season")return annual(id,rows,unit);
          plot(id,months,[{name:n?(n===1?"环比":"同比"):c.title,bar:!!n,
            data:months.map(d=>n?change(d,n):rows.get(d).v),style:months.map(d=>rows.get(d).style),
            tip:i=>n?[delta(change(months[i],n),2,"%"),...rows.get(months[i]).tip]:rows.get(months[i]).tip}],n?"%":unit);
        }};
    }
    function utilization(mode){
      const weekly=seasonal("util"),rows=utilizationView(),r=[...rows.values()].at(-1);
      if(!weekly||!r)return null;
      const a=weekly.current,cn=[...chinaRates(true)].at(-1);
      const monthly=mode==="compare"||mode==="month";
      const side=monthly?block("美国月均开工率 · "+r.caption,fmt(r.value,1),"%",[
        ["已收 / 全月周报",r.n+" / "+r.expected+" 周"],["最新周值 · "+a.date,fmt(a.value,1,"%")],
        ["较上周",delta(a.change,1," 个百分点")],["近五年同周均值",fmt(a.avg,1,"%")],
        ["周值较同期均值",delta(a.gap,1," 个百分点")],
        ...(mode==="compare"&&cn?[["中国加工 · "+cn[0],fmt(cn[1].value,2," 万吨/日")]]:[])],
        r.missing.length?"缺少 "+r.missing.join("、")+" 的有效周值，暂不计算月均。":mode==="compare"?"左右轴单位不同。中国 1–2 月菱形点共用两月日均值，未发布月份留空。":"同期取前五年相近周报，至少有三年样本才显示均值。"):
        `<aside class="metricBox utilDetail"><header><small>炼厂开工率 · ${a.date}</small>${badge(activeSignals.items.util)}</header>
        <strong>${fmt(a.value,1)} <small>%</small></strong>
        <dl>${[["同期均值",fmt(a.avg,2,"%")],["较均值",delta(a.gap,2)],["同期分位",fmt(a.rank,0,"%")],["样本",a.n+" 年"],
          ["实际周变化",delta(a.change,2)],["同期周变化",delta(a.normal,2)]].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        <div class="excess">超季节性变化<b>${signed(a.excess,"util")} 个百分点</b></div>
        <p class="demandReading"><b>基本面解读</b>　${activeSignals.items.util.reason}</p></aside>`;
      const history=mode==="weekly"?weeklyHistory("util",periodMonths):[];
      const gaps=monthly?demandMonths([...rows.keys()]).filter(m=>rows.get(m).missing.length):[];
      const caption=monthly?(gaps.length?"缺周月份已留空："+gaps.join("、"):""):mode==="weekly"?"开工率用左轴，周变化按相隔 7 天的周报计算，缺周留空。":
        `${weekly.year-5}–${weekly.year-1} 年同周（±3 天）匹配 ${a.n} 年，其中 ${a.paired} 年有相邻两周数据。`;
      return {meta:"EIA 周报 · % · 截至 "+a.date,side,
        legend:monthly?"":weeklyLegend("util",weekly.year,mode==="weekly"),
        caption:monthly?caption:caption&&caption+" 开工率差值和周变化均为百分点。",
        paint:mode==="compare"?null:id=>{
        if(!monthly){
          const box=$("box_"+id);
          if(mode==="weekly"&&!history.length){box.textContent="当前区间无有效周报。";return;}
          box.innerHTML=`<canvas id="${id}"></canvas>`;
          if(mode==="weekly")renderHistory(id,"util",history);
          else renderSeasonal(id,"util",weekly);
        }else{
          const ms=demandMonths([...rows.keys()]);
          plot(id,ms,[{name:"月均开工率",data:ms.map(m=>rows.get(m).value),tip:i=>{
            const a=rows.get(ms[i]);return [fmt(a.value,1,"%"),a.caption+" · "+a.n+"/"+a.expected+" 周"];
          }}],"%",1);
        }
      }};
    }
    function retail(mode){
      const {ix,rows}=retailView(),i=ix.at(-1),s=STATE;
      if(i==null)return null;
      const r=[...rows.values()].at(-1),unit="美元/桶",start=windowDates()[0];
      const monthly=mode==="month"||mode==="season";
      const side=block(monthly?"月均价差 · "+r.caption:"零售－WTI · "+s.dates[i],fmt(monthly?r.value:s.crack[i]),unit,[
        monthly?["最新日值 · "+s.dates[i],fmt(s.crack[i],2," 美元/桶")]:[r.caption,fmt(r.value,2," 美元/桶")],
        ["较前一交易日",delta(difference(s.crack[i],s.crack[ix.at(-2)]),2," 美元/桶")],
        ["汽油零售周价",fmt(s.gas[i],3," 美元/加仑")],["折算每桶零售价",fmt(s.gas[i]*CONST.galPerBbl,2," 美元/桶")],
        ["WTI",fmt(s.wti[i],2," 美元/桶")]],
        "周度零售价沿用至下次更新。价差含税费和流通成本，不能直接衡量炼厂利润。");
      return {meta:unit+" · "+(mode==="month"||mode==="season"?r.caption:"截至 "+s.dates[i]),side,paint:mode==="month"?null:id=>{
        if(mode==="season"){
          for(const [m,a] of rows){a.v=a.value;a.tip=[m+" · "+fmt(a.value,2," 美元/桶"),a.n+" 个交易日 · 末日 "+a.day];}
          return annual(id,rows,unit);
        }
        const dates=ix.filter(j=>s.dates[j]>=start);
        plot(id,dates.map(j=>s.dates[j]),mode==="parts"?[
          {name:"汽油零售价 × 42",data:dates.map(j=>s.gas[j]*CONST.galPerBbl)},
          {name:"WTI",color:colors[1],data:dates.map(j=>s.wti[j])}]:
          [{name:"汽油零售－WTI",data:dates.map(j=>s.crack[j])}],unit);
      }};
    }
    function manufacturing(mode){
      const s=STATE,ms=pmiView().months,dates=s.pmiMonths||[];
      if(!ms.length)return null;
      const region=choices.pmiRegion,all=[["us","美国 ISM",s.pmiUS],["cn","中国",s.pmiChina],["eu","欧元区",s.pmiEuro]]
        .map(([key,name,v=[]],i)=>({key,name,color:colors[i],v,j:v.findLastIndex(finite)}));
      const selected=all.filter(d=>region==="all"||region===d.key);
      const current=selected[0],m=dates[current.j],prev=(v,d)=>v[dates.indexOf(lag(d))];
      const selectedValue=current.v[current.j];
      const primary=mode==="trend"?fmt(selectedValue,1):delta(difference(selectedValue,mode==="gap"?50:m?prev(current.v,m):null),1);
      const side=block(current.name+" · "+(m||"暂无观测"),primary,mode==="gap"?"点 · 距荣枯线":mode==="change"?"点 · 月度变化":"点",
        selected.map(({name,v,j})=>[name+" · "+(dates[j]||"—"),j<0?"—":fmt(v[j],1)+" 点　"+delta(difference(v[j],prev(v,dates[j])),1," 点")])
        .concat(selected.length===1?[["距荣枯线",delta(difference(current.v[current.j],50),1," 点")],["上月",m?fmt(prev(current.v,m),1," 点"):"—"]]:[]),
        "每行展示最新值及月度变化。PMI 高于 50 点表示制造业扩张，低于 50 点表示收缩。");
      return {meta:"月度 · 点 · 截至 "+ms.at(-1),side,
        tools:controls("pmiRegion",[["all","中美欧"],["us","美国"],["cn","中国"],["eu","欧元区"]]),
        paint:mode==="trend"&&region==="all"?null:id=>{
          const series=selected.map(({v,name,color})=>({name,color,bar:mode!=="trend",data:ms.map(d=>{
            const a=v[dates.indexOf(d)];
            return mode==="trend"?a??null:difference(a,mode==="gap"?50:prev(v,d));
          })}));
          if(mode==="trend")series.push({name:"荣枯线",color:"#94a3b8",data:ms.map(()=>50)});
          plot(id,ms,series,"点",1);
        }};
    }
    function outlook(mode){
      const s=STATE,ms=s.imfWoeMonths||[],target=choices.gdpTarget;
      if(!ms.length)return null;
      const targets=forecastData.yearsOf(s,/^imfWoe(\d{4})Growth$/);
      if(!targets.length)return null;
      const series=targets.map((year,i)=>({year,color:i?"#8054ca":colors[1],v:s["imfWoe"+year+"Growth"]||[]}))
        .filter(a=>!targets.includes(target)||a.year===target||mode==="annual");
      const i=ms.length-1,a=series[0];
      const revision=mode==="change";
      const side=block(a.year+(revision?" 年预测修订":" 年增长预测")+" · WEO "+ms[i]+" 期",revision?delta(difference(a.v[i],a.v[i-1]),1):fmt(a.v[i],1),revision?"个百分点":"%",series.flatMap(({year,v})=>[
        [year+" 年预测",fmt(v[i],1,"%")],["较上一期",delta(difference(v[i],v[i-1]),1," 个百分点")]]),
        "预测路径横轴为报告期。逐期修订比较同一目标年度的相邻预测，首期没有前值。");
      return {meta:"IMF WEO · "+ms[i]+" 期",side,tools:mode==="annual"?"":controls("gdpTarget",[["all","全部目标年"],...targets.map(y=>[y,y+" 年"])]),
        paint:mode==="trend"&&target==="all"?null:id=>{
          if(mode==="annual"){
            const years=(s.gdpYears||[]).map(String);
            plot(id,years,["实际","预测"].map((name,k)=>({name,bar:true,color:colors[k],
              data:years.map((y,j)=>k?series.find(a=>a.year===y)?.v[i]??null:s.gdpActual[j]?s.gdpValues[j]:null)})),"%",1);
          }else plot(id,ms,series.map(({year,v,color})=>({name:year+" 年",color,bar:mode==="change",
            data:ms.map((_,j)=>mode==="trend"?v[j]:difference(v[j],v[j-1]))})),mode==="trend"?"%":"百分点",1);
        }};
    }
    function draw(g,c){
      const id=idOf(g,c),root=$(c.id==="crack"?"season_demand":"study_"+c.id),key=c.id+"Mode",mode=choices[key];
      chart(id,null);
      ecCharts[id]?.dispose();delete ecCharts[id];
      const view=c.id.startsWith("cn")?china(c,mode):({pmi:manufacturing,gdp:outlook,util:utilization,crack:retail})[c.id](mode);
      const source=c.source.replace("{latest}",STATE.imfWoeMeta?.latestLabel||"");
      root.innerHTML=`<div class="card-hd"><h3>${c.id==="crack"?"美国汽油供需分析":c.title} <small>${view?.meta||"暂无观测"}</small></h3>${c.id==="crack"?gasTabs():view?.tools||""}</div>
        <div class="weeklyControls">${controls(key,modes[c.id])}</div>
        <div class="seasonLayout"><div>${view?.legend||""}<div class="rplot" id="box_${id}"></div></div>${view?.side||""}</div>
        ${view?.caption?`<p class="rnote">${view.caption}</p>`:""}
        <details class="signalRules"><summary>数据来源与口径</summary><p>${source}</p></details>`;
      root.querySelector("aside:not(.utilDetail)")?.insertAdjacentHTML("beforeend",demandSignals.readout(activeSignals.items[c.id],c.id));
      bind(root,()=>c.id==="crack"?season("demand"):draw(g,c));
      if(!view){$("box_"+id).textContent="暂无有效数据";return;}
      if(view.paint)view.paint(id);
      else renderSupplyChart("demand",g,{...c,source:""},colors[0],windowDates());
    }
    function render(){
      activeSignals=analysis.demandView(STATE);
      $("demandSummary").innerHTML=demandSignals.summary(activeSignals);
      const grid=$("dk_demand");
      grid.parentElement.querySelector(".scoreStrip")?.remove();
      grid.insertAdjacentHTML("beforebegin",scoreStrip("demand"));
      tiles();season("demand");
      for(const g of groups())for(const c of g.charts)if(c.id!=="crack")draw(g,c);
    }
    const gasTabs=()=>controls("demand",[...demandKeys.map(k=>[k,stocks[k]]),["crack","零售端价差"]]);
    const retailGroup=()=>groups().find(g=>g.charts.some(c=>c.id==="crack"));
    function showRetail(){
      const g=retailGroup();
      draw(g,g.charts.find(c=>c.id==="crack"));
    }
    function clearRetail(){
      const id=idOf(retailGroup(),{id:"crack"});
      chart(id,null);ecCharts[id]?.dispose();delete ecCharts[id];
    }
    return {build,render,gasTabs,showRetail,clearRetail};
  })();
