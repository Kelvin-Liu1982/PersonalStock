  const home=(()=>{
    const O=overviewData,C=choices,keys=Object.keys(DRIVER_WEIGHTS);
    const palette=["#245dcc","#00877e","#ba771e","#7755b1","#be4558"];
    Object.assign(C,{homePrice:"spot",homeOil:"both",homeRisk:"trend",homeScope:"all",dimMode:"trend",homeSpan:5,homeBalance:"us",homeRank:"price"});
    const fmt=(v,n=2)=>finite(v)?fmtNum(v,n):"—";
    const pct=v=>finite(v)?fmt(v,1)+"%":"—";
    const choicesFor=(k,rows)=>controls(k,Object.entries(rows));
    const side=(title,value,items)=>`<aside class="metricBox"><header>${title}</header><strong>${value}</strong><dl>${items.map(([label,v])=>`<div><dt>${label}</dt><dd>${v}</dd></div>`).join("")}</dl></aside>`;
    function plot(id,title,tools,labels,sets,unit,detail,note,opts={}){
      const root=$("home_"+id),ready=sets.some(t=>t.data.some(v=>finite(v)||Array.isArray(v)&&v.every(finite)));
      chart(id,null);
      root.innerHTML=`<div class="card-hd"><h3>${title} <small>${unit}</small></h3><small>${opts.period||""}</small></div>
        <div class="weeklyControls">${tools}</div><div class="seasonLayout"><div><div class="rplot">
        ${ready?'<canvas id="'+id+'"></canvas>':'<p class="fcEmpty">有效数据不足，请检查日期或切换视图。</p>'}</div></div>${detail}</div>
        <p class="rnote">${note}</p>`;
      if(!ready)return;
      const plugins=opts.bands?[{id:"pressureBands",beforeDraw(c){
        const {left,right}=c.chartArea,y=c.scales.y,ctx=c.ctx;
        ctx.save();
        for(const [lo,hi,color] of [[0,33,"#edf8f5"],[33,55,"#edf4fd"],[55,75,"#fff6e6"],[75,100,"#fceeee"]]){
          ctx.fillStyle=color;ctx.fillRect(left,y.getPixelForValue(hi),right-left,y.getPixelForValue(lo)-y.getPixelForValue(hi));
        }
        ctx.restore();
      }}]:[];
      if(opts.bar)plugins.push({id:"riskBridgeLabels",afterDatasetsDraw(c){
        const {ctx,scales:{y}}=c,bars=c.getDatasetMeta(0).data;
        ctx.save();ctx.font="600 12px system-ui";ctx.textAlign="center";
        bars.forEach((b,i)=>{
          const [from,to]=sets[0].data[i],x=b.x,w=b.width/2,h=y.getPixelForValue(to);
          ctx.strokeStyle="#8da2b8";ctx.setLineDash([4,3]);
          if(i+1<bars.length){
            ctx.beginPath();ctx.moveTo(x+w,h);ctx.lineTo(bars[i+1].x-bars[i+1].width/2,h);ctx.stroke();
          }
          ctx.fillStyle=sets[0].backgroundColor[i];
          if(from===to)ctx.fillRect(x-w,h-1,b.width,2);
          ctx.fillText(opts.tips[i],x,Math.max(c.chartArea.top+12,y.getPixelForValue(Math.max(from,to))-9));
        });
        ctx.restore();
      }});
      chart(id,{type:opts.bar||opts.grouped?"bar":"line",plugins,data:{labels,datasets:sets.map((t,i)=>({
        borderColor:palette[i],backgroundColor:palette[i],borderWidth:opts.bar||opts.grouped?0:opts.stack?1:2,
        pointRadius:labels.length===1?3:0,pointHoverRadius:4,tension:0,maxBarThickness:62,...t}))},
        options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
          scales:{x:{ticks:opts.bar||opts.grouped?{maxRotation:0}:xTime(8,labels),grid:{display:false},stacked:!!opts.stack},
            y:{position:"right",stacked:!!opts.stack,grace:"5%",...opts.y}},
          plugins:{legend:{display:sets.length>1,labels:{boxWidth:14,boxHeight:5}},
            tooltip:{callbacks:{label:c=>c.dataset.label+"  "+(opts.bar?opts.tips[c.dataIndex]:fmt(c.parsed.y)+" "+unit)}}}}});
    }
    function price(a){
      const mode=C.homePrice,both=C.homeOil==="both";
      const selected=both?["brent","wti"]:[C.homeOil];
      const common=both&&mode==="return";
      const shared=O.windowOf(a,"spread_bw",periodMonths);
      const paths=selected.map(k=>{
        const rows=common?shared.map(t=>({d:t.d,v:a.db.maps[k].get(t.d)})):O.windowOf(a,k,periodMonths);
        const first=rows[0],last=rows.at(-1),v=rows.map(t=>t.v);
        let high=-Infinity;
        const dd=v.map(x=>{high=Math.max(high,x);return high>0?(x/high-1)*100:null});
        const vals=mode==="return"?rows.map(t=>O.diff(k,t,first)):mode==="draw"?dd:v;
        return {k,rows,first,last,v,dd,map:new Map(rows.map((t,i)=>[t.d,vals[i]]))};
      });
      const labels=[...new Set(paths.flatMap(t=>t.rows.map(q=>q.d)))].sort();
      const sets=paths.map(({k,map})=>({label:market[k][0],data:labels.map(d=>map.get(d)??null),borderColor:k==="wti"?colors[1]:colors[0]}));
      const tools=choicesFor("homePrice",{spot:"现货价格趋势",return:"累计涨跌幅",draw:"区间回撤"})+
        (choicesFor("homeOil",{both:"双油对比",brent:"Brent",wti:"WTI"}));
      const {first,last,v,k,dd}=paths[0],valid=dd.filter(finite);
      const items=[["区间变动",delta(O.diff(k,last,first),2,"%")],["区间最高 / 最低",v.length?fmt(Math.max(...v))+" / "+fmt(Math.min(...v)):"—"],
        ["区间均值",fmt(mean(v))],["距高点",v.length?delta(last.v-Math.max(...v),2," 美元/桶"):"—"]];
      items.push(["当前 / 最大回撤",valid.length?fmt(dd.at(-1))+"% / "+fmt(Math.min(...valid))+"%":"—"]);
      items.push(["近三年历史分位",pct(history(k,36,a)?.rank)],["有效观测数",v.length]);
      if(both)items.push(["WTI 区间变动",delta(O.diff("wti",paths[1].last,paths[1].first),2,"%")]);
      const note=common?"双油收益按共同观测日归零，单油采用自身有效日。":mode==="draw"?"各自按区间内截至当日最高价计算回撤。":"每种原油仅绘制实际报价，缺失日留空。";
      plot("market","国际原油价格分析",tools,labels,sets,["return","draw"].includes(mode)?"%":"美元/桶",
        side(market[k][0]+" · "+(last?.d||"—"),fmt(last?.v)+" 美元/桶",items),
        note+" 基期取目标日或之前的最近观测，历史不足时展示全部可用区间。",{period:first?first.d+" 至 "+last.d:"暂无行情"});
      bind($("home_market"),()=>price(a));
    }
    function risk(a){
      const root=$("home_riskTrend"),k=C.homeScope;
      for(const id of ["geo_score","macro_score","other_score","riskTrend"])chart(id,null);
      const main=k==="all",extra={geo,macro,other}[k];
      const preview=STATE!==SNAPSHOT;
      const nav=controls("homeScope",[["all","综合风险"],...keys.map(key=>[key,DIMS[key].name])]);
      const head=`<div class="riskScope">${nav}<small>${preview?"临时预览 · 不写入历史":"历史冻结 · Brent 观测日"}</small></div>`;
      const redraw=()=>{
        if(C.homeScope!==k){C.dimMode="trend";C.homeRisk="trend"}
        risk(a);
      };
      const revision=(main?C.homeRisk:C.dimMode)==="revision";
      if(preview&&revision){C.homeRisk=C.dimMode="trend"}
      const mode=main?C.homeRisk:C.dimMode;
      const revisionTab=preview?{}:{revision:"修订对比"};
      const tabs=main?choicesFor("homeRisk",{trend:"综合风险趋势",dim:"五维度风险趋势",stack:"加权贡献结构",bridge:"风险变化归因",rank:"历史分位",...revisionTab}):
        choicesFor("dimMode",{trend:"压力趋势",change:"评分变化",weighted:"加权贡献",rank:"历史分位",...revisionTab,...(extra?{detail:"分项与记录"}:{})});
      const span=controls("homeSpan",[1,5,20,60].map(n=>[n,n+" 期"]));
      if(mode==="detail"&&extra){
        root.innerHTML=head+'<div class="weeklyControls">'+tabs+'</div><div id="study_'+k+'_score"></div>';
        bind(root,redraw);
        extra.diagnostics();
      }else{
        if(main&&mode!=="revision")combinedRisk(a,tabs+span);
        else scopedRisk(a,k,mode,tabs,span);
        root.insertAdjacentHTML("afterbegin",head);
        bind(root,redraw);
      }
      const footer=document.createElement("div");
      footer.className="riskActions";
      footer.innerHTML=`<button class="riskLink" data-show-items>${mode==="revision"?"查看修订明细":"查看评分依据"} ↑</button>`+
        (!main?'<button class="riskLink" data-return>返回'+DIMS[k].name+'分析 →</button>':'');
      footer.querySelector("[data-show-items]").onclick=()=>{
        const rows=$("riskItems").querySelectorAll("details");
        rows.forEach(d=>d.open=d.dataset.dim===k);
        const target=mode==="revision"?$("riskRevisions"):main?$("homeDrivers"):$("riskItems").querySelector("[open]");
        if(mode==="revision")target.open=true;
        target?.scrollIntoView({block:"center"});
      };
      if(!main)footer.querySelector("[data-return]").onclick=()=>switchTab(k);
      root.append(footer);
    }
    function rollingRanks(values){
      return values.map((v,i)=>{
        const ref=values.slice(Math.max(0,i-252),i).filter(finite);
        return finite(v)&&ref.length>=60?rank(v,ref):null;
      });
    }
    function scopedRisk(a,k,mode,tabs,span){
      const main=k==="all",name=main?"综合风险":DIMS[k].name;
      const weight=main?1:DRIVER_WEIGHTS[k],n=C.homeSpan;
      const values=a.risk.map(t=>(main?t.v:t.scores[k])??null);
      const start=values.length-O.windowOf(a,"composite",periodMonths).length;
      const dates=a.risk.slice(start).map(t=>t.d),v=values.at(-1);
      const valid=values.slice(start).filter(finite),last=dates.at(-1);
      const diff=j=>forecastData.sub(v,values.at(-1-j));
      const opts={bands:mode==="trend",y:{min:0,max:100}};
      let unit="分",label=name+" · "+riskLevel(v)[0],headline=fmt(v)+" 分",note="各期均按 Brent 观测日对齐，缺失留空。评分衡量波动压力，独立方向信号不计分。";
      let sets=[{label:name+"压力",data:values.slice(start),borderColor:DIMS[k]?.color||palette[0]}];
      let items=[["评分日期",last||"—"],["模型权重",pct(weight)],["综合贡献",finite(v)?fmt(v*weight)+" 分":"—"],
        ...[1,5,20].map(j=>[j+" 期变化",delta(diff(j),2," 分")]),
        ["区间最高 / 最低",valid.length?fmt(Math.max(...valid))+" / "+fmt(Math.min(...valid)):"—"]];
      if(mode==="change"){
        const changes=values.map((x,i)=>forecastData.sub(x,values[i-n])).slice(start);
        sets=[{label:n+" 期变化",data:changes,backgroundColor:changes.map(v=>v>0?"#be4558":"#00877e")}];
        opts.y={beginAtZero:true};sets[0].type="bar";sets[0].borderWidth=0;
        label=n+" 期评分变化";headline=delta(diff(n),2," 分");
        items.unshift(["比较基期",a.risk.at(-1-n)?.d||"样本不足"],["对总分变化的贡献",finite(diff(n))?delta(diff(n)*weight,2," 分"):"—"]);
        note="每个观测日与此前 "+n+" 期比较。红色表示压力增加，绿色表示缓解。计算可引用区间开始前的基期。";
      }else if(mode==="weighted"){
        opts.y.max=weight*100;headline=finite(v)?fmt(v*weight)+" 分":"—";label="对综合风险的贡献";
        sets=[{label:name+"贡献分",data:values.slice(start).map(x=>finite(x)?x*weight:null)}];
        items[2]=["维度评分",fmt(v)+" 分"];
        note="贡献分为维度评分乘模型权重。右侧变化及高低值采用未加权的维度分。";
      }else if(mode==="rank"){
        unit="%";const ranks=rollingRanks(values);
        sets=[{label:"滚动分位",data:ranks.slice(start)}];
        label="前 252 期历史分位";headline=pct(ranks.at(-1));
        note="分位排除当期，最多回看 252 个观测日，至少 60 个有效分数，同值计半。";
      }else if(mode==="revision"){
        const archive=SNAPSHOT.riskRevisions;
        const data=new Map((archive?.changes||[]).map(t=>[t.date,main?[t.first,t.revised]:t.dims[k]]));
        const pairs=dates.map(d=>data.get(d)),changed=pairs.flatMap((p,i)=>p&&p[0]!==p[1]?[{p,d:dates[i]}]:[]);
        const fresh=values.slice(start).map((x,i)=>pairs[i]?pairs[i][1]:x);
        const recent=changed.at(-1),d=recent?.p;
        headline=archive?changed.length+" 个日期":"暂无对比档案";label="区间评分修订";
        sets=[{label:"冻结分",data:values.slice(start),borderWidth:3}];
        if(archive&&changed.length)sets.push({label:"重算分",data:fresh,borderDash:[5,4],pointRadius:pairs.map(p=>p?4:0),borderColor:"#ba771e"});
        items=[["截止日",last||"—"],["冻结分",fmt(v)],["重算分",archive?fmt(fresh.at(-1)):"—"],
          ["最近差异",recent?.d||"—"],["冻结 → 重算",d?fmt(d[0])+" → "+fmt(d[1]):"—"],
          ["该日差值",d?delta(forecastData.sub(d[1],d[0]),2," 分"):"—"]];
        note="按日期匹配首次发布值或迁移基线，重算仅供核对。没有差异时仅显示冻结曲线。修订明细保留全部历史，不受顶部区间限制。";
      }
      const shown=sets[0].data.filter(finite).length;
      opts.period=dates.length?dates[0]+" 至 "+last+" · 有效 "+shown+" / "+dates.length:"暂无样本";
      plot("riskTrend",name+" · 评分分析",tabs+(mode==="change"?span:""),dates,sets,unit,side(label,headline,items),note,opts);
    }
    function combinedRisk(a,tools){
      const mode=C.homeRisk,n=C.homeSpan,bar=mode==="bridge",stack=mode==="stack";
      const rows=O.drivers(a,n),last=a.risk.at(-1),base=a.risk.at(-n-1);
      const first=O.windowOf(a,"composite",periodMonths)[0],path=first?a.risk.filter(t=>t.d>=first.d):[];
      let labels=path.map(t=>t.d),sets=[{label:"综合风险",data:path.map(t=>t.v),borderColor:"#ac6711"}];
      const opts={period:first?first.d+" 至 "+last.d:"—",bands:mode==="trend",bar,stack,y:{min:0,max:100}};
      let note="风险区间　低 < 33　·　中 33 至 <55　·　偏高 55 至 <75　·　高 ≥ 75。分档用于展示压力水平。";
      const complete=finite(base?.v)&&finite(last?.v)&&rows.every(t=>finite(t.impact));
      const change=complete?last.v-base.v:null;
      const parts=rows.slice().sort((x,y)=>x.impact-y.impact);
      if(bar){
        labels=[n+" 期前",...parts.map(r=>DIMS[r.key].name),"当前"];
        sets=[];opts.period=complete?base.d+" 至 "+last.d:"窗口不足";
        note="起止柱为综合风险分，中间浮动柱为各维度得分变化乘原权重。红色增加压力，绿色缓解压力。窗口独立于顶部区间。";
        if(complete){
          let total=base.v;
          const blocks=parts.map(t=>{const from=total;total+=t.impact;return [from,total]});
          sets=[{label:"加权贡献",data:[[0,base.v],...blocks,[0,last.v]],backgroundColor:[colors[0],...parts.map(r=>r.impact>0?"#c44948":r.impact<0?colors[1]:"#a4afbc"),colors[0]]}];
          opts.tips=[fmt(base.v),...parts.map(r=>delta(r.impact,2)),fmt(last.v)];
          const bounds=[base.v,...blocks.flat()];
          opts.y={min:Math.max(0,Math.floor(Math.min(...bounds)-3)),max:Math.ceil(Math.max(...bounds)+3)};
          note+=" 纵轴局部放大，读数以标注为准。";
        }
      }else if(mode==="rank"){
        opts.y={min:0,max:100};
        const ranks=rollingRanks(a.risk.map(t=>t.v));
        sets=[{label:"历史分位",data:ranks.slice(ranks.length-path.length),borderColor:palette[1]}];
        note="按此前最多 252 个观测日计算分位，至少 60 个有效分数，同值计半。";
      }else if(mode!=="trend"){
        sets=keys.map((k,i)=>({label:DIMS[k].name,data:path.map(t=>finite(t.scores[k])&&(!stack||finite(t.v))?t.scores[k]*(stack?DRIVER_WEIGHTS[k]:1):null),
          fill:stack?(i?"-1":"origin"):false,backgroundColor:palette[i]+(stack?"aa":"")}));
        if(stack)note="各维度原始风险分乘以固定权重后堆叠，完整数据下合计为综合风险分。";
      }
      const v=path.map(t=>t.v).filter(finite);
      const item=r=>r?DIMS[r.key].name+" "+delta(r.impact,2):"无";
      const items=bar?parts.map(r=>[DIMS[r.key].name,delta(r.impact,2)]):
        [1,5,20].map(j=>[j+" 期变化",delta(forecastData.sub(last?.v,a.risk.at(-1-j)?.v),2)]);
      if(!bar)items.push(["区间最高 / 最低",v.length?fmt(Math.max(...v))+" / "+fmt(Math.min(...v)):"—"],mode==="rank"?["前 252 期分位",pct(sets[0].data.at(-1))]:["近三年分位",pct(history("composite",36,a)?.rank)],["最大贡献项",rows[0]?.points!=null?DIMS[rows[0].key].name:"—"]);
      items.push([n+" 期最大增加",complete?item(parts.filter(r=>r.impact>0).at(-1)):"—"],[n+" 期最大缓解",complete?item(parts.find(r=>r.impact<0)):"—"]);
      plot("riskTrend","综合风险趋势与贡献分析",tools,labels,sets,mode==="rank"?"%":"分",
        side(bar?n+" 期综合变化":"综合风险 · "+riskLevel(last?.v)[0],bar?delta(change,2)+" 分":fmt(last?.v)+" 分",items),note,opts);

    }
    /* __RISK_DETAILS__ */
    function read(a){
      const s=a.s;
      // Keep a missing optional study from suppressing the rest of the page.
      function load(name,fn){
        try{return fn()}catch(e){console.warn("总览缺少"+name,e);return null}
      }
      a.study=load("产量",()=>analysis.supply(s));
      a.cap=load("产能",()=>analysis.cap(s));
      a.cn=load("需求",()=>analysis.demandView(s));
      a.oecd=monthlyStocks(s,"oecdTotal");
      a.weekly=Object.fromEntries([...Object.keys(stocks),"util"].map(k=>[k,analysis.weekly(s,k)]));
      a.geoView=load("地缘",()=>analysis.geoView(s).signals);
      a.signals={supply:a.cap&&{label:a.cap.short,side:a.cap.short==="周库存待确认"?null:a.cap.stock?.signal?.side},
        demand:a.cn?.physical,geo:a.geoView?.state,
        macro:load("宏观",()=>analysis.macroView(s).signals.state),
        other:load("突发",()=>analysis.shock(s).signals.state)};
    }
    function status(a){
      const m=compare(a.s),cap=a.cap?.cap;
      const info=[["Brent",a.rows.brent.at(-1)?.d],["美元",a.rows.dxy.at(-1)?.d],["EIA 周报",a.weekly.total?.date,14],
        ["中国进口",a.cn?.items.cnimp.date,2],["中国加工",a.cn?.items.cnproc.date,2],["全球产量",a.study?.items.world?.date,2],
        ["OECD",a.oecd?.latest.date,2],["全球钻井",a.cap?.rig?.m,2],["OPEC 缓冲",cap?.ref,1,(cap&&cap.ref>=cap.forecast)?"预测参考":null],
        ["三机构同期",m.common,2,m.common?forecastData.status({latest:m.common,step:1},a.end):null],
        ["EIA 需求",m.records[2].latest,1],["Brent 预测",m.price.latest,1],["WTI",a.rows.wti.at(-1)?.d],["现货价差",a.rows.spread_bw.at(-1)?.d],["OVX",a.rows.ovx.at(-1)?.d],["RV20",a.rows.vol20.at(-1)?.d]];
      const row=([label,date,n,special])=>{
        const state=special||O.status(date,a.end,n);
        return `<span>${label} <b>${date||"—"}</b>${state==="已收录"?"":" <em>"+state+"</em>"}</span>`;
      };
      $("homeStatus").innerHTML=`<details><summary>${[0,1,2,3,6,9].map(i=>row(info[i])).join("")}<b>全部日期 ▾</b></summary>
        <div>${info.map(row).join("")}</div><p class="rnote">日度超过 7 天、周报超过 14 天、常规月度超过两个月提示核验。预测按报告周期单列。行情使用原始日期，压力分按 Brent 观测日计算，缺少原始日期时不以填充值替代行情。</p></details>`;
    }
    function balance(a){
      const panel=$("balance"),v=C.homeBalance;
      const tabs=choicesFor("homeBalance",{us:"美国周度供需",global:"全球供应与中国需求",buffer:"库存与供应缓冲"});
      const slot=$("homePhysical");
      panel.hidden=v!=="us";
      const card=(label,value,date,hint,tab,target)=>`<button data-page="${tab}" data-focus="${target}"><span>${label} ›</span><b>${value}</b><small>${hint}</small><small>${date||"暂无数据"}</small></button>`;
      const output=k=>{
        const t=a.study?.items[k];
        return card(k==="world"?"全球原油产量":"OPEC 原油产量",fmt(t?.value)+" 百万桶/日",t?.date,"月变化 "+delta(t?.change,3)+" · "+(t?.signal?.label||"待确认"),"supply","output_"+k);
      };
      const china=k=>{
        const t=a.cn?.items[k],pr=k==="cnproc",r=chinaRates(pr,a.s).get(t?.date);
        return card(pr?"中国原油加工":"中国原油进口",r?.label||"—",t?.date,"同比 "+delta(t?.yoy,2,"%")+" · "+(t?.label||"待确认"),"demand","study_"+k);
      };
      const {cap,rig,rigValue}=a.cap||{},o=a.oecd,w=a.weekly.cushing;
      let html="";
      if(v==="global")html=output("world")+output("opec")+china("cnproc")+china("cnimp");
      if(v==="buffer")html=card("OECD 商业总库存",fmt(o?.latest.oecdTotal,0)+" 百万桶",o?.latest.date,"较同月均值 "+delta(forecastData.sub(o?.latest.oecdTotal,o?.avg),1," 百万桶"),"supply","oecdStudy")+
        card("库欣原油",fmt(w?.value)+" 百万桶",w?.date,"超季节性 "+delta(w?.excess,2," 百万桶"),"supply","season_supply")+
        card("OPEC 剩余产能",fmt(cap?.value)+" 百万桶/日",cap?.ref,((cap&&cap.ref>=cap.forecast)?"预测参考":"历史参考")+" · "+(cap?.label||"待确认"),"supply","sparecap")+
        card("全球石油钻井",fmt(rigValue,1)+" 台",rig?.m,rig?.label||"待确认","supply","rigActivity");
      slot.innerHTML=`<div class="card-hd"><h3>实物供需交叉验证</h3>${tabs}</div>${html?'<div class="signalList homeTiles">'+html+'</div><p class="rnote">不同区域与单位独立展示，仅用于对照，不能相减推算全球供需差额。</p>':""}`;
      bind(slot,()=>balance(a));
      slot.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>{
        const {page,focus}=b.dataset;
        const views={season_supply:{supply:"cushing"},oecdStudy:{oecdKey:"oecdTotal"},output_opec:{opecView:"trend"},output_world:{worldView:"trend"}};
        visit(page,focus,views[focus]);
      });
    }
    function ranks(a){
      const el=$("ranks"),physical=C.homeRank==="physical";
      const item=(name,value,rank,caption)=>`<div class="percentile"><div>${name}<b>${value}</b></div>
        <div><i>${finite(rank)?'<span style="left:'+rank+'%"></span>':""}</i><strong>${pct(rank)}</strong></div><small>${caption}</small></div>`;
      let html="";
      if(physical){
        const same=(title,val,n,low,high,avg,date,u="百万桶")=>item(title,fmt(val)+" "+u,n>=3&&finite(val)&&high>low?Math.min(100,Math.max(0,100*(val-low)/(high-low))):null,
          (date||"—")+" · 较均值 "+delta(forecastData.sub(val,avg),2)+" · N="+(n||0));
        for(const k of ["total","gasinv"]){
          const t=a.weekly[k]||{};
          html+=same(stocks[k],t.value,t.n,t.low,t.high,t.avg,t.date);
        }
        const o=a.oecd,m=o?.latest.date;
        const ref=o?o.years.filter(y=>y.year<+m.slice(0,4)).map(y=>y.values[+m.slice(-2)-1]).filter(finite):[];
        html+=same("OECD 总库存",o?.latest.oecdTotal,ref.length,Math.min(...ref),Math.max(...ref),o?.avg,m);
        const cap=a.cap?.cap,series=capacity.spareData(a.s).series;
        const available=[...series].filter(([d,v])=>d<cap?.ref&&d<cap?.forecast&&finite(v)).map(([,v])=>v);
        html+=item("剩余产能",fmt(cap?.value)+" 百万桶/日",available.length>=20&&!(cap&&cap.ref>=cap.forecast)?rank(cap.value,available):null,
          (cap?.ref||"—")+((cap&&cap.ref>=cap.forecast)?" · 预测参考，不排名":" · 历史月份 N="+available.length));
      }else{
        const names={...market,term:["Brent 近远月差","美元/桶"],dgs10:["美债 10Y","%"]};
        const list=C.homeRank==="price"?["brent","wti","spread_bw","term","crack"]:["dxy","dgs10","ovx","vol20","composite"];
        html=list.map(k=>{
          const h=history(k,C.history,a),[name,unit]=names[k];
          return item(name,fmt(h?.value)+" "+unit,h?.rank,h?.start?h.start+" 至 "+h.end+" · N="+h.n:"样本不足");
        }).join("");
      }
      el.innerHTML=`<div class="card-hd"><h3>关键指标历史位置</h3><div class="corrMore">${choicesFor("homeRank",{price:"市场定价",physical:"实物基本面",finance:"金融与风险"})}
        ${physical?"":controls("history",[[12,"近一年"],[36,"近三年"],[0,"全部历史"]])}</div></div>
        <div class="rankGrid ${physical?"":"fiveRanks"}">${html}</div><p class="rnote">${physical?"库存按前五年同周或同月最低到最高值定位，超出区间时显示边界，至少三年。剩余产能仅历史参考月计算历史分位。":"按原始观测计算，综合风险按 Brent 观测日计算。分位排除当前值，同值计一半，至少 20 个历史样本。汽油周价更新间沿用上期，价差按 WTI 报价日计算。"}</p>`;
      bind(el,()=>ranks(a));
    }
    function render(a,rows){
      read(a);status(a);price(a);risk(a);riskDetails(a,rows);balance(a);ranks(a);
      const targets={spread_bw:["geo","study_geo_bw"],dxy:["macro","study_macro_dxy"],vol20:["other","study_other_rv"]};
      $("kpis").querySelectorAll("button").forEach(b=>b.onclick=()=>{
        const k=b.dataset.metric;
        let id="home_market";
        if(targets[k])return visit(...targets[k]);
        else if(k==="composite"){C.homeScope="all";C.homeRisk="trend";risk(a);id="homeDrivers"}
        else {C.homeOil=k;C.homePrice="spot";price(a)}
        $(id)?.scrollIntoView({block:"center"});
      });
    }
    return {render,read};
  })();
