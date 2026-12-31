  // Pure, snapshot-relative evaluation. Only the two named physical inputs per
  // horizon can determine its direction. Context is never an additional vote.
  const overviewSignals=(()=>{
    const O=overviewData;
    const primary=[
      ["短期 · 1–4 周","crude","gas"],
      ["中期 · 1–3 个月","production","china"],
      ["中长期 · 3–6 个月","rig","lead"]
    ];
    const definitions={
      crude:["美国商业库存","supply",14,"season_supply"],
      gas:["美国汽油消化","demand",14,"season_demand"],
      production:["全球原油产量","supply",2,"output_world"],
      china:["中国加工与进口","demand",2,"study_cnproc"],
      rig:["全球石油钻井","supply",2,"rigActivity"],
      lead:["PMI 与增长预期","demand",3,"study_pmi"],
      buffer:["OPEC 产能缓冲","supply",0,"sparecap"],
      geo:["地缘定价","geo",5,"study_geo_term"],
      macro:["美元与利率","macro",7,"study_macro_dxy"],
      other:["价格冲击","other",7,"study_other_price"],
      corr:["美元联动","corr",7,"study_corr_rolling"],
      forecast:["机构预期","outlook",1,"fcSummary"]
    };
    const dir=x=>x==null?"数据不足":x>0?"偏多":x<0?"偏空":"中性";
    function validDate(d,end,limit){
      const monthly=limit<=3;
      if(typeof d!=="string"||!(monthly?/^\d{4}-(0[1-9]|1[012])$/:/^\d{4}-\d\d-\d\d$/).test(d))return "缺期";
      if(monthly)return d>end.slice(0,7)?"未来期":d<monthStart(end,limit).slice(0,7)?"已过期":"";
      const time=Date.parse(d);
      if(!finite(time)||iso(time)!==d)return "缺期";
      return d>end?"未来期":Date.parse(end)-time>limit*day?"已过期":"";
    }
    function collect(a){
      const {end,cap,cn,study,geoView,signals,shock}=a,world=study?.items.world;
      const stock=study?.stocks[0],rig=cap?.rig,buffer=cap?.cap;
      const pairs=corrStats.pair(a.db,"brent","dxy","daily").points;
      const corr=corrStats.estimate(pairs.slice(-60),"daily","pearson",60);
      const forecasts=analysis.outlook(a.s),f=forecasts.annual[0];
      const rows=[];
      const add=(id,date,side,label,text,inputs=[date])=>rows.push({id,date,side,label,text,inputs});
      add("crude",stock?.date,stock?.signal?.side,stock?.signal?.label,
        "商业原油库存超季节性变化 "+delta(stock?.excess,2," 百万桶")+"。"+(stock?.signal?.reason||""));
      add("gas",cn?.short.date,cn?.short.side,cn?.short.label,cn?.short.reason,
        [a.weekly.gasinv?.date,a.weekly.gasSupplied?.date]);
      add("production",world?.date,world?.signal?.side,world?.signal?.label,
         "全球产量月变化 "+delta(world?.change,2)+"，近三个月累计 "+delta(world?.recent,2)+" 百万桶/日。");
      add("china",cn?.medium.date,cn?.medium.side,cn?.medium.label,cn?.medium.reason,
        [cn?.items.cnproc.date,cn?.items.cnimp.date]);
      // Rising drilling activity means more potential supply, not higher oil prices.
      add("rig",rig?.m,finite(rig?.side)?-rig.side:null,rig?.label,
         "钻井近半年变化 "+delta(rig?.parts[1]?.v,1," 台")+"。开发活动传导至产量存在时滞。");
      add("lead",cn?.forward.date,cn?.forward.side,cn?.forward.label,cn?.forward.reason,
        [cn?.items.pmi.date,cn?.items.gdp.date]);
      add("buffer",buffer?.ref,finite(buffer?.value)?0:null,buffer?.label,
        (buffer&&buffer.ref>=buffer.forecast?"预测参考":"历史参考")+" "+fmtNum(buffer?.value,2)+" 百万桶/日。"+(cap?.shortText||""));
      add("geo",geoView?.m?.end,signals.geo?.side,signals.geo?.label,signals.geo?.reason);
      add("macro",signals.macro?.end,signals.macro?.side,signals.macro?.label,signals.macro?.reason);
      add("other",shock.latest?.d,signals.other?.side,signals.other?.label,signals.other?.reason);
      add("corr",pairs.at(-1)?.date,finite(corr.r)?0:null,finite(corr.r)?(Math.abs(corr.r)<.3?"弱":Math.abs(corr.r)<.6?"中等":"强")+"相关":"样本不足",
        finite(corr.r)?"Brent × 广义美元 60 期日变化 Pearson r = "+fmtNum(corr.r,3)+"。同期联动不代表因果。":corr.reason);
      add("forecast",f.m,finite(f.d)&&finite(f.v)?0:null,f.label,
        "EIA "+a.end.slice(0,4)+" 年需求增量修订 "+delta(f.d,2," 百万桶/日")+"，Brent 年均价修订 "+delta(f.v,2," 美元/桶")+"。");
      return rows;
    }
    function normalize(rows,end){
      const entries={};
      for(const [id,[name,tab,limit,target]] of Object.entries(definitions)){
        const all=rows.filter(x=>x.id===id),r=all[0]||{};
        const dates=r.inputs?.length?r.inputs:[r.date];
        // PMI and WEO have independent publication calendars.
        const composite=id==="lead"&&r.date===dates.join(" / ");
        const issue=(composite?dates:[...dates,r.date]).map(d=>validDate(d,end,limit)).find(Boolean);
        const mismatch=["china","gas"].includes(id)&&new Set([r.date,...dates]).size!==1;
        const conflict=all.some(x=>x.side!==r.side||x.date!==r.date||JSON.stringify(x.inputs||[x.date])!==JSON.stringify(dates));
        const problem=conflict?"同源冲突":mismatch&&dates.every(d=>!validDate(d,end,limit))?"期次不齐":
          issue||(![-1,0,1].includes(r.side)?"数据不足":"");
        entries[id]={id,name,tab,target,date:r.date||"缺期",label:r.label||"待确认",text:r.text||"",
          side:problem?null:r.side,problem};
      }
      return entries;
    }
    function resolve(title,x,y){
      const inputs=[x,y],unavailable=inputs.filter(t=>t.problem);
      const base={title,inputs,side:null};
      if(unavailable.length)return {...base,label:"数据不足",reason:unavailable.map(t=>t.name+t.problem).join("，")+"，暂停方向判断。"};
      if(x.id==="crude"&&x.date!==y.date)return {...base,label:"待确认",reason:"美国原油与汽油周报不同期，等待同周数据。"};
      const summary=inputs.map(t=>t.name+t.label).join("，")+"。";
      const detail=inputs.map(t=>t.text?.split("。")[0]).filter(Boolean);
      const evidence=detail.length===2?detail.join("，")+"。":summary;
      if(x.side*y.side<0)return {...base,label:"多空分化",reason:evidence};
      if(inputs.some(t=>!t.side&&/确认|分化|不足|暂不/.test(t.label)))return {...base,label:"待确认",reason:summary};
      const side=x.side||y.side;
      return {...base,side,label:dir(side),reason:(x.side===y.side?summary:(x.side?x:y).name+"单侧"+dir(side)+"，"+(x.side?y:x).name+"中性。"+(x.side?x:y).text.split("。")[0]+"。")};
    }
    function pressure(a){
      const r=a.risk,t=r.at(-1),b=r.at(-6),parts=O.drivers(a,5);
      const value=t?.v,level=riskLevel(value)[0],last=t?.d;
      const usable=finite(value)&&!validDate(last,a.end,7);
      const ok=usable&&finite(b?.v)&&parts.every(x=>finite(x.impact))&&Math.abs(parts.reduce((s,x)=>s+x.impact,0)-(value-b.v))<.01;
      const diff=ok?value-b.v:null;
      const trend=!ok?usable?"变化待确认":"数据待核验":Math.abs(diff)<.5?"基本持平":diff>0?"压力上升":"边际缓解";
      const top=parts.every(x=>finite(x.points))?parts[0]:null;
      const shifts=ok?parts.slice().sort((x,y)=>x.impact-y.impact):[];
      const driver=diff>0?shifts.at(-1):shifts[0];
      const attribution=driver&&Math.abs(diff)>=.5?"近 5 期"+(diff>0?"增加":"缓解")+"最多的是"+DIMS[driver.key].name+"（"+delta(driver.impact,2)+" 分）。":"";
      const saturated=t?.scores.other===100?"其他突发评分已封顶，需另看跳变频率。":"";
      return {value,level,last,diff,trend,label:(usable?level+" · ":"")+trend,
        text:(!usable&&finite(value)?"历史记录 ":"")+(finite(value)?fmtNum(value,2)+" 分":"暂无评分")+(ok?"，近 5 期 "+delta(diff,2)+" 分。":"。")+attribution+
          (top?"存量贡献最高为"+DIMS[top.key].name+"（"+fmtNum(top.points,2)+" 分）。":"")+saturated};
    }
    function evaluate(rows,end){
      const entries=normalize(rows,end);
      const horizons=primary.map(([title,k,j])=>resolve(title,entries[k],entries[j]));
      const factors=horizons.flatMap(h=>h.inputs);
      const conflicts=horizons.filter(h=>h.label==="多空分化").map(h=>{
        const [up,down]=h.inputs.slice().sort((x,y)=>y.side-x.side);
        return up.name+"提供支撑，"+down.name+"带来压力";
      });
      const valid=horizons.filter(h=>h.side);
      if(valid.some(h=>h.side>0)&&valid.some(h=>h.side<0))conflicts.push("不同期限方向相反，需分别跟踪兑现时间");
      const groups=[1,-1,0].map(side=>factors.filter(t=>side?t.side===side:!t.side));
      return {entries,horizons,groups,conflicts};
    }
    function model(a){
      const result=evaluate(collect(a),a.end),e=result.entries;
      const move=O.move(a,"brent",5),last=a.rows.brent.at(-1);
      const fresh=finite(move)&&!validDate(last?.d,a.end,7)&&Date.parse(last.d)-Date.parse(a.rows.brent.at(-6)?.d)<=12*day;
      const short=result.horizons[0];
      const check=!fresh?"近期价格样本不足或滞后":!short.side?"短期基本面方向未统一，暂停方向验证":
        !move?"价格持平":Math.sign(move)===short.side?"近 5 期价格与短期基本面同向":"近 5 期价格与短期基本面背离";
      const watch=new Map();
      const questions={crude:"商业库存能否回归季节均值",gas:e.gas.side<0?"汽油消化能否恢复":"汽油需求能否延续",
        production:"全球供应趋势是否反转",china:"加工与进口同比能否同向",rig:"钻井趋势能否延续",lead:"PMI 与增长预期能否同向"};
      function follow(id,text){if(!watch.has(id))watch.set(id,text)}
      for(const h of result.horizons){
        for(const t of h.inputs)if(t.problem)follow(t.id,"核对"+t.name+"新数据");
        if(h.label==="多空分化"||h.label==="待确认")for(const t of h.inputs)follow(t.id,questions[t.id]);
      }
      if(e.gas.side<0)follow("gas","汽油消化能否恢复");
      if(e.china.side<0)follow("china","加工与进口同比能否回升");
      if(e.buffer.problem||a.cap?.cap?.value<CONST.spareLow)follow("buffer",e.buffer.problem?"核对剩余产能新值":"剩余产能能否恢复");
      if(e.geo.side)follow("geo","近远月价差是否反转");
      if(e.macro.side===0)follow("macro","美元与利率能否同向");
      if(e.forecast.problem)follow("forecast","核对下一期机构修订");
      if(!watch.size)follow("production","关注全球产量新值");
      return {...result,watch:[...watch],risk:pressure(a),check,move:fresh?move:null};
    }
    return {collect,normalize,resolve,evaluate,model,pressure};
  })();
  function renderJudgment(a,jumps){
    const result=overviewSignals.model(a),{entries:e,horizons,groups,risk,conflicts,watch}=result;
    const range=overviewData.windowOf(a,"brent",periodMonths),last=range.at(-1),first=range[0];
    const move=overviewData.diff("brent",last,first);
    const spread=a.rows.spread_bw.at(-1),vol=a.rows.vol20.at(-1);
    const show=q=>finite(q)?fmtNum(q,2):"—";
    const performance=last?"Brent "+show(last.v)+" 美元/桶 · "+first.d+" 至 "+last.d+" "+delta(move,2,"%")+" · 近 5 期 "+delta(result.move,2,"%"):"缺少有效 Brent 报价";
    const context=["geo","macro","other","corr","forecast","buffer"].map(id=>e[id]);
    const note=t=>t.problem?(t.problem==="已过期"?"历史对照 · "+t.label+"。"+t.text:t.problem+"，暂停判断。"):t.label+"。"+t.text;
    const contradiction=conflicts.length?conflicts.join("。")+"。":horizons.some(h=>h.side===null)?"部分期限证据不足或方向待确认。":"各期限主要依据未见相反方向。";
    const narrative=[performance,
      "Brent−WTI "+show(spread?.v)+" 美元/桶（"+(spread?.d||"缺期")+"），RV20 "+show(vol?.v)+"%（"+(vol?.d||"缺期")+"），近 20 期跳变 "+jumps+" 次。",
      "【分期限研判】",...horizons.map(h=>h.title+"　"+h.label+"。"+h.reason),
      "【核心矛盾】",contradiction,
      "【实物与前瞻依据】",...horizons.flatMap(h=>h.inputs.map(t=>t.name+"（"+t.date+"）"+note(t))),
      "【市场验证】",result.check+"。",...context.map(t=>t.name+"（"+t.date+"）"+note(t)),
      "【综合风险 · "+(risk.last||"缺期")+"】",risk.label+"。"+risk.text,
      "【后续关注】",watch.map(([,label])=>label).join("、")+"。",
      "研判按行情截止日生成，过期材料只作历史对照。方向信号不参与风险评分，风险贡献不代表涨跌归因。"];
    const text=["原油市场摘要｜"+a.end,...narrative].join("\n");
    const link=(t,label)=>`<button data-evidence="${t.id}" class="homeSourceLink">${esc(label)} ›</button>`;
    const groupNames=["支撑因素","压力因素","中性与待确认"];
    $("brief").innerHTML=`<div class="card-hd"><h3>市场综合研判 <small>截至 ${a.end} · 固定期限 · 独立展示，不计入评分</small></h3>
      <button class="briefbtn" id="copyBrief">复制市场摘要</button></div>
      <div class="homePerformance">${performance}</div>
      <div class="homeHorizons">${horizons.map(h=>`<div><small>${h.title}</small><b>${badge(h)}</b><p>${h.reason}</p></div>`).join("")}
      <div><small>综合风险 · ${risk.last||"缺期"}</small><b style="color:${riskLevel(risk.value)[1]}">${risk.label}</b><p>${risk.text}</p></div></div>
      <div class="homeConflict"><b>核心矛盾</b><span>${contradiction} ${result.check}。</span></div>
      <div class="homeGroups">${groups.map((g,i)=>`<div><b>${groupNames[i]}</b>${g.map(t=>link(t,t.name+(t.problem?" · "+t.problem:""))).join("")||"暂无"}</div>`).join("")}</div>
      <div class="homeWatch"><b>后续关注</b>${watch.slice(0,4).map(([id,label])=>link(e[id],label)).join("")}</div>
      <details id="moreBrief" class="signalRules"><summary>查看分项依据、市场验证和判断规则</summary>
      ${watch.length>4?`<div class="homeWatch"><b>其他关注</b>${watch.slice(4).map(([id,label])=>link(e[id],label)).join("")}</div>`:""}
      <div class="homeSources">${[...horizons.flatMap(h=>h.inputs),...context].map(t=>`<div>${link(t,t.name)} <small>${esc(t.date)} · ${t.problem||"有效"} · ${context.includes(t)?"仅对照":"主要依据"}</small><p>${esc(note(t))}</p></div>`).join("")}</div>
      <p>各期限只比较对应的两项主要依据，平行模块引用同一数据不再累计。商业原油对美国汽油消化、全球产量对中国需求、钻井活动对需求前瞻。钻井增加按潜在供应增加处理。两项同向采用该方向，相反标记分化，一项中性时注明单侧依据，子指标未确认时保留待确认状态。缺失、过期或同源冲突时暂停，周报必须同周。</p>
      <p>以行情截止日为基准，周报有效期 14 天，产量、中国数据与钻井 2 个月，增长预期沿用原模块时效并限制在 3 个月内。地缘 5 天、其余行情验证 7 天，月报相隔两个周期起只作历史对照。近 5 期风险变化不足 0.5 分视为基本持平。规则用于描述，未经回测。</p>
      <p>${esc(narrative[1])} 市场验证不用于改变供需方向。贡献变化仅解释评分变化。</p></details>`;
    $("brief").querySelectorAll("[data-evidence]").forEach(b=>b.onclick=()=>{
      const t=e[b.dataset.evidence];
      if(t.id==="corr"){corrPage.open("dxy");return}
      const source={crude:"commercial",rig:"rigOil",gas:"gasUse",other:"tail"}[t.id];
      visit(t.tab,t.target,sources[source]?.[1]);
    });
    $("copyBrief").onclick=async function(){
      try{await navigator.clipboard.writeText(text);this.textContent="已复制"}
      catch{
        const details=$("moreBrief");
        details.open=true;
        const box=details.querySelector("textarea")||details.appendChild(document.createElement("textarea"));
        box.readOnly=true;box.value=text;box.select();this.textContent="已选中摘要";
      }
    };
  }
