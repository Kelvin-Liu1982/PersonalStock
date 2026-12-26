    // All calculations are read-only. Capacity contributes to supply.
    const threshold=CONST.spareLow;
    const monthGap=(a,b)=>(Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5))-Number(a.slice(5));
    const riskLabel=v=>!finite(v)?"暂无数据":v<1?"缓冲极低":v<threshold?"缓冲偏低":v<4?"缓冲正常":"缓冲充裕";
    function buffer(s=STATE){
      const {series,dates,ref,forecast,today,last}=spareData(s);
      const spare=s.risk?.dims?.supply?.items?.find(t=>t.id==="spare");
      const score=spare?.used?spare.score*spare.effectiveWeight/100:null;
      if(!ref)return null;
      const value=series.get(ref),change=difference(value,series.get(shift(ref,-1)));
      const streak=test=>{
        let n=0;
        while(finite(series.get(shift(ref,-n)))&&test(series.get(shift(ref,-n))))n++;
        return n;
      };
      const future=dates.filter(m=>m>ref);
      const recovery=test=>{
        if(test(value))return {text:"已达到",months:0};
        if(!future.length)return {text:"未覆盖"};
        for(const m of future){
          if(!finite(series.get(m)))return {text:"数据有缺口"};
          if(test(series.get(m))){
            const months=monthGap(ref,m);
            return {date:m,months,text:m+" · "+months+" 个月后"};
          }
        }
        return {text:"预测期内未达到"};
      };
      const positive=recovery(v=>v>0),normal=recovery(v=>v>=threshold);
      const zero=streak(v=>v===0),low=streak(v=>v<threshold),critical=streak(v=>v<1);
      const projected=ref>=forecast?Math.min(low,monthGap(forecast,ref)+1):0;
      const outlook=[3,6,12].map(n=>({n,value:series.get(shift(ref,n))??null}));
      const warnings=[];
      if(ref<today)warnings.push("行情月缺值，沿用 "+ref+"。");
      if(value===0)warnings.push("序列为零，供应中断时可用缓冲可能受限。");
      else if(value<threshold)warnings.push("低于产能缓冲参考线，需关注供应中断。");
      if(finite(change)&&Math.abs(change)>=1)warnings.push("单月变化达到 100 万桶/日。");
      if(value>=threshold&&outlook.some(p=>finite(p.value)&&p.value<threshold))warnings.push("远期参考点低于风险阈值。");
      const trend=!finite(change)?"缺少上月对照":change>0?"缓冲改善":change<0?"缓冲收窄":low?"低位持续":"环比持平";
      return {value,ref,last,forecast,score,scorePeriod:spare?.period,change,positive,normal,low,critical,zero,projected,outlook,warnings,
        trend,label:riskLabel(value),stale:ref<today};
    }
    function bufferPanel(a){
      const when=a.ref>=a.forecast?"预测参考":"历史参考";
      const contribution=finite(a.score)?fmt(a.score)+" 分":"—";
      return `<div class="studyReadout"><header><b>${a.label} · ${a.trend}</b><small>${when}</small></header>
        <dl>${row("连续低于 "+threshold,a.low+" 个月")}${row("连续低于 1",a.critical+" 个月")}
          ${row("连续零值",a.zero+" 个月")}${row("综合风险贡献"+(a.scorePeriod?" · "+a.scorePeriod:""),contribution)}</dl>
        <div class="horizonValues">${a.outlook.map(p=>`<span>+${p.n} 个月<b>${fmt(p.value)}</b></span>`).join("")}</div>
        <dl class="fullRows">${row("首次转正",a.positive.text)}${row("达到 "+threshold+" 百万桶/日",a.normal.text)}</dl>
        <p>${a.projected?"低位期含 "+a.projected+" 个预测参考月。":""}${a.normal.date?"若预测兑现，供应缓冲有望改善。":a.low?"关注后续产能恢复路径。":"供应冲击缓冲与实际增产量需分开观察。"}</p>
        ${warn(a.warnings)}</div>`;
    }
    function warn(warnings){
      return warnings.length?`<p class="studyWarn"><b>提示　</b>${warnings.join(" ")}</p>`:"";
    }
    // Use only consecutive observations available at the selected month and within one regime.
    const weights=[[3,0.4],[6,0.3],[12,0.2],[1,0.1]];
    const rigGrade=x=>!finite(x)?"暂不判断":x>=1?"显著扩张":x>=0.3?"温和扩张":x<=-1?"显著收缩":x<=-0.3?"温和收缩":"基本稳定";
    function momentum(map,m){
      const history=[];
      if(m)for(let n=0;n<=72;n++){
        const d=shift(m,-n);
        if(!comparable(m,d)||!finite(map.get(d)))break;
        history.push(map.get(d));
      }
      const parts=weights.map(([n,w])=>{
        const v=difference(history[0],history[n]),prior=[];
        for(let i=1;i<=60&&i+n<history.length;i++)prior.push(history[i]-history[i+n]);
        const avg=mean(prior),sd=prior.length>=12?Math.sqrt(prior.reduce((t,x)=>t+(x-avg)**2,0)/(prior.length-1)):null;
        return {n,w,v,sd,z:finite(v)&&sd>1e-8?v/sd:null};
      });
      const index=parts.every(p=>finite(p.z))?parts.reduce((a,p)=>a+p.w*Math.max(-3,Math.min(3,p.z)),0):null;
      const side=!finite(index)?null:Math.abs(index)<0.3?0:Math.sign(index);
      const warnings=[];
      const [three,six,year,month]=parts;
      if(finite(month.z)&&Math.abs(month.z)>2)warnings.push("单月变化超过历史波动的 2 倍。");
      if(three.z*year.z<0&&Math.min(Math.abs(three.z),Math.abs(year.z))>=0.3)warnings.push("近三个月与同比方向相反。");
      if(finite(six.z)&&Math.abs(six.z)>2)warnings.push("半年变化超过历史波动的 2 倍。");
      return {index,side,m,parts,warnings,label:rigGrade(index)};
    }
    function rigPanel(data,map,m,kind,basis){
      const a=momentum(map,m),oil=kind==="oil",oilMap=data.series("oil",data.countries,basis);
      const v=move(map,m),oilDelta=move(oilMap,m),warnings=[...a.warnings];
      const total=move(data.series("total",data.countries,basis),m);
      if(oilDelta*total<0&&(oil||kind==="total"))warnings.push("石油钻井与全球合计环比反向。");
      const meaning=a.side==null?"连续可比样本不足或变化无波动，暂停分档。":!oil?
        "该分项仅描述钻井活动，原油前瞻以石油钻井为准。":
        a.side>0?"开发活动扩张，未来新增原油供应潜力上升。":a.side<0?
        "开发活动收缩，未来新增原油供应动力减弱。":"钻井活动总体平稳，新增供应方向尚不明确。";
      const context=(kind==="total"||oil)&&finite(total)&&finite(oilDelta)?
        "石油钻井月变化 "+delta(oilDelta,2)+" 台，其他类型合计 "+delta(total-oilDelta,2)+" 台。":
        finite(v)?"本月变化 "+delta(v,2)+" 台。":"";
      return `<div class="studyReadout"><header><b>${oil?"石油钻井前瞻":"活动趋势"} · ${a.label}</b><small>${delta(a.index,2)}</small></header>
        <dl>${a.parts.map(p=>row(p.n===12?"同比":p.n===1?"环比":"近 "+p.n+" 个月",delta(p.v,2))).join("")}</dl>
        <p>${context}${meaning}</p>${warn(warnings)}</div>`;
    }
    function regionalReadout(rows,change,label,kind){
      const valid=rows.filter(r=>finite(r.diff)),growth=valid.filter(r=>r.diff>0).sort((a,b)=>b.diff-a.diff);
      const cuts=valid.filter(r=>r.diff<0).sort((a,b)=>a.diff-b.diff);
      const largest=change>0?growth:cuts;
      const total=largest.reduce((v,r)=>v+Math.abs(r.diff),0);
      const share=total?100*Math.abs(largest[0].diff)/total:null;
      const leaders=group=>group.filter(r=>Math.abs(r.diff-group[0].diff)<1e-8).map(r=>r.name).join("、");
      const text=group=>group.length?leaders(group)+" "+delta(group[0].diff,2):"—";
      const warnings=[];
      if(valid.length!==rows.length)warnings.push("分项存在缺口，按可比项展示。");
      if(valid.length===rows.length&&largest.length>=2&&share>=70&&finite(change)&&change!==0)
        warnings.push(largest[0].name+"占同向变化的 "+pctLabel(share)+"，变化较集中。");
      const source=valid.length!==rows.length?"分项缺失，暂停归因。":!finite(change)||!valid.length?"可比数据不足。":!change?"总量基本持平。":
        largest.length?label+(change>0?"增长":"回落")+"主要来自"+leaders(largest)+"。":"分项无法完整解释总量变化。";
      return `<div class="studyReadout"><header><b>${label}贡献 · ${kinds[kind]}</b><small>台</small></header>
        <dl class="fullRows">${row("最大增加",text(growth))}${row("最大减少",text(cuts))}</dl>
        <p>${source}${kind==="oil"?"区域钻井活动反映开发投入，不直接对应产量变化。":"可切换石油钻井核对原油开发活动。"}</p>
        ${warn(warnings)}</div>`;
    }
    function synthesis(s=STATE,study=supplyStudy.model(s)){
      const asOf=s.kpis.latest_date,today=asOf.slice(0,7),w=study.items.world;
      const [stock,oecd]=study.stocks,cap=buffer(s),data=rigData(s);
      const oilMap=data.series("oil",data.countries,"all");
      const date=data.d?.months.findLast(m=>m<=today);
      const rig=momentum(oilMap,date);
      const stockOK=stock?.date&&Date.parse(asOf)-Date.parse(stock.date)<=14*day;
      const worldOK=w&&monthGap(w.date,today)<=2;
      const rigOK=date&&monthGap(date,today)<=2;
      const inventory=stockOK?stock.signal.side:null;
      const tight=cap&&!cap.stale&&cap.value<threshold;
      const current=worldOK?w.signal.side:null,forward=worldOK?w.forecast[0]?.side:null;
      const future=rigOK?rig.side:null;
      const short=inventory==null?"周库存待确认":inventory>0?"商业库存偏紧":inventory<0?"商业库存偏松":"库存方向中性";
      const shortText=!cap||cap.stale?"剩余产能数据缺失或滞后。":tight?
        "增产缓冲有限，供应中断可能放大短期波动。":"仍有一定增产空间，需结合实际供应扰动判断。";
      const medium=supplyStudy.outlook(current,forward);
      const midText=forward==null?"预测或历史样本不足。":"STEO 三个月后产量较参考月 "+signedOutput(w.forecast[0].v)+" 百万桶/日。";
      const long=future==null?"待确认":future>0?"供应潜力上升":future<0?"增产动力减弱":"开发活动平稳";
      const longText=future==null?"石油钻井明细滞后或可比样本不足。":"石油钻井近半年变化 "+delta(rig.parts[1].v,2)+" 台，产量兑现还受完井效率等因素影响。";
      const alerts=[];
      if((tight||inventory>0)&&(forward<0||future>0))alerts.push("短期供应风险与后续增产潜力并存。");
      else if(inventory>0&&forward>0)alerts.push("库存偏紧与中期产量收缩预期同向。");
      else if(inventory<0&&forward<0&&!tight)alerts.push("库存偏松与中期增产预期同向。");
      else if(inventory<0&&(forward>0||future<0))alerts.push("当前库存偏松，但后续供应可能收紧。");
      if(forward*future>0)alerts.push("三个月产量预测与石油钻井趋势分化，注意传导时差。");
      if(!stockOK||!worldOK||!rigOK||!cap||cap.stale)alerts.push("部分数据滞后或缺失，相关判断已暂停。");
      return {w,stock,oecd,cap,rig,rigValue:oilMap.get(date),alerts,short,shortText,medium,midText,long,longText};
    }
    // Calendar slots keep gaps visible and prevent forecasts extending the thumbnail.
    function miniTrend(map,end,weekly=false){
      if(!end)return '<span class="miniMissing">暂无数据</span>';
      const count=weekly?26:24;
      const values=Array.from({length:count},(_,i)=>{
        const ago=count-1-i;
        return map.get(weekly?iso(Date.parse(end)-7*day*ago):shift(end,-ago));
      });
      const valid=values.filter(finite);
      if(!valid.length)return '<span class="miniMissing">暂无数据</span>';
      const low=Math.min(...valid),span=Math.max(...valid)-low;
      let path="",x,y;
      values.forEach((v,i)=>{
        if(!finite(v))return;
        x=(4+232*i/(count-1)).toFixed(2);
        y=(span?34-29*(v-low)/span:19.5).toFixed(2);
        path+=(finite(values[i-1])?"L":"M")+x+" "+y+" ";
      });
      return `<svg class="miniTrend" viewBox="0 0 240 39" preserveAspectRatio="none" aria-hidden="true">
        <path d="${path}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        <circle cx="${x}" cy="${y}" r="3.3" fill="currentColor" stroke="white" stroke-width="1.2"/></svg>`;
    }
    function supplyTiles(a){
      const {cap,w,stock,rig}=a,s=STATE;
      const week=k=>mapByMonth(s.eiaDates,s.eiaWeekly?.[k]);
      const inventory=week("total"),world=mapByMonth(s.steoMonths,s.steoWorldMonthly);
      const capacity=spareData().series,data=rigData(),oil=data.series("oil",data.countries,"all");
      const oilChange=n=>rig.m?delta(move(oil,rig.m,n),2):"—";
      const stockValue=inventory.get(stock.date);
      const stockChange=stock.date?difference(stockValue,inventory.get(iso(Date.parse(stock.date)-7*day))):null;
      const forecast=cap&&cap.ref>=cap.forecast;
      const tone=side=>side>0?"bull":side<0?"bear":"neutral";
      const cards=[
        {name:"美国商业原油库存",target:"season_supply",date:stock.date,unit:"百万桶",value:stockValue,
          label:a.short,tone:tone(a.short==="周库存待确认"?null:stock.signal.side),series:inventory,weekly:true,
          metrics:[["周变化",delta(stockChange,2)],["超季节性",delta(stock.excess,2)]]},
        {name:"全球原油产量",target:"output_world",date:w?.date,unit:"百万桶/日",value:w?.value,
          label:w?.signal.label,tone:tone(w?.signal.side),series:world,
          metrics:[["月变化",signedOutput(w?.change)],["近 3 个月",signedOutput(w?.recent)]]},
        {name:"OPEC 剩余产能",target:"sparecap",date:cap?.ref,unit:"百万桶/日",value:cap?.value,
          label:cap?.label,tone:cap?.value<threshold?"mixed":"neutral",series:capacity,forecast,
          metrics:[["月变化",delta(cap?.change,2)],["供给缓冲率",pctLabel(pct(cap?.value,world.get(cap?.ref)))]]},
        {name:"全球石油钻井",target:"rigActivity",date:rig.m,unit:"台",value:a.rigValue,
          label:rig.label,tone:tone(-rig.side),series:oil,
          metrics:[["月变化",oilChange(1)],["近 6 个月",oilChange(6)]]}
      ];
      const primary=cards.map(c=>`<button type="button" data-study="${c.target}">
        <span class="tileHead">${c.name}<span class="direction ${c.tone}">${c.label||"暂无数据"}</span></span>
        <span class="tileValue"><strong>${fmtNum(c.value,c.unit==="台"?1:2)}</strong> <small>${c.unit}</small></span>
        ${miniTrend(c.series,c.date,c.weekly)}
        <span class="tileChanges">${c.metrics.map(([k,v])=>`<span>${k} <b>${v}</b></span>`).join("")}</span>
        <small class="tileFoot">${c.date||"—"}${c.forecast?" · 预测参考":""}<span>${c.weekly?"26 周":"24 个月"} ›</span></small>
      </button>`).join("");
      const aux=[
        ["cushing","库欣库存","百万桶",2],["spr","美国战略储备","百万桶",2],
        ["oecd","OECD 原油库存","百万桶",0],["prod","美国原油产量","百万桶/日",2],
        ["util","炼厂开工率","%",1]
      ].map(([key,name,unit,digits])=>{
        const monthly=key==="oecd",series=monthly?mapByMonth(s.oecdMonths,s.oecdCrude):week(key);
        const end=monthly?s.kpis.latest_date.slice(0,7):s.kpis.latest_date;
        const readings=[...series].filter(([m,v])=>m<=end&&finite(v)).sort(([a],[b])=>a.localeCompare(b));
        const [date,value]=readings.at(-1)||[];
        const arrow=dirMark(readings.slice(-2).map(r=>r[1]));
        return `<button type="button" data-aux="${key}"><span>${name} ›</span>
          <span class="auxValue"><b>${fmtNum(value,digits)}</b> ${unit}${arrow}</span>
          <small>${date||"—"}${key==="util"?" 周值 · 查看月均":""}</small></button>`;
      }).join("");
      return `<div id="dk_supply"><div class="horizonCards">${primary}</div><div class="supplyAux">${aux}</div></div>`;
    }
    function jumpSupply(button){
      const {study,aux}=button.dataset;
      let target=study;
      if(study==="season_supply"||aux==="cushing"||aux==="spr"){
        target="season_supply";
        choices.supply=aux||"total";
        season("supply");
      }else if(aux==="oecd"){
        target="oecdStudy";choices.oecdKey="oecdCrude";oecd();
      }else if(aux==="prod"||study==="output_world"){
        const key=aux==="prod"?"us":"world";
        target="output_"+key;choices[key+"View"]="trend";
        renderOutput(key);
      }else if(aux==="util"){
        choices.utilMode="compare";
        switchTab("demand");
        const card=$("box_demand_refinery_util").closest(".card");
        card.scrollIntoView({block:"center"});
        return;
      }else if(study==="rigActivity"){
        Object.assign(choices,{rigScope:"global",rigKind:"oil",rigMode:"trend",rigBasis:"all"});rigs();
      }else if(study==="sparecap"){
        Object.assign(choices,{spareMode:"level",spareFuture:"on"});spare();
      }
      $(target).scrollIntoView({block:"start"});
    }

    function overview(){
      const root=$("supplyHorizon"),a=analysis.cap(STATE);
      const {cap,oecd}=a;
      const rows=[["短期",a.short,a.shortText],["中期",a.medium,a.midText],["长期",a.long,a.longText]];
      root.innerHTML=`<div class="card-hd"><h3>供给侧 · 综合研判</h3>
        <small>独立方向信号</small></div>
        ${scoreStrip("supply")}${supplyTiles(a)}
        <div class="horizonRows">${rows.map(([h,label,text])=>`<div><span>${h}</span><b>${label}</b><p>${text}</p></div>`).join("")}</div>
        ${warn(a.alerts)}
        <details class="signalRules"><summary>判断规则、报告期与评分口径</summary>
          <p>主卡趋势线固定显示近 26 周或 24 个月，独立于顶部时间区间。库存和产量标签反映对油价的影响，钻井扩张表示未来供应潜力增强。辅助指标箭头表示最近两次有效读数的变化。</p>
          <p>短期参考美国商业原油库存的水平和超季节性周变化，并观察增产缓冲。OECD 库存作为旁证（${oecd.date||"暂无数据"}）。中期沿用全球产量与 STEO 三个月预测的组合。长期固定使用官方口径石油钻井，不受图表筛选影响。</p>
          <p>各项按自身报告期更新。周库存距行情日超过 14 天，产量或钻井落后超过 2 个月，或剩余产能缺少行情月时，暂停对应判断。上方卡片保留可用的参考读数。</p>
          <p>剩余产能按最近可用的历史月计入供给维度，预测值仅作参考。四项不合成总分，钻井不用于推算固定领先期或未来产量。</p>
        </details>`;
      root.querySelectorAll("[data-study],[data-aux]").forEach(b=>b.onclick=()=>jumpSupply(b));
    }
    const rigRules="分档使用同口径连续月度数据。3、6、12、1 个月变化各除以前期同跨度变化的样本标准差，分别按 40%、30%、20%、10% 加权。每项限于 ±3，使用此前最多 60 个变化值，至少 12 个且波动非零。绝对值低于 0.3 为基本稳定，达到 0.3 为温和，达到 1 为显著，正值扩张、负值收缩。单月或半年变化超过两倍波动、近三个月与同比明显反向时提示。区域或国家有至少两个同向变化项且其中最大项占比达到 70% 时提示集中。分档未经回测，仅作观察。";

