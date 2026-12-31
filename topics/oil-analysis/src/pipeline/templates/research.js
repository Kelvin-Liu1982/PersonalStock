// Read-only analyses over the current snapshot or refreshed state.
const Research=(()=>{
  const finite=Number.isFinite;
  const mean=a=>a.length?a.reduce((sum,x)=>sum+x,0)/a.length:null;
  const day=86400000, iso=t=>new Date(t).toISOString().slice(0,10);
  const colors=["#225dcc","#00877e","#c27b21"];
  const choices={supplyView:"annual",demandView:"annual",sprAxis:"share",oecdKey:"oecdCrude",supply:"total",demand:"gasinv",history:36,mode:"daily",rolling:60,y:"brent",x:"dxy",report:"common"};
  const controls=(key,items)=>'<div class="choices">'+items.map(([value,label])=>
    `<button data-choice="${key}" data-value="${value}" aria-pressed="${choices[key]===value}">${label}</button>`).join("")+'</div>';
  function bind(root,refresh){
    root.querySelectorAll("[data-choice]").forEach(b=>b.onclick=()=>{
      const {choice,value}=b.dataset;
      choices[choice]=typeof choices[choice]==="number"?Number(value):value;
      refresh();
    });
  }
  // All navigation resolves a concrete view before the destination is rendered.
  const sources={
    commercial:["season_supply",{supply:"total",supplyView:"annual"}],
    oecd:["oecdStudy",{oecdKey:"oecdCrude"}],world:["output_world",{worldView:"changes",projection:"off"}],
    spare:["sparecap",{spareMode:"level",spareFuture:"on"}],
    rigOil:["rigActivity",{rigScope:"global",rigKind:"oil",rigMode:"trend",rigBasis:"all"}],
    gasUse:["season_demand",{demand:"gasSupplied",demandView:"annual"}],
    gasStock:["season_demand",{demand:"gasinv",demandView:"annual"}],
    processing:["study_cnproc",{cnprocMode:"yoy",cnprocUnit:"value"}],
    imports:["study_cnimp",{cnimpMode:"yoy",cnimpUnit:"value"}],
    util:["study_util",{utilMode:"season"}],pmi:["study_pmi",{pmiRegion:"all",pmiMode:"trend"}],
    weoRevision:["study_gdp",{gdpMode:"change",gdpTarget:"all"}],
    ovx:["study_geo_ovx",{geo_ovx:"level"}],basis:["study_geo_bw",{geo_bw:"level"}],
    term:["study_geo_term",{geo_term:"level"}],premiumChange:["study_geo_ovx",{geo_ovx:"level"}],
    usd:["study_macro_dxy",{macro_dxy:"momentum",macroMomentum:20}],
    yield10:["study_macro_rates",{rateView:"rates",macro_rates:"dgs10"}],
    policy:["study_macro_rates",{rateView:"rates",macro_rates:"dff"}],
    curve:["study_macro_rates",{rateView:"spread",macro_spread:"attr",macroAttr:20}],
    rv:["study_other_rv",{other_rv:"trend"}],acceleration:["study_other_rv",{other_rv:"multi"}],
    jumps:["study_other_price",{shockView:"freq",other_freq:"rolling",oilWindow:20}],
    tail:["study_other_price",{shockView:"price",other_price:"ret",oilFilter:"all"}]
  };
  function visit(tab,id,view={}){
    const defaultSource={study_geo_term:"term",study_geo_bw:"basis",study_other_rv:"rv",study_cnimp:"imports",season_demand:"gasUse",season_supply:"commercial",sparecap:"spare",rigActivity:"rigOil",output_world:"world",study_cnproc:"processing",study_pmi:"pmi"}[id];
    const defaults=id==="study_macro_dxy"?{macro_dxy:"level"}:sources[defaultSource]?.[1];
    Object.assign(choices,defaults,view);
    switchTab(tab);
    const target=$(id);
    if(!target)return;
    for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;
    target.scrollIntoView({block:"center",behavior:"instant"});
  }
  function scoreStrip(key){
    const today=STATE.kpis.latest_date,days=overviewData.scoreDays(STATE,today);
    const series=STATE.dims?.[key]||[];
    const score=STATE.dates[days.at(-1)]===today?series[days.at(-1)]:null,before=series[days.at(-6)];
    const weight=DRIVER_WEIGHTS[key],ok=finite(score);
    const value=n=>finite(n)?fmtNum(n,2):"—";
    return `<button class="scoreStrip" data-risk-open="${key}">
      <span>${DIMS[key].name}风险压力 <b style="color:${riskLevel(score)[1]}">${value(score)} 分 · ${riskLevel(score)[0]}</b></span>
      <span>近 5 期 <b>${ok&&finite(before)?delta(score-before,2):"—"}</b></span>
      <span>权重 <b>${weight*100}%</b></span>
      <span>综合贡献 <b>${ok?value(score*weight):"—"} 分</b></span>
      <small>冻结评分 · ${today}</small><strong>趋势与归因 →</strong></button>`;
  }
  function chart(id,config){
    charts[id]?.destroy();
    delete charts[id];
    if(config)charts[id]=new Chart($(id),config);
  }
  function line(id,labels,datasets,options={}){
    chart(id,{type:"line",data:{labels,datasets:datasets.map(d=>({
      pointRadius:0,pointHoverRadius:4,borderWidth:2,tension:0,fill:false,...d
    }))},options:{responsive:true,maintainAspectRatio:false,animation:false,
      interaction:{intersect:false,mode:"index"},
      plugins:{legend:{display:false},tooltip:{callbacks:options.tip||{}}},
      scales:{x:{grid:{display:false},ticks:options.ticks||xTime(8,labels)},y:options.y||{}}}});
  }
  const legend=(labels,palette=colors)=>'<div class="rlegend">'+labels.map((l,i)=>
    `<span style="--tone:${palette[i]}">${l}</span>`).join("")+'</div>';
  const stocks={total:"美国商业原油",cushing:"库欣原油",spr:"战略石油储备",gross:"含战略储备总库存",gasinv:"汽油库存",gasSupplied:"汽油表观需求"};
  const seriesName=k=>k==="util"?"炼厂开工率":stocks[k];
  const changeUnit=k=>k==="util"?"个百分点":unit(k);
  const unit=k=>k==="util"?"%":k==="gasSupplied"?"百万桶/日":"百万桶";
  function rank(value,ref){
    if(!finite(value)||!ref.length)return null;
    return 100*ref.reduce((n,x)=>n+(x<value?1:x===value ? 0.5 : 0),0)/ref.length;
  }
  const supplyKeys=["total","cushing","spr","gross"],demandKeys=["gasinv","gasSupplied"];
  const core=["total","gasinv","gasSupplied"];
  const precision=key=>key==="gasSupplied"?3:2;
  const sign=(x,key)=>Math.sign(Number(x.toFixed(precision(key))));
  const signed=(x,key)=>finite(x)?delta(sign(x,key)===0?0:x,precision(key)):"—";
  const badge=signal=>`<span class="direction ${signal.side>0?"bull":signal.side<0?"bear":"mixed"}">${signal.label}</span>`;
  function direction(key,c){
    const missing=reason=>({side:null,label:"暂不判断",reason});
    if(!c)return missing("没有有效周报。");
    if(!finite(c.change))return missing("缺少前一周的观测，无法计算实际周变化。");
    if(!finite(c.excess)||!finite(c.gap))return missing("可配对的历史周报不足三年，暂不判断方向。");
    const level=sign(c.gap,key),flow=sign(c.excess,key);
    const position=level>0?"高于同期均值":level<0?"低于同期均值":"接近同期均值";
    const demand=key==="gasSupplied";
    const trend=flow===0?"周变化符合季节性":demand?
      (flow>0?"需求变化强于季节性":"需求变化弱于季节性"):
      (flow>0?"库存变化高于季节性":"库存变化低于季节性");
    const result=(side,reason,prefix="")=>({side,label:side===0?"中性":prefix+(side>0?"偏多":"偏空"),reason});
    if(key==="spr"){
      const actual=sign(c.change,key);
      const buffer=level<0?"储备偏低，应急缓冲较小。":level>0?"储备偏高，应急缓冲较大。":"储备接近同期均值。";
      if(!actual||actual!==flow)return result(0,buffer+"实际增减与超季节性变化未同向，短期供给影响不明确。");
      return result(actual,actual<0?"储备降幅超出季节性。若来自向市场投放，短期供应增加。"+buffer:
        "储备增加且强于季节性。若来自市场采购，短期需求增加。"+buffer,"短期");
    }
    const subject={total:"商业库存",cushing:"库欣库存",gasinv:"汽油库存",gasSupplied:"汽油表观需求",gross:"总库存"}[key];
    const lead=subject+position+"，"+trend+"。";
    if(level!==flow||!flow)return result(0,lead+"水平与周变化未给出一致方向。");
    const side=demand?flow:-flow;
    const explanation={
      total:["原油供应缓冲收窄，对近月油价有支撑。","原油供应缓冲扩大，近月油价可能承压。"],
      cushing:["交割地可用库存偏紧，主要支撑 WTI 近月价格。","交割地可用库存偏宽松，WTI 近月价格可能承压。"],
      gross:["整体缓冲偏低，供应中断时价格上行风险较高。","整体缓冲较充足，供应冲击的价格影响可能减弱。"],
      gasinv:["汽油供应趋紧，可能支撑炼油利润和原油采购。","汽油消化压力增加，可能压缩炼油利润和原油采购。"],
      gasSupplied:["终端消费信号较强，可能带动炼厂增加原油采购。","终端消费信号偏弱，可能限制炼厂后续原油采购。"]
    };
    return result(side,lead+explanation[key][side>0?0:1],key==="gross"?"中长期":key==="cushing"?"WTI ":"");
  }
  function combined(items){
    const dates=core.map(k=>items[k]?.date);
    const signals=core.map(k=>direction(k,items[k]));
    if(!dates[0]||new Set(dates).size!==1||signals.some(v=>v.side==null)){
      return {side:null,label:"暂不判断",reason:"核心指标缺少同一周的有效数据或历史配对不足，暂停组合判断。"};
    }
    const [oil,gas,use]=signals.map(v=>v.side);
    if(!oil||!gas||!use)return {side:0,label:"方向待确认",reason:"至少一项核心指标的水平与周变化未形成一致信号，需结合后续周报确认。"};
    if(oil===gas&&gas===use)return {side:oil,label:oil>0?"供需共振偏多":"供需共振偏空",reason:oil>0?
      "商业原油与汽油库存均偏紧，汽油表观需求偏强，上下游共同支撑原油价格。":
      "商业原油与汽油库存均偏高，汽油表观需求偏弱，上下游同时对油价形成压力。"};
    const reason=gas!==use?"汽油库存和表观需求信号相反，需结合炼厂开工率、汽油产量及进出口判断。":oil>0?
      "商业原油偏紧，汽油库存偏高且表观需求偏弱。短期原油价格支撑可能受到下游消化压力限制，关注汽油零售－WTI 价差和炼厂开工率。":
      "商业原油偏宽松，汽油库存偏低且表观需求偏强。下游需求可能部分抵消原油库存压力，关注后续炼厂采购。";
    return {side:0,label:"多空分化",reason};
  }
  function combination(items,s=STATE){
    const panel=$("balance"),signal=core.some(k=>Date.parse(s.kpis.latest_date)-Date.parse(items[k]?.date)>14*day)?{side:null,label:"待核验",reason:"核心周报滞后，暂停组合判断。"}:combined(items);
    const date=items.total?.date;
    const util=seasonal("util",s)?.current;
    const demand=items.gasSupplied;
    const context=[];
    if(signal.side!=null){
      if(util?.date===date&&finite(util.gap))context.push("炼厂开工率 "+fmtNum(util.value,1)+"%，较同期均值 "+delta(util.gap,2)+" 个百分点");
      if(finite(demand.fourGap))context.push("汽油表观需求近四周均值较同期 "+delta(demand.fourGap,2,"%"));
    }
    panel.innerHTML=`<div class="card-hd"><h3>美国供需组合分析 ${badge(signal)}</h3>
      <small>EIA 周报 · 独立方向信号，不计入五维度评分</small></div>
      <p class="balanceText">${signal.reason}</p>
      <div class="signalList">${core.map(key=>{
        const c=items[key];
        return `<button data-stock="${key}"><span>${stocks[key]} ›</span>${badge(direction(key,c))}
          <b>${signed(c?.excess,key)} <small>${unit(key)}</small></b><small>${c?.date||"暂无周报"}</small></button>`;
      }).join("")}</div>
      ${context.length?`<p class="balanceContext">${context.join("，")}。</p>`:""}
      <p class="rnote">卡片数值为本周实际变化减去同期平均变化。三项同向才判偏多或偏空。点击卡片查看明细。</p>`;
    panel.querySelectorAll("[data-stock]").forEach(b=>b.onclick=()=>{
      const key=b.dataset.stock,tab=supplyKeys.includes(key)?"supply":"demand";
      visit(tab,"season_"+tab,{[tab]:key,[tab+"View"]:"annual"});
    });
    return signal;
  }
  function detail(key,c){
    const n=precision(key),signal=direction(key,c);
    const pct=c.avg?delta(c.gap/c.avg*100,2,"%"):"—";
    const rows=[["同期均值",fmtNum(c.avg,n)],["较均值",signed(c.gap,key)],
      ["偏离比例",pct],["同期分位",c.rank==null?"—":fmtNum(c.rank,0)+"%"],
      ["本周实际变化",signed(c.change,key)],["同期平均变化",signed(c.normal,key)]];
    return `<aside class="metricBox"><header><small>${stocks[key]} · ${c.date}</small>${badge(signal)}</header>
      <strong>${fmtNum(c.value,n)} <small>${unit(key)}</small></strong>
      <dl>${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      <div class="excess">超季节性变化<b>${signed(c.excess,key)} ${unit(key)}</b></div>
      <p><b>基本面解读</b>　${signal.reason}${key==="gasSupplied"&&finite(c.fourGap)?"近四周均值较同期 "+delta(c.fourGap,2,"%")+"。":""}</p></aside>`;
  }
  // Match each current-year weekly report with the closest prior-year date (±3 days).
  function seasonal(key,s=STATE){
    const a=s.eiaWeekly?.[key]||[], dates=s.eiaDates||[];
    const data=new Map();
    dates.forEach((date,i)=>{
      if(finite(a[i])&&date<=s.kpis.latest_date)data.set(date,a[i]);
    });
    const prior=(d,w=1)=>data.get(iso(Date.parse(d)-7*w*day));
    const four=d=>{
      const a=[data.get(d),prior(d),prior(d,2),prior(d,3)];
      return a.every(finite)?mean(a):null;
    };
    const last=[...data.keys()].at(-1);
    if(!last)return null;
    const year=Number(last.slice(0,4)), start=Date.UTC(year,0,1), points=[];
    const first=start+(Date.parse(last)-start)%(7*day);
    for(let t=first;t<Date.UTC(year+1,0,1);t+=7*day){
      const date=iso(t), ref=[],changes=[],fourWeeks=[];
      for(let j=1;j<=5;j++){
        const target=Date.parse(monthStart(date,12*j));
        for(const shift of [0,-1,1,-2,2,-3,3]){
          const d=iso(target+day*shift);
          if(data.has(d)&&Number(d.slice(0,4))===year-j){
            ref.push(data.get(d));
            // Pair each reference with its own preceding week, even across New Year.
            if(finite(prior(d)))changes.push(data.get(d)-prior(d));
            if(key==="gasSupplied"&&date===last&&finite(four(d)))fourWeeks.push(four(d));
            break;
          }
        }
      }
      const value=data.get(date)??null;
      const avg=ref.length>=3?mean(ref):null;
      const change=finite(value)&&finite(prior(date))?value-prior(date):null;
      const normal=changes.length>=3?mean(changes):null;
      const excess=change!=null&&normal!=null?change-normal:null;
      const fourAvg=fourWeeks.length>=3?mean(fourWeeks):null;
      const fourGap=fourAvg&&finite(four(date))?(four(date)/fourAvg-1)*100:null;
      points.push({date,value,n:ref.length,avg,change,normal,excess,paired:changes.length,fourGap,low:avg==null?null:Math.min(...ref),
        high:avg==null?null:Math.max(...ref),rank:avg==null?null:rank(value,ref),
        gap:avg==null||value==null?null:value-avg});
    }
    const current=points.find(p=>p.date===last);
    return {year,current,points,previous:data.get(iso(Date.parse(last)-7*day))};
  }
  // Calculate the delta before slicing so the first visible bar has its true prior week.
  function weeklyHistory(key,months,s=STATE){
    const weekly=s.eiaWeekly||{}, end=s.kpis.latest_date;
    const start=months?monthStart(end,months):"";
    const values=new Map(), rows=[];
    (s.eiaDates||[]).forEach((date,i)=>{
      if(date>end)return;
      const value=weekly[key]?.[i];
      if(finite(value))values.set(date,value);
      if(date<start)return;
      const previous=values.get(iso(Date.parse(date)-7*day));
      const total=weekly.total?.[i], spr=weekly.spr?.[i];
      const gross=weekly.gross?.[i]??(finite(total)&&finite(spr)?total+spr:null);
      rows.push({date,value:finite(value)?value:null,
        change:finite(value)&&finite(previous)?value-previous:null,
        share:key==="spr"&&finite(value)&&finite(gross)&&gross>0?100*value/gross:null});
    });
    const first=rows.findIndex(r=>r.value!=null);
    return first<0?[]:rows.slice(first,rows.findLastIndex(r=>r.value!=null)+1);
  }
  function renderHistory(id,key,rows){
    const share=key==="spr"&&choices.sprAxis==="share";
    const labels=rows.map(r=>r.date), digits=precision(key);
    const right=share?
      {type:"line",label:"SPR 占总库存比重",data:rows.map(r=>r.share),borderColor:colors[2],
       borderWidth:2,borderDash:[5,3],pointRadius:rows.length===1?3:0,fill:false}:
      {type:"bar",label:"周变化",data:rows.map(r=>r.change),borderRadius:2,categoryPercentage:.88,
       backgroundColor:rows.map(r=>r.change>0?"#df817aab":"#43ab8cb3")};
    chart(id,{type:"line",data:{labels,datasets:[
      {label:seriesName(key),data:rows.map(r=>r.value),borderColor:colors[0],borderWidth:2,
       pointRadius:rows.length<12?3:0,pointHoverRadius:4,yAxisID:"y",fill:false,order:1},
      {...right,yAxisID:"y1",order:2}
    ]},options:{animation:false,responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},
      plugins:{legend:{display:false},tooltip:{callbacks:{
        label:c=>c.dataset.label+"  "+(c.datasetIndex===0?fmtNum(c.raw,digits)+" "+unit(key):
          share?fmtNum(c.raw,2)+"%":signed(c.raw,key)+" "+changeUnit(key)),
        afterBody:items=>share?"周变化  "+signed(rows[items[0].dataIndex].change,key)+" 百万桶":""
      }}},
      scales:{x:{grid:{display:false},ticks:xTime(7,labels)},
        y:{position:"left",title:{display:true,text:unit(key)},grace:"5%"},
        y1:{position:"right",beginAtZero:!share,title:{display:true,text:share?"占总库存比重":"周变化 · "+changeUnit(key)},
          grid:{color:ctx=>!share&&ctx.tick?.value===0?"#92a6bb":"transparent"},
          ticks:{callback:v=>share?v+"%":labelSign(v)}}}
    }});
  }
  const oecdNames={oecdCrude:"原油",oecdProducts:"成品油",oecdTotal:"合计"};
  function monthlyStocks(s=STATE,key="oecdCrude"){
    const keys=Object.keys(oecdNames);
    const rows=(s.oecdMonths||[]).map((date,i)=>({
      date,...Object.fromEntries([...keys,"oecdDays"].map(k=>[k,finite(s[k]?.[i])?s[k][i]:null]))
    })).filter(r=>r.date<=s.kpis.latest_date.slice(0,7)&&keys.some(k=>finite(r[k])))
      .sort((a,b)=>a.date.localeCompare(b.date));
    if(!rows.length)return null;
    const latest=rows.at(-1),byMonth=new Map(rows.map(r=>[r.date,r]));
    const previous=byMonth.get(monthStart(latest.date+"-01",1).slice(0,7));
    const lastYear=Number(latest.date.slice(0,4));
    const years=Array.from({length:6},(_,i)=>lastYear-i).map(year=>({
      year,values:Array.from({length:12},(_,i)=>byMonth.get(year+"-"+String(i+1).padStart(2,"0"))?.[key]??null)
    })).filter(y=>y.values.some(finite));
    const same=years.filter(y=>y.year<lastYear).map(y=>y.values[Number(latest.date.slice(5))-1]).filter(finite);
    const avg=same.length>=3?mean(same):null;
    // Preserve missing months as gaps rather than drawing a continuous time line.
    const dates=[];
    for(let m=rows[0].date;m<=latest.date;m=monthStart(m+"-01",-1).slice(0,7))dates.push(m);
    return {dates,latest,previous,years,avg,n:same.length,byMonth};
  }
  function oecd(){
    const root=$("oecdStudy"), key=choices.oecdKey, a=monthlyStocks(STATE,key);
    chart("oecdTrend",null);chart("oecdSeason",null);
    root.innerHTML=`<div class="card-hd"><h3>OECD 商业库存分析 <small>月度 · 百万桶${a?"　截至 "+a.latest.date:""}</small></h3>
      ${a?controls("oecdKey",Object.entries(oecdNames)):""}</div>`;
    if(!a){root.insertAdjacentHTML("beforeend",'<p class="rnote">暂无可用的 OECD 月度库存。</p>');return;}
    const {latest,previous,years,avg,n,dates,byMonth}=a;
    const annual=years.length>=2&&years.some(y=>y.values.some((v,i)=>finite(v)&&years.some(o=>o!==y&&finite(o.values[i]))));
    const reported=STATE.oecdReportedChanges?.[latest.date]||{};
    const labels={oecdCrude:"原油库存",oecdProducts:"成品油库存",oecdTotal:"库存合计"};
    if(finite(latest.oecdDays))labels.oecdDays="覆盖天数";
    const cards=Object.entries(labels).map(([k,name])=>{
      const days=k==="oecdDays", official=finite(reported[k]);
      const diff=official?reported[k]:finite(latest[k])&&finite(previous?.[k])?latest[k]-previous[k]:null;
      return `<div class="${key===k?"selected":""}"><small>${name}</small><strong>${fmtNum(latest[k],days?1:0)}${days?" 天":""}</strong><small>环比 ${delta(diff,days||official?1:0)}</small></div>`;
    }).join("");
    const palette=["#225dcc","#00877e","#c27b21","#8358bc","#60778b","#bb504d"];
    const comparison=avg!=null&&finite(latest[key])?
      `本期${labels[key]}较过去 ${n} 年同月均值（${fmtNum(avg,1)} 百万桶）偏离 ${delta(latest[key]-avg,1)} 百万桶。`:
      "当前月份的历史样本不足三年或本期缺数，暂不计算同期偏离。";
    root.insertAdjacentHTML("beforeend",`<div class="monthlyKpis">${cards}</div>
      <div class="oecdCharts"><div>
        <h3>${labels[key]} · 月度趋势</h3>${legend([dates[0]+" 至 "+latest.date])}
        <div class="rplot"><canvas id="oecdTrend"></canvas></div>
      </div><div>
        <h3>${labels[key]} · 同月季节性对比</h3>
        ${annual?legend(years.map(y=>y.year+" 年"),palette)+'<div class="rplot"><canvas id="oecdSeason"></canvas></div>':'<p class="rnote">尚无跨年同月数据。</p>'}
      </div></div>
      <p class="rnote">${comparison} 分年曲线只显示已发布月份，最多展示当年及前五年。</p>
      <p class="rnote">来源为 OPEC 月报 MOMR 表 9-1（IEA 口径）。商业库存不含战略储备，成品油含石化产品。合计采用报告原值。${finite(reported[key])?"环比采用报告公布值，与取整后库存之差可能略有不同。":"环比按相邻月份数据计算。"}</p>`);
    bind(root,oecd);
    line("oecdTrend",dates,[{
      label:labels[key],data:dates.map(m=>byMonth.get(m)?.[key]??null),borderColor:palette[0],
      pointRadius:2,borderWidth:2.3
    }]);
    if(annual)line("oecdSeason",Array.from({length:12},(_,i)=>i+1+"月"),years.map((y,i)=>({
      label:y.year+" 年",data:y.values,borderColor:palette[i],pointRadius:2,borderWidth:i?1.6:2.6,
      borderDash:i?[4,3]:[]
    })),{ticks:{maxTicksLimit:12}});
  }
  // SPR is a stock. Never carry an earlier week across a missing closing Friday.
  function sprMonthEnds(s=STATE,months=0){
    const values=s.eiaWeekly?.spr||[], dates=s.eiaDates||[];
    const cutoff=s.kpis?.latest_date||dates.at(-1);
    const observed=new Map();
    let first,end;
    dates.forEach((d,i)=>{
      if(d>cutoff)return;
      end=d;
      if(!finite(values[i]))return;
      first=first||d;
      observed.set(d.slice(0,7),{date:d,value:values[i]});
    });
    if(!first)return [];
    const start=months?monthStart(end.slice(0,7)+"-01",months-1):first;
    const cursor=new Date((start>first?start:first).slice(0,7)+"-01T00:00:00Z");
    const rows=[];
    while(iso(cursor)<=end){
      const month=iso(cursor).slice(0,7);
      cursor.setUTCMonth(cursor.getUTCMonth()+1);
      const last=new Date(cursor.getTime()-day);
      const closing=iso(last.getTime()-((last.getUTCDay()+2)%7)*day);
      const point=observed.get(month);
      const expected=closing>end?end:closing;
      const status=point?.date!==expected?"missing":expected===closing?"closed":"partial";
      rows.push({month,closing,status,date:point?.date??null,value:status==="missing"?null:point.value});
    }
    return rows;
  }
  function renderSprMonths(el,id,current){
    const rows=sprMonthEnds(STATE,periodMonths),latest=rows.at(-1);
    if(!latest)return;
    const missing=rows.filter(r=>r.status==="missing").map(r=>r.month);
    const partial=latest.status==="partial";
    const note=missing.length?" 缺少目标周报，留空月份："+missing.join("、")+"。":"";
    el.insertAdjacentHTML("beforeend",`<div class="seasonLayout"><div>
      ${legend(partial?["月末库存","月内最新周值"]:["月末库存"],[colors[0],colors[2]])}
      <div class="rplot"><canvas id="${id}"></canvas></div></div>
      ${detail("spr",current)}</div>
      <p class="rnote">月末库存取当月最后一个周五的 EIA 周报值，单位为百万桶。${partial?"本月暂列 "+latest.date+" 周值。":""}${note} 右侧研判沿用最新周报。</p>`);
    line(id,rows.map(r=>r.month),[{
      label:"SPR 月末库存",data:rows.map(r=>r.value),borderColor:colors[0],spanGaps:false,
      pointRadius:rows.map(r=>r.status==="partial"?5:rows.length<=36?3:1),
      pointBackgroundColor:rows.map(r=>r.status==="partial"?colors[2]:colors[0])
    }],{tip:{label:ctx=>{
      const r=rows[ctx.dataIndex];
      return (r.status==="partial"?"月内截至 ":"月末周报 ")+r.date+" · "+fmtNum(r.value,3)+" 百万桶";
    }}});
  }
  function weeklyLegend(key,year,historyView,share=false){
    return historyView?(share?legend(["SPR 库存（左轴）","占总库存比重（右轴）"],[colors[0],colors[2]]):
      legend([seriesName(key)+"（左轴）","周增加（右轴）","周减少（右轴）"],[colors[0],"#df817a","#43ab8c"])):
      legend([year+" 年","前五年同期均值","前五年高低区间"],[colors[0],colors[1],"#c1d6f2"]);
  }
  function season(tab){
    const key=choices[tab], el=$("season_"+tab), id="annual_"+tab;
    if(tab==="demand"){
      chart(id,null);
      if(key==="crack"){demand.showRetail();return;}
      demand.clearRetail();
    }
    const keys=tab==="supply"?supplyKeys:demandKeys;
    if(tab==="supply"&&key!=="spr"&&choices.supplyView==="month")choices.supplyView="weekly";
    const views=[["annual","季节性分析"],["weekly","历史趋势与周变化"]];
    if(key==="spr")views.push(["month","月末库存"]);
    const a=seasonal(key), historyView=choices[tab+"View"]==="weekly";
    chart(id,null);
    const cutoff=a?"　截至 "+a.current.date:"";
    el.innerHTML=`<div class="card-hd"><h3>${tab==="supply"?"美国原油库存":"美国汽油供需"}分析 <small>EIA 周报 · ${unit(key)}${cutoff}</small></h3>
      ${tab==="demand"?demand.gasTabs():controls(tab,keys.map(k=>[k,stocks[k]]))}</div>
      <div class="weeklyControls">${controls(tab+"View",views)}
      ${historyView&&key==="spr"?controls("sprAxis",[["share","右轴 · 占总库存比重"],["change","右轴 · 周变化"]]):""}</div>`;
    bind(el,()=>season(tab));
    if(!a){el.insertAdjacentHTML("beforeend",'<p class="rnote">该序列暂无有效周报。</p>');return;}
    const {year,current:c}=a;
    if(key==="spr"&&choices.supplyView==="month")return renderSprMonths(el,id,c);
    const rows=historyView?weeklyHistory(key,periodMonths):[];
    const share=key==="spr"&&choices.sprAxis==="share";
    const labels=weeklyLegend(key,year,historyView,share);
    const source=key==="gross"?"商业原油库存 + SPR":WEEKLY_IDS[key];
    const empty=historyView&&!rows.length;
    const caption=historyView?(empty?"当前区间无有效周报。":rows[0].date+" 至 "+rows.at(-1).date+
      (share?(rows.some(r=>finite(r.share))?" · SPR 占比按同周战略储备除以含储备总库存计算。":" · 缺少同周有效总库存，暂不显示占比。"):" · 按相隔 7 天的周报计算变化，缺周留空。红绿柱表示数值增减。")):
      `${year-5}–${year-1} 年同周（±3 天）匹配 ${c.n} 年，其中 ${c.paired} 年有相邻两周数据。`;
    el.insertAdjacentHTML("beforeend",`<div class="seasonLayout"><div>
      ${labels}<div class="rplot">${empty?"该时段暂无数据，请扩大顶部区间。":'<canvas id="'+id+'"></canvas>'}</div></div>
      ${detail(key,c)}</div>
      <p class="rnote">${caption} 数据源为 EIA 周报 · ${source}。</p>
      <details class="signalRules"><summary>方向判断规则 · 不计入五维度风险评分</summary>
        <p>右侧使用最新周报。超季节性变化＝本周实际变化 − 前五年同期周变化均值。配对少于三年不计算基准。</p>
        <p>库存低于同期且周变化低于正常水平时偏多，反向偏空。汽油表观需求的判断相反。水平与变化冲突或按显示精度持平时为中性。库欣主要反映 WTI 交割地供需，总库存反映中长期缓冲。</p>
        <p>战略储备按实际周变化与超季节性变化同向判断短期影响，增加偏多，减少偏空。库存变化不能确认政策操作。以上是独立的方向提示，未经收益回测。</p>
      </details>`);
    if(historyView){if(!empty)renderHistory(id,key,rows);return;}
    renderSeasonal(id,key,a);
  }
  function renderSeasonal(id,key,{year,current:c,points}){
    const series=(prop,label,color,style={})=>({label,data:points.map(p=>p[prop]),borderColor:color,...style});
    line(id,points.map(p=>p.date),[
      series("value",String(year),colors[0],{pointRadius:points.map(p=>p===c?3:0)}),
      series("avg","同期均值",colors[1],{borderDash:[5,4]}),
      series("low","同期最低","#bed3ed",{borderWidth:1}),
      series("high","同期最高","#bed3ed",{borderWidth:1,fill:"-1",backgroundColor:"#dbe9faad"})
    ],{ticks:{autoSkip:false,callback:i=>i===0||points[i].date.slice(5,7)!==points[i-1].date.slice(5,7)?Number(points[i].date.slice(5,7))+"月":""},
      tip:{...(key==="util"?{label:c=>c.dataset.label+"  "+fmtNum(c.raw,2)+"%"}:{}),afterBody:items=>{
        const p=points[items[0].dataIndex];
        return "参考样本 "+p.n+" 年"+(p.excess==null?"":"\n超季节性变化 "+signed(p.excess,key)+" "+changeUnit(key));
      }}});
  }
  const market={brent:["Brent","美元/桶"],wti:["WTI","美元/桶"],spread_bw:["B−W 价差","美元/桶"],
    crack:["汽油零售－WTI 价差","美元/桶"],dxy:["广义美元指数","点"],vol20:["历史波动率","%"],ovx:["OVX","点"],composite:["综合风险","分"]};
  /* __OVERVIEW_DATA__ */
  /* __OVERVIEW__ */
  function regression(points){
    const n=points.length, x=points.map(p=>p.x),y=points.map(p=>p.y);
    const r=pearson(x,y);
    if(!finite(r))return {n,r:null,r2:null,fit:[]};
    const mx=mean(x),my=mean(y);
    const slope=points.reduce((s,p)=>s+(p.x-mx)*(p.y-my),0)/x.reduce((s,v)=>s+(v-mx)**2,0);
    return {n,r,r2:r*r,fit:[Math.min(...x),Math.max(...x)].map(v=>({x:v,y:my+slope*(v-mx)}))};
  }
  /* __CORR_STATS__ */
  /* __CORRELATION__ */
  /* __FORECAST_DATA__ */
  /* __FORECAST_SIGNALS__ */
  /* __FORECAST__ */
  /* __OVERVIEW_SIGNALS__ */
  function overview(rows,jumps,a){
    home.render(a,rows);
    combination(a.weekly,a.s);
    renderJudgment(a,jumps);
  }
  function homeReport(s=STATE){
    const a=overviewData.model(s);
    home.read(a);
    return overviewSignals.model(a);
  }
  /* __PRODUCTION__ */
  /* __CAPACITY__ */
  /* __DEMAND__ */
  /* __GEO__ */
  /* __MACRO__ */
  /* __OTHER__ */
  /* __ANALYSIS__ */
  return {visit,analysis,homeReport,overviewSignals,overviewData,forecastSignals,forecastData,corrStats,other,macro,geo,demandSignals,demand,capacity,supplyStudy,production,overview,season,weeklyHistory,sprMonthEnds,monthlyStocks,oecd,correlation,forecast,seasonal,direction,combined,compare,pairSeries,regression,rolling,rank,history};
})();
