  const corrPage=(()=>{
    const {keys,fields,factors,name,unit,windows,modes,estimate,roll,pair}=corrStats;
    const C=choices,fmt=(v,n=3)=>finite(v)?fmtNum(v,n):"—",short=k=>fields[k][0];
    const scale=["#245ecc","#07857e","#c27b21","#8154b7"];
    const groups={
      matrix:["跨指标相关性矩阵",[["coef","相关系数矩阵"],["n","有效样本矩阵"],["change","相关性变化矩阵"]]],
      rolling:["滚动相关性与稳定性分析",[["multi","多周期对照"],["single","单周期趋势"],["rank","历史分位"],["annual","分年度对比"],["share","正负占比"],["dist","分布"],["beta","滚动斜率"]]],
      scatter:["散点与回归分析",[["fit","散点回归"],["stage","分阶段散点"],["event","异常样本对照"],["table","配对明细"]]],
    };
    Object.assign(C,{method:"pearson",sample:"pair",corrFilter:"valid",rankType:"raw",corrEvent:"all"});
    for(const k in groups)C["corr_"+k]=groups[k][1][0][0];
    const quick=[["brent","wti"],["brent","dxy"],["brent","dgs10"],["brent","dff"],["brent","spread"],["brent","ovx"],["brent","vol20"],["brent","spread_bw"],["ovx","vol20"],["dgs10","dxy"]];
    const tone=r=>!finite(r)?"":r<0?"#235cae":r>0?"#b83e46":"";
    const pairName=()=>name(C.y)+" × "+name(C.x);
    const symbol=()=>C.method==="pearson"?"r":"ρ";
    const period=n=>n+(C.mode==="weekly"?" 周":" 期");
    const axis=k=>name(k)+" · "+unit(k,C.mode);
    const betaUnit=()=>[C.y,C.x].map(k=>unit(k,C.mode)==="%"?"百分点":unit(k,C.mode)).join(" / ");
    const go=k=>$("study_corr_"+k).scrollIntoView({block:"center"});
    let ordering="date",descending=true;
    function analysis(){
      const db=corrStats.source(),start=windowDates()[0],{x,y,mode,method}=C,ns=windows(mode);
      if(!ns.includes(C.rolling))C.rolling=ns[1];
      const common=C.sample==="common",data=pair(db,y,x,mode,common),all=data.points;
      const points=all.filter(t=>t.date>=start);
      const windowed={},n=C.rolling;
      for(const size of ns)windowed[size]=roll(all,size,mode,method);
      const full=windowed[n],series=full.filter(t=>t.date>=start);
      const latest=all.at(-1)?.date;
      const warn=corrStats.warnings(db,y,x,mode,latest);
      const selected=estimate(points,mode,method);
      const matrix=new Map();
      function lookup(row,col){
        const n=C.rolling;
        const key=n+":"+[row,col].sort().join(",");
        if(!matrix.has(key)){
          const p=pair(db,row,col,mode,common).points;
          const current=p.filter(t=>t.date>=start),v=estimate(current,mode,method);
          const recent=estimate(p.slice(-n),mode,method,n),prior=estimate(p.slice(-2*n,-n),mode,method,n);
          const change=finite(recent.r)&&finite(prior.r)?recent.r-prior.r:null;
          matrix.set(key,{...v,change,first:current[0]?.date,date:p.at(-1)?.date,recent,prior});
        }
        return matrix.get(key);
      }
      return {events:eventSample(db,points,y,x,mode),axisKey:data.axis,db,ns,n,all,points,selected,latest,start,full,series,windowed,lookup,warn,
        rejected:data.rejected.filter(t=>t.date>=start),common};
    }
    // The event chart and interpretation must use identical Brent observations.
    function eventSample(db,points,y,x,mode){
      if(![y,x].includes("brent"))return null;
      const prices=db.maps.brent,prior=new Map();
      if(mode==="level"){
        let prev;
        for(const d of db.days)if(prices.has(d)){prior.set(d,prev);prev=d}
      }
      const big=[],rest=[],flags=new Map();
      for(const t of points){
        const base=prices.get(mode==="level"?prior.get(t.date):t.prev),price=prices.get(t.date);
        if(!(base>0&&finite(price)))continue;
        const hit=Math.abs(price/base-1)*100>=CONST.alertRetHigh-1e-10;
        flags.set(t.date,hit);
        (hit?big:rest).push(t);
      }
      return {big,rest,flags};
    }
    function mechanism(y,x,r,mode){
      const has=k=>x===k||y===k,oil=has("brent")||has("wti"),vol=has("ovx")||has("vol20");
      const positive=r>=.3,negative=r<=-.3;
      if(mode==="level")return "两项水平值可能随长期趋势同步漂移。切换到日度或周度变化后，再判断短期传导关系。";
      if(has("spread_bw")){
        if(oil)return "价差按 Brent 减 WTI 计算，"+(has("brent")?"Brent 上涨会直接推高价差。":"WTI 上涨会直接压低价差。")+"需结合库欣库存和美国出口判断区域供需差异。";
        return "Brent 相对 WTI 的溢价反映区域定价差异。先核对库欣库存、美国出口及运输约束，再判断两项联动是否有实物市场支持。";
      }
      if(has("crack"))return "汽油零售价按周更新，期间价差随 WTI 反向变化。该价差包含税费和流通成本，判断炼厂需求还需核对开工率、汽油库存与表观需求。";
      if(oil&&has("brent")&&has("wti"))return positive?"两地油价同向波动，与共同的全球供需冲击相容。可通过 Brent−WTI 价差与库欣库存辨别美国本地因素。":"两地基准油价同步性有限。可检查库欣库存、管输及出口变化，判断区域供需是否分化。";
      if(oil&&has("dxy"))return negative?"美元走强与油价走低同时出现，符合非美元买家成本上升的传导路径。需结合库存判断实物需求是否同步走弱。":positive?"美元与油价同向波动，单靠美元计价效应难以解释。可核对供应扰动和美国需求变化。":"美元与油价联动较弱，单靠汇率难以判断油价方向。可用商业库存与炼厂开工作交叉验证。";
      if(oil&&has("dgs10"))return positive?"油价与长端收益率同向，可能共同反映增长或通胀预期。可核对炼厂开工及成品油消费。":negative?"长端收益率上行与油价下行相伴，可能涉及融资成本或风险偏好。可对照美元及库存变化。":"长端收益率同时受增长、通胀和融资条件影响，本区间难以区分各条路径。";
      if(oil&&has("dff"))return "有效联邦基金利率变化集中于少数时点。需结合政策调整前后的美元、长端利率及库存变化，不能用同期系数估算加息对油价的冲击。";
      if(oil&&has("spread"))return "利差走阔既可能源于长端上行，也可能源于短端回落。先拆分 10Y 和 DFF，再用消费与库存验证增长预期。";
      if(oil&&vol)return (negative?"油价走低时波动率倾向上升，可检查需求担忧和风险规避。":positive?"油价走高时波动率倾向上升，可检查供应中断风险。":"波动率对涨跌两侧都可能有反应，方向联动有限。")+(has("vol20")?"RV20 由 Brent 历史收益计算，存在窗口重叠。":"OVX 反映期权市场预期的波动幅度，无法单独指示涨跌。");
      if(has("ovx")&&has("vol20"))return "OVX 反映期权市场对未来波动的定价，RV20 回顾 Brent 过去的波动。两者标的与期限不同，分化时可核对事件风险及近期大幅涨跌。";
      if(vol)return "可对照宏观数据公布日与供应事件，区分金融条件变化和原油自身冲击。波动幅度无法直接指示油价方向。";
      if(has("spread")&&!has("dxy"))return "10Y−DFF 直接包含所选利率，系数受加减关系影响。应分别检查长短端变化，避免将同一利率变动重复解释。";
      return has("dxy")?"美元与美国利率的联动可能反映相对利差和避险需求。需另查 Brent 与两者的配对，才能评估油价是否同步。":"长端利率包含增长和通胀预期，短端更贴近政策变化。两者分化时可进一步核对期限利差，不能直接推断原油需求。";
    }
    function interpretation(a){
      const {selected:v,series,full,n,points}=a,{x,y,mode,method}=C;
      const current=series.at(-1),r=current?.r,prior=full.at(-1-n)?.r;
      const label=t=>!finite(t)?"暂不判断":t===0?"零相关":(Math.abs(t)>=.6?"强":Math.abs(t)>=.3?"中等":"弱")+(t>0?"正":"负")+"相关";
      const card=(title,headline,detail)=>`<div><span>${title}</span><strong>${headline}</strong><p>${detail}</p></div>`;
      const gap=finite(r)&&finite(prior)?Math.abs(r)-Math.abs(prior):null;
      const shift=!finite(gap)?"缺少可比窗口":r*prior<0&&Math.min(Math.abs(r),Math.abs(prior))>=.1?"方向切换":Math.abs(gap)<.1?"强度接近":gap>0?"联动增强":"联动减弱";
      const history=full.slice(0,-1).map(t=>t.r).filter(finite).map(Math.abs);
      const pct=finite(r)&&history.length>=20?rank(Math.abs(r),history):null;
      const valid=series.filter(t=>finite(t.r)),same=valid.filter(t=>t.r*r>0).length;
      const consistency=valid.length>=20&&finite(r)&&r!==0?"区间内 "+valid.length+" 个有效窗口中，"+fmt(100*same/valid.length,1)+"% 与最新窗口同号。":"同号占比暂不可用。";
      const strength=finite(r)?label(r)+" · "+shift:"窗口不可用";
      const rollNote=finite(r)?"前窗 "+fmt(prior)+" → 本窗 "+fmt(r)+"。"+(finite(pct)?"强度处于历史第 "+fmt(pct,1)+" 百分位。":"历史窗口不足，暂不计算分位。")+consistency:current?.reason||"区间内没有有效配对。";
      const ok=finite(v.r),rho=ok?estimate(points,mode,"spearman").r:null;
      const disagree=ok&&Math.abs(v.pearson-rho)>=.15;
      const events=a.events,rest=events?.big.length?estimate(events.rest,mode,method):null;
      const sensitive=finite(rest?.r)&&ok&&Math.abs(rest.r-v.r)>=.15;
      const checks=!ok?"样本受限":sensitive?"对极端涨跌敏感":disagree?"两种方法有分歧":rest&&!finite(rest.r)?"剔除后样本受限":"两种方法接近";
      const threshold="Brent "+(mode==="weekly"?"周":"日")+"涨跌幅绝对值 ≥ "+CONST.alertRetHigh+"%";
      const eventNote=!events?"":rest?"剔除 "+events.big.length+" 组 "+threshold+" 的样本后，"+(finite(rest.r)?symbol()+" 为 "+fmt(rest.r)+"。":rest.reason+"。"):"未出现 "+threshold+" 的样本。";
      const detail=ok?"Pearson "+fmt(v.pearson)+"，Spearman "+fmt(rho)+"。"+eventNote:"暂不比较方法与极端样本。";
      const context=!ok?"区间估计不可用，暂不解读基本面。可扩大区间或改用两两有效样本。":mechanism(y,x,v.r,mode);
      const caution=!ok?"":sensitive||disagree?" 建议对照散点图检查少数大幅波动的影响。":
        mode==="level"?"":shift==="方向切换"?" 近期联动方向已切换，区间平均关系可能掩盖阶段差异。":
        finite(r)&&Math.abs(r)<.3&&Math.abs(v.r)>=.3?" 最新窗口联动偏弱，区间关系在近期的参考价值有限。":"";
      return `<div class="corrReadHead"><b>统计特征与基本面解读</b><small>${modes[mode]} · ${method==="pearson"?"Pearson":"Spearman"} · ${a.common?"共同样本":"两两配对"} · 独立展示，不计入评分</small></div>
        <div class="corrReadGrid">
        ${card("区间联动 · "+v.n+" 组",label(v.r),ok?symbol()+" = "+fmt(v.r)+"。以 "+short(x)+" 拟合 "+short(y)+"，线性回归 R² 为 "+fmt(v.r2*100,1)+"%。":v.reason)}
        ${card(period(n)+"滚动 · "+(current?.date||"—"),strength,rollNote)}
        ${card("稳健性对照",checks,detail)}</div>
        <div class="corrContext"><b>基本面解读</b><span>${context+caution}</span></div>
        <details class="signalRules"><summary>解读口径与局限</summary><p>区间解读基于全部有效配对。系数绝对值达到 0.30 和 0.60 分别归为中等和强相关。滚动比较相邻、不重叠的等长窗口，可使用区间前历史。两窗异号且绝对值均达到 0.10 时标记方向切换，否则按绝对值增减至少 0.10 标记强弱变化。强度分位对照此前全部有效窗口，同号占比使用显示区间内窗口，各至少 20 个。相邻滚动结果共享样本。</p>
        <p>两种系数相差至少 0.15 或剔除 Brent 绝对涨跌幅达到 ${CONST.alertRetHigh}% 的样本后系数变动至少 0.15 时提示敏感性。周度使用周涨跌幅，其余使用日涨跌幅。R² 始终来自带截距的线性回归。分档仅用于描述，不表示统计显著性、因果关系或未来油价方向。</p></details>`;
    }
    function toolbar(a){
      const select=(k,label)=>`<label>${label} <select aria-label="${label}" data-axis="${k}">${keys.map(t=>`<option value="${t}" ${C[k]===t?"selected":""}>${name(t)}</option>`).join("")}</select></label>`;
      const factor=C.y==="brent"?C.x:C.x==="brent"?C.y:null;
      const back=factors.includes(factor)?`<button class="corrRoute" data-macro-back="${factor}">查看宏观金融解读 →</button>`:"";
      return `<section class="card study corrTool"><div class="card-hd"><h3>关联性分析　<small>选择指标或点击矩阵切换组合</small></h3>${back}</div>
        <div class="corrQuick">${quick.map(([y,x])=>`<button data-quick="${y},${x}" aria-pressed="${C.x===x&&C.y===y}">${short(y)} × ${short(x)}</button>`).join("")}</div>
        <div class="corrInputs"><div>${select("y","指标 Y")}<button id="corrSwap" aria-label="交换 X 和 Y">⇄</button>${select("x","对照指标 X")}</div>
        ${controls("mode",Object.entries(modes))}${controls("method",[["pearson","Pearson"],["spearman","Spearman"]])}
        ${controls("sample",[["pair","两两有效样本"],["common","十项共同样本"]])}</div>
        <p class="rnote">Y　${axis(C.y)}　 ·　 X　${axis(C.x)}　 ·　 ${modes[C.mode]}　 ·　 ${a.common?"十项同日配对":"按所选两项配对"}　 ·　 有效日期 ${a.points[0]?.date||"—"} 至 ${a.points.at(-1)?.date||"—"}</p>
        ${a.warn.length?`<p class="supplyAlert">${a.warn.join(" ")}</p>`:""}</section>`;
    }
    function tiles(a){
      const {points,selected:v,windowed}=a,last=points.at(-1)?.date;
      const trail=points.slice(-24).map((_,i)=>estimate(points.slice(0,Math.max(0,points.length-24)+i+1),C.mode,C.method).r);
      const tile=(label,value,target,hint,values=null,size="")=>`<button data-corr-jump="${target}" data-size="${size}">
        <span class="tileHead">${label} › <small>${hint}</small></span>
        <span class="tileValue"><strong>${value}</strong></span>
        ${values?`<span class="geoMini">${sparkline(values,colors[0]).replace("<svg ",'<svg preserveAspectRatio="none" ')}</span><span class="tileChanges">${last||"区间无配对"}<b>${size?"N = "+(windowed[size].at(-1)?.n||0):"N = "+points.length}</b></span>`:""}</button>`;
      const n=a.n,r=a.series.at(-1),abs=a.full.slice(0,-1).map(t=>t.r).filter(finite).map(Math.abs);
      const strength=finite(r?.r)&&abs.length>=20?fmt(rank(Math.abs(r.r),abs),1)+"%":"—";
      const total=points.length+a.rejected.length;
      const coverage=total?fmt(100*points.length/total,1)+"%":"—";
      return `<section class="card study" id="dk_corr"><div class="card-hd"><h3><span class="dot" style="background:#00877e"></span>${pairName()} · 关键指标</h3>
        <small>区间逐期累计 · 滚动窗口可用区间前历史 · 点击查看明细</small></div>
        <div class="geoMain">${tile("区间 "+symbol(),fmt(v.r),"scatter",v.reason||modes[C.mode],trail)}${tile(period(n)+"滚动 "+symbol(),fmt(r?.r),"rolling",r?.reason||"最新完整窗口",windowed[n].slice(-24).map(t=>last?t.r:null),n)}
        ${tile("全历史强度分位",strength,"strength",period(n)+" · 绝对值")}
        ${tile("有效配对 N",points.length,"table","覆盖 "+coverage)}</div><div id="corrRead">${interpretation(a)}</div></section>`;
    }
    function panel(title,value,items){
      return `<aside class="metricBox"><header><small>${title}</small><small>${short(C.y)} × ${short(C.x)}</small></header><strong>${value}</strong>
        <dl>${items.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></aside>`;
    }
    function matrix(a,m){
      const change=m==="change",isN=m==="n";
      const selected=a.lookup(C.y,C.x);
      const title=change?"相邻 "+period(a.n)+" · Δ"+symbol():isN?"有效样本数":"区间 "+symbol();
      const max=Math.max(1,...keys.map(k=>a.lookup(k,k).n));
      const rows=keys.map(y=>`<tr><th class="${y===C.y?"sel":""}">${short(y)}</th>${keys.map(x=>{
        const v=a.lookup(y,x),r=change?v.change:v.r,selected=y===C.y&&x===C.x;
        const shared=x!==y&&fields[x][4].some(c=>fields[y][4].includes(c));
        const alpha=isN?v.n/max*.8:Math.min(1,Math.abs(r||0))*.9;
        const color=isN?"10,124,119":r>0?"184,62,70":"35,92,174";
        const info=`${name(y)} × ${name(x)} · ${title} ${isN?v.n:fmt(r,6)} · N=${change?v.recent.n:v.n} · ${modes[C.mode]} · ${change?"截至 "+(v.date||"—"):(v.first||"—")+" 至 "+(v.first?v.date:"—")}${shared?" · 含共同变量":""}${!isN&&!finite(r)?" · "+(change?"完整窗口不足":v.reason):""}`;
        return `<td class="${x===C.x||y===C.y?"sel":""}"><button data-y="${y}" data-x="${x}" aria-pressed="${selected}" title="${info}" ${x===y?"disabled":""}
          style="background:${!isN&&!finite(r)?"#eef1f5":`rgba(${color},${alpha})`};color:${alpha>.63?"white":"#16324e"}">${isN?v.n:change?delta(r,2):fmt(r,2)}${shared?"<sup>＊</sup>":""}</button></td>`;
      }).join("")}</tr>`).join("");
      const head=keys.map(k=>`<th title="${name(k)}" class="${C.x===k?"sel":""}">${short(k)}</th>`).join("");
      const coverage=a.points.length+a.rejected.length;
      return {body:`<table class="matrix"><thead><tr><th>Y ＼ X</th>${head}</tr></thead><tbody>${rows}</tbody></table>`,
        aside:panel(title,isN?selected.n:change?delta(selected.change,3):fmt(selected.r),[
          ["有效样本",selected.n],["首日",a.points[0]?.date||"—"],["末日",a.points.at(-1)?.date||"—"],
          ["基准日历",short(a.axisKey)],["配对覆盖率",coverage?fmt(100*a.points.length/coverage,1)+"%":"—"],["计算频率",modes[C.mode]],
          ["最近 "+period(a.n),fmt(selected.recent.r)],["此前 "+period(a.n),fmt(selected.prior.r)],
          ["估计状态",selected.reason||"可计算"]]),
        note:(change?"Δ 为最新完整窗口减前一等长窗口，可用显示起点前的历史。":isN?"绿色深浅表示有效对数。":"蓝色负相关，红色正相关，灰色缺省。")+" ＊ 表示含共同计算成分。覆盖率为基准日历内有效对数占比，按日或周计。"};
    }
    const coeffAxis={min:-1,max:1,grid:{color:c=>c.tick?.value===0?"#678098":"#eaf0f6"}};
    function config(labels,datasets,y={},kind="line",opts={}){
      const scatter=kind==="scatter";
      return {type:kind,data:{labels:scatter?[]:labels,datasets:datasets.map(d=>({pointRadius:scatter?3:0,pointHoverRadius:4,borderWidth:scatter?0:2,tension:0,fill:false,...d}))},
        options:{animation:false,maintainAspectRatio:false,responsive:true,
          interaction:{intersect:false,mode:scatter?"nearest":"index"},
          scales:{x:scatter?{type:"linear",title:{display:true,text:axis(C.x)}}:{grid:{display:false},ticks:opts.ticks||xTime(8,labels)},y},
          plugins:{legend:{display:!opts.hide,labels:{boxWidth:14,boxHeight:4,filter:item=>!datasets[item.datasetIndex].guide}},tooltip:{filter:item=>!item.dataset.guide,callbacks:scatter?{title:items=>items[0]?.raw.date||"OLS 拟合"}:
            {label:c=>c.dataset.label+"  "+fmt(c.parsed.y,opts.precision??3)}}}}};
    }
    const lineSet=(label,data,color,extras={})=>({label,data,borderColor:color,backgroundColor:color,...extras});
    function trends(a,m){
      const {series,full,n,ns}=a;
      const last=series.at(-1),rs=series.map(t=>t.r).filter(finite);
      const history=full.slice(0,-1).map(t=>t.r).filter(finite);
      const prev=full.at(-1-n);
      const q=(r,ref)=>finite(r)&&ref.length>=20?rank(r,ref):null;
      const abs=C.rankType==="abs";
      const pct=q(last?.r,history),absPct=q(Math.abs(last?.r??NaN),history.map(Math.abs));
      let streak=0;
      for(let i=series.length-1;i>=0&&finite(series[i].r)&&Math.sign(series[i].r)===Math.sign(last.r)&&last.r!==0;i--)streak++;
      let labels=series.map(t=>t.date),sets,y=coeffAxis,note="",ticks;
      if(m==="multi"){
        sets=ns.map((size,i)=>lineSet(period(size),a.windowed[size].slice(a.all.length-series.length).map(t=>t.r),scale[i]));
        for(const v of [-.6,-.3,.3,.6])sets.push(lineSet(delta(v,1),labels.map(()=>v),"#c2cdd9",{borderDash:[4,4],borderWidth:1,guide:true}));
        note="同一截止日比较四个完整窗口，虚线为 ±0.30 与 ±0.60，横轴按有效配对日排列。";
      }else if(m==="single"){
        let side=0;
        const marks=series.map(t=>{
          if(!finite(t.r)){side=0;return 0}
          if(Math.abs(t.r)<.1)return 0;
          const old=side;side=Math.sign(t.r);return old&&old!==side?4:0;
        });
        sets=[lineSet(period(n),series.map(t=>t.r),scale[0],{pointRadius:marks})];
        for(const v of [-.6,-.3,.3,.6])sets.push(lineSet(delta(v,1),labels.map(()=>v),"#95aabf",{borderDash:[4,4],borderWidth:1,guide:true}));
        note="圆点标记越过 ±0.10 缓冲区后的方向切换，虚线为 ±0.30 与 ±0.60。";
      }else if(m==="rank"){
        const ref=[];
        const values=full.map(t=>{
          if(!finite(t.r))return null;
          const v=abs?Math.abs(t.r):t.r,qv=q(v,ref);ref.push(v);return qv;
        });
        sets=[lineSet(abs?"绝对值分位":"系数分位",values.slice(full.length-series.length),scale[1])];
        y={min:0,max:100};note="对照当期以前全部有效滚动系数，至少 20 组。绝对值分位仅比较联动强度。";
      }else{
        labels=Array.from({length:366},(_,i)=>iso(Date.UTC(2024,0,1+i)).slice(5));
        const years=[...new Set(series.map(t=>t.date.slice(0,4)))];
        sets=years.map((year,i)=>{
          const byDay=new Map(series.filter(t=>t.date.startsWith(year)).map(t=>[t.date.slice(5),t.r]));
          return lineSet(year,labels.map(d=>byDay.get(d)??null),scale[i%4],{spanGaps:true,pointRadius:1});
        });
        ticks={autoSkip:false,callback:(v,i)=>labels[i]?.endsWith("01")?labels[i].slice(0,2)+"月":""};
        note="按月日对齐不同年份的滚动系数，闰日单列。";
      }
      const diff=finite(last?.r)&&finite(prev?.r)?last.r-prev.r:null;
      return {plot:config(labels,sets,y,"line",{ticks}),note,
        aside:panel(period(n)+" · "+(last?.date||"—"),symbol()+" "+fmt(last?.r),[
          ...ns.map(size=>[period(size),fmt(series.length?a.windowed[size].at(-1)?.r:null)]),
          ["较前一窗口",delta(diff,3)],["区间高 / 低",rs.length?fmt(Math.max(...rs))+" / "+fmt(Math.min(...rs)):"—"],
          ["全历史系数 / 强度分位",fmt(pct,1)+" / "+fmt(absPct,1)],["区间连续同号",streak+" 期"]])};
    }
    function table(headers,rows){
      return `<div class="geoTable"><table><thead><tr>${headers.map(h=>"<th>"+h+"</th>").join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>"<td>"+v+"</td>").join("")}</tr>`).join("")||`<tr><td colspan="${headers.length}">该筛选下暂无记录</td></tr>`}</tbody></table></div>`;
    }
    function scatter(a,m){
      const {points,db}=a;
      const hasOil=!!a.events,{big,rest,flags}=a.events||{};
      const extreme=t=>flags?.get(t.date);
      const sample=m==="event"&&hasOil?(C.corrEvent==="big"?big:C.corrEvent==="rest"?rest:points):points;
      const v=estimate(sample,C.mode,C.method),eq=unit(C.x,C.mode)==="bp";
      const info=[["Pearson r",fmt(estimate(sample,C.mode).r)],["Spearman ρ",fmt(estimate(sample,C.mode,"spearman").r)],
        ["OLS R²",fmt(v.r2)],["斜率 β",fmt(v.slope,4)],["截距 α",fmt(v.alpha,4)],["有效样本",v.n],
        ["样本起点",sample[0]?.date||"—"],["样本末日",sample.at(-1)?.date||"—"]];
      if(eq)info.push(["每 10 bp 拟合变化",finite(v.slope)?delta(10*v.slope,3,unit(C.y,C.mode)):"—"]);
      if([C.y,C.x].includes("dff")){
        const k=C.y==="dff"?"y":"x",nz=sample.filter((t,i)=>C.mode==="level"?i&&t[k]!==sample[i-1][k]:t[k]!==0).length;
        info.push(["DFF 变化次数 / 占比",nz+" / "+(v.n?fmt(100*nz/v.n,1)+"%":"—")]);
      }
      let body,plot,note="回归使用原始变换值做带截距的一元 OLS，斜率单位为 "+betaUnit()+"。Spearman 使用并列中秩，R² 始终来自 OLS。";
      if(m==="table"){
        const list=(C.corrFilter==="all"?[...points,...a.rejected]:C.corrFilter==="excluded"?[...a.rejected]:[...points]);
        list.sort((u,v)=>u[ordering]==null?Number(v[ordering]!=null):v[ordering]==null?-1:u[ordering]===v[ordering]?0:(descending?-1:1)*(u[ordering]>v[ordering]?1:-1));
        const columns=[["date","日期"],["prev","基期"],["y0",short(C.y)],["x0",short(C.x)],["y","Y 变换值"],["x","X 变换值"]];
        body=table([...columns.map(([k,l])=>`<button data-sort="${k}">${l} ${ordering===k?descending?"↓":"↑":"↕"}</button>`),"状态"],
          list.map(t=>[t.date,C.mode==="level"?"—":t.prev||"—",fmt(t.y0??db.maps[C.y].get(t.date),4),fmt(t.x0??db.maps[C.x].get(t.date),4),fmt(t.y,4),fmt(t.x,4),t.reason||(extreme(t)?"Brent 极端":"有效")]));
        note="点击表头排序。Y "+axis(C.y)+"，X "+axis(C.x)+"。排除记录保留缺失、跨期及未结束周，周内非采样日不列为排除。";
      }else if(m==="event"&&!hasOil){
        body="<p class='rnote'>请选择包含 Brent 的组合，再对照极端涨跌样本。</p>";
      }else{
        const dots=(label,data,i)=>({label,data,backgroundColor:scale[i]+"99"});
        const sets=m==="stage"?["最近 20 组","第 21–60 组","第 61–120 组","更早样本"].map((l,i)=>{
          const block=sample.slice(Math.max(0,sample.length-[20,60,120,Infinity][i]),Math.max(0,sample.length-[0,20,60,120][i]));
          return dots(l,block,i);
        }).filter(d=>d.data.length):[dots("有效配对",sample,1)];
        if(v.fit.length)sets.push({label:"OLS",type:"line",data:v.fit,pointRadius:0,borderWidth:2,borderColor:scale[2]});
        plot=config([],sets,{title:{display:true,text:axis(C.y)}},"scatter");
        if(m==="event"){
          info.splice(6,2,...[["全部",points],["排除极端",rest],["仅极端",big]].map(([label,p])=>{
            const e=estimate(p,C.mode,C.method);
            return [label+" · "+symbol()+" / R² / N",fmt(e.r)+" / "+fmt(e.r2)+" / "+e.n];
          }));
          note="按 Brent "+(C.mode==="weekly"?"周":"日")+"绝对涨跌幅 ≥ "+CONST.alertRetHigh+"% 分组。无有效基期仅计入全样本。"+note;
        }
      }
      return {body,plot,aside:panel("OLS · "+betaUnit(),symbol()+" "+fmt(v.r),info),note:(v.reason?v.reason+"，不拟合。":"")+note};
    }
    function stability(a,m){
      const rs=a.series.map(t=>t.r).filter(finite).sort((x,y)=>x-y),n=rs.length;
      const quant=q=>{
        if(!n)return null;
        const i=(n-1)*q,l=Math.floor(i);
        return rs[l]+(rs[Math.ceil(i)]-rs[l])*(i-l);
      };
      const last=a.series.at(-1);
      const info=[["有效滚动窗口",n],["均值 / 中位数",fmt(mean(rs))+" / "+fmt(quant(.5))],
        ["P10 / P25",fmt(quant(.1))+" / "+fmt(quant(.25))],["P75 / P90",fmt(quant(.75))+" / "+fmt(quant(.9))],
        ["最低 / 最高",fmt(rs[0])+" / "+fmt(rs.at(-1))],["区间系数分位",n?fmt(rank(last?.r,rs),1)+"%":"—"]];
      let plot,note;
      if(m==="beta"){
        plot=config(a.series.map(t=>t.date),[lineSet("滚动 β",a.series.map(t=>t.slope),scale[1])],{beginAtZero:true,title:{display:true,text:betaUnit()}},"line",{precision:5});
        note="每个完整窗口单独估计带截距 OLS 斜率，交换指标会改变拟合单位。";
      }else{
        const share=m==="share";
        const labels=share?["≤ −0.6","−0.6 至 −0.3","弱相关","0.3 至 0.6","≥ 0.6"]:Array.from({length:20},(_,i)=>(i/10-1).toFixed(1));
        const bins=labels.map(()=>0);
        const bin=v=>share?(v<=-.6?0:v<=-.3?1:v<.3?2:v<.6?3:4):Math.max(0,Math.min(19,Math.floor((v+1)*10)));
        rs.forEach(v=>bins[bin(v)]++);
        const palette=bins.map((_,i)=>share?["#2c5b9d","#7aa5d3","#c7d4e3","#de918a","#b94a4c"][i]:i<10?"#6795ca":"#da8280");
        if(!share&&finite(last?.r))palette[bin(last.r)]=scale[1];
        plot=config(labels,[{label:share?"占比 %":"窗口数",data:bins.map(x=>n?share?100*x/n:x:null),backgroundColor:palette,borderWidth:0,maxBarThickness:90}],{beginAtZero:true,title:{display:true,text:share?"占比（%）":"窗口数"}},"bar",{ticks:{maxRotation:0},hide:true,precision:share?1:0});
        note=share?"弱相关为绝对值小于 0.30，达到 0.60 归入两端。分档仅作描述。":"横轴为各组下界，组距 0.10，末组包含 1。绿色标注最新系数所在区间。";
      }
      return {plot,aside:panel(period(a.n)+" · "+(m==="beta"?"OLS β":symbol()),fmt(m==="beta"?last?.slope:last?.r,4),info),note:note+" 样本为显示区间内的有效滚动窗口，相邻窗口共享数据。"};
    }
    function draw(a,k){
      const id="corr_"+k,el=$("study_"+id),m=C[id];
      const {body,plot,aside,note}={matrix,rolling:["share","dist","beta"].includes(m)?stability:trends,scatter}[k](a,m);
      let extra="";
      if(k==="rolling"||m==="change")extra=controls("rolling",a.ns.map(n=>[n,period(n)]));
      if(m==="rank")extra=controls("rankType",[["raw","系数"],["abs","绝对值"]])+extra;
      if(m==="table")extra=controls("corrFilter",[["valid","有效"],["excluded","排除"],["all","全部"]]);
      if(m==="event"&&[C.y,C.x].includes("brent"))extra=controls("corrEvent",[["all","全部"],["rest","排除极端"],["big","仅极端"]]);
      const ready=plot?.data.datasets.some(d=>!d.guide&&d.data.some(v=>finite(v)||finite(v?.x)));
      chart(id,null);
      el.innerHTML=`<div class="card-hd"><h3>${groups[k][0]} <small>${pairName()} · ${modes[C.mode]}</small></h3><small>${C.method==="pearson"?"Pearson r":"Spearman ρ"} · ${a.common?"共同样本":"两两配对"}</small></div>
        <div class="weeklyControls">${controls(id,groups[k][1])}<div class="corrMore">${extra}</div></div>
        <div class="seasonLayout"><div>${m==="table"||!body?`<div class="rplot">${body||(ready?`<canvas id="${id}"></canvas>`:"<p class='rnote'>窗口不足、序列恒定或非零变化过少，请调整区间或指标。</p>")}</div>`:body}</div>${aside}</div>
        <p class="rnote">${note}</p>`;
      if(ready)chart(id,plot);
      bind(el,()=>{
        if(a.n!==C.rolling){
          render();
        }else draw(a,k);
      });
      el.querySelectorAll("[data-y]").forEach(b=>b.onclick=()=>select(b.dataset.y,b.dataset.x));
      el.querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{
        descending=ordering===b.dataset.sort?!descending:true;ordering=b.dataset.sort;draw(a,k);
      });
    }
    function select(y,x){
      if(x===y)return;
      Object.assign(C,{y,x});render();
    }
    function render(){
      const root=$("p_corr"),a=analysis();
      root.innerHTML=toolbar(a)+tiles(a)+Object.keys(groups).map(k=>`<section class="card study geoStudy corrStudy" id="study_corr_${k}"></section>`).join("")+
        `<details class="card study signalRules"><summary>数据来源、配对与样本规则</summary>
        <p>Brent、WTI、OVX 采用原生日期，RV20 复用其他突发的完整窗口。美元、利率取 FRED，汽油价差取汽油周价 × 42 减 WTI。日度、周度下油价与美元取收益率，利率取 bp，价差、OVX 和 RV20 取原单位差值。统一差分全部取原单位变化。</p>
        <p>按变化终点划入区间。日度基准按 Brent、WTI、OVX、美元、10Y 顺序取所选组合首个适用日历，跨缺测基准日或间隔超过 5 天时排除。周度取已结束周最后共同观测，相邻周间隔不超过 11 天。共同样本对齐全部十项。日度至少 20 组，周度至少 13 组，非零变化至少 3 次。滚动必须满窗，跨度分别不超过窗口数 × 2 天或 × 10 天。相关性不代表因果。</p></details>`;
      bind(root,render);
      root.querySelectorAll("[data-axis]").forEach(b=>b.onchange=()=>{
        const k=b.dataset.axis,o=k==="x"?"y":"x";
        if(b.value===C[o])C[o]=C[k];
        C[k]=b.value;render();
      });
      $("corrSwap").onclick=()=>select(C.x,C.y);
      root.querySelectorAll("[data-quick]").forEach(b=>b.onclick=()=>select(...b.dataset.quick.split(",")));
      root.querySelectorAll("[data-corr-jump]").forEach(b=>b.onclick=()=>{
        const k=b.dataset.corrJump;
        if(k==="rolling")Object.assign(C,{rolling:+b.dataset.size,corr_rolling:"single"});
        if(k==="strength")Object.assign(C,{corr_rolling:"rank",rankType:"abs"});
        if(k==="table")Object.assign(C,{corr_scatter:"table",corrFilter:"valid"});
        if(k==="scatter")C.corr_scatter="fit";
        render();go(k==="table"?"scatter":k==="strength"?"rolling":k);
      });
      root.querySelectorAll("[data-macro-back]").forEach(b=>b.onclick=()=>{
        visit("macro","study_macro_link",{macroFactor:b.dataset.macroBack,macro_link:"level"});
      });
      Object.keys(groups).forEach(k=>draw(a,k));
    }
    function open(factor){
      visit("corr","study_corr_rolling",{x:factor,y:"brent",method:"pearson",mode:"daily",sample:"pair",rolling:60,corr_rolling:"multi",corr_scatter:"fit"});

    }
    return {render,open};
  })();
  function correlation(){corrPage.render()}

