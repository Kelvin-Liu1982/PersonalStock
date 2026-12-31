  // Read the shared score and retain native calendars for the market series.
  const macro=(()=>{
    const fmt=fmtNum, bp=v=>Math.round(v*100), windows=[5,20,60];
    const pct=(v,b)=>finite(v)&&finite(b)&&b!==0?(v/b-1)*100:null;
    const diff=(v,b)=>finite(v)&&finite(b)?v-b:null;
    const ids={dxy:"DTWEXBGS",dff:"DFF",dgs10:"DGS10"};
    function model(s=STATE){
      const end=s.dates.at(-1), source=s.macroNative||{}, a={end,source};
      for(const k in ids){
        a[k]=Object.entries(source[k]?.values||{}).filter(([d,v])=>d>=s.dates[0]&&d<=end&&finite(v))
          .sort(([x],[y])=>x.localeCompare(y)).map(([d,v])=>({d,v}));
      }
      a.score=s.dates.map((_,i)=>i).filter(i=>finite(s.dims.macro[i])).map(i=>({d:s.dates[i],v:s.dims.macro[i]}));
      a.dxy.forEach((r,i,rows)=>{
        for(const n of [1,...windows])r["p"+n]=pct(r.v,rows[i-n]?.v);
        r.alert=finite(r.p5)&&Math.abs(r.p5)>=CONST.alertDxy;
        const xs=rows.slice(Math.max(0,i+1-CONST.scoreWindow),i+1).map(t=>t.v);
        if(xs.length<CONST.scoreMinPeriods)return;
        r.avg=mean(xs);
        r.sd=Math.sqrt(mean(xs.map(x=>(x-r.avg)**2)));
        r.z=r.sd>=1e-10?(r.v-r.avg)/r.sd:0;

      });
      a.spread=a.dgs10.flatMap(({d,v})=>{
        const short=source.dff?.values?.[d];
        return finite(short)?[{d,v:bp(v-short),long:v,short}]:[];
      });
      a.spread.forEach((r,i,rows)=>{
        for(const n of windows){
          const b=rows[i-n];
          if(b)r["attr"+n]={long:bp(r.long-b.long),short:bp(b.short-r.short),net:r.v-b.v};
        }
        if(i)r.cross=(r.v<0)!==(rows[i-1].v<0);
      });
      a.score.forEach((r,i)=>{
        const prev=a.score[i-1];
        r.state=riskLevel(r.v)[0];
        if(prev){
          const cap=v=>v===100?"上限":v===0?"下限":"";
          r.event=[prev.state!==r.state?prev.state+" → "+r.state:"",
            cap(r.v)!==cap(prev.v)?(cap(r.v)?"触及"+cap(r.v):"离开"+cap(prev.v)):""].filter(Boolean).join(" · ");
        }
      });
      for(const rows of [a.dxy,a.dgs10,a.spread,a.score]){
        const values=rows.map(r=>r.v);
        rows.forEach((r,i)=>{
          for(const n of [20,60,252])r["ma"+n]=i+1<n?null:mean(values.slice(i+1-n,i+1));
          r.rank=i<60?null:rank(r.v,values.slice(Math.max(0,i-252),i));
          r.full=i<60?null:rank(r.v,values.slice(0,i));
        });
      }
      const db=corrStats.source(s);
      a.links={};
      for(const k of corrStats.factors){
        const {matched,points}=corrStats.pair(db,"brent",k,"daily");
        const byDate=new Map(points.map((p,i)=>[p.date,i]));
        a.links[k]=matched.map(d=>{
          const i=byDate.get(d),r={d,b:db.maps.brent.get(d),v:db.maps[k].get(d)};
          if(i!=null)Object.assign(r,points[i]);
          for(const n of periods)r["c"+n]=i==null||i<n-1?null:corrStats.estimate(points.slice(i+1-n,i+1),"daily","pearson",n).r;
          return r;
        });
      }
      return a;
    }
    function status(a,k){
      const row=a.source[k],last=a[k].at(-1);
      if(!last)return ids[k]+" 无原生观测";
      const age=(Date.parse(a.end)-Date.parse(last.d))/day;
      return ids[k]+" · "+(row.cached?"缓存 · ":"")+(row.source==="history"?"FRED 历史表":row.source||"已收录")+
        " · 最近成功 "+(row.success||"—")+" · "+a[k].length+" 期 · 截至 "+last.d+" · 距数据末日 "+age+" 天";
    }
    const notes={
      dxy:"美联储名义广义美元指数，2006 年 1 月＝100，与 ICE DXY 的货币篮子不同。美元走强可能抬升非美元买家的成本，油价也受供需影响。",
      rates:"DFF 为联邦基金有效利率，按自然日发布，可能在非议息日变动，区别于政策目标区间。DGS10 为 10 年期美国国债固定期限收益率。",
      spread:"同日 DGS10 减 DFF，1 bp 等于 0.01 个百分点。负值表示长端低于隔夜利率，不能据此断定降息或衰退。"
    };
    const periods=[20,60], blue=colors[0],teal=colors[1],gold=colors[2],red="#bf4242";
    const titles={score:"宏观压力评分",dxy:"美联储名义广义美元指数",rates:"美国长短端利率",spread:"10Y − DFF 利差",link:"宏观金融与 Brent 联动分析"};
    const modes={
      score:[["z","美元标准化偏离"],["log","评分变化记录"]],
      dxy:[["level","历史趋势"],["momentum","多周期动量"],["rank","历史分位"],["dev","均线与偏离"]],
      rates:[["level","长短端利率对照"],["dff","联邦基金有效利率"],["dgs10","10 年期美债收益率"],["change","利率变化"]],
      spread:[["level","历史趋势"],["attr","利差变化归因"],["rank","利差历史分位"]],
      link:[["level","趋势对照"],["relative","相对表现"]]
    };
    const names={dxy:"广义美元",dgs10:"10Y",dff:"DFF",spread:"10Y − DFF"};
    for(const k in modes)choices["macro_"+k]=modes[k][0][0];
    Object.assign(choices,{macroFactor:"dxy",macroMomentum:5,macroRate:5,macroAttr:5});
    const unit=k=>k==="dxy"?"点":k==="spread"?"bp":k==="score"?"分":"%";
    const num=(v,k)=>finite(v)?fmt(v,k==="spread"?0:k==="dxy"?4:2)+" "+unit(k):"—";
    const change=(rows,n,k)=>{
      const v=rows.at(-1)?.v,b=rows.at(-1-n)?.v;
      if(!finite(b))return "—";
      return k==="dxy"?delta(pct(v,b),2,"%"):k==="score"?delta(v-b,2," 分"):delta(k==="spread"?v-b:bp(v-b),0," bp");
    };
    /* __MACRO_SIGNALS__ */
    function overview(a){
      function tile(k,mode,title,rows,source,hint,big=true){
        const t=rows.at(-1),v=t?.v;
        const value=mode==="momentum"?delta(v,2,"%"):num(v,source);
        const mini=sparkline(rows.slice(-24).map(r=>r.v),blue);
        const move=mode==="momentum"?hint:change(rows,5,source)+" / 5 期";
        return `<button data-macro-jump="${k}" data-mode="${mode}"><span class="tileHead">${title} › <small>${big?hint:""}</small></span>
          <span class="tileValue"><strong>${value}</strong></span>
          ${big?`<span class="geoMini">${mini.replace("<svg ",'<svg preserveAspectRatio="none" ')}</span>`:""}
          <span class="tileChanges">${t?.d||"暂无观测"} <b>${move}</b></span>
          <small>${source==="spread"?"同日利率 · 评分输入":ids[source]+(a.source[source]?.cached?" · 缓存":"")+" · 原生观测"}</small></button>`;
      }
      const x=a.dxy.at(-1),s=a.spread.at(-1);
      return `<div class="card-hd"><h3><span class="dot" style="background:${gold}"></span>宏观金融 · 关键指标与综合研判</h3><small>主卡近 24 期 · 点击查看明细</small></div>
        ${scoreStrip("macro")}<div class="geoMain">
        ${tile("dxy","level","广义美元指数",a.dxy,"dxy",x?.alert?"触发预警":"2006 年 1 月＝100")}
        ${tile("rates","dgs10","10 年期美债收益率",a.dgs10,"dgs10","长端")}
        ${tile("rates","dff","联邦基金有效利率",a.dff,"dff","短端")}
        ${tile("spread","level","10Y − DFF",a.spread,"spread",s?s.v<0?"倒挂":s.v?"正利差":"持平":"—")}</div>
        <div class="supplyAux">
        ${tile("dxy","momentum","广义美元 20 期涨幅",a.dxy.map(r=>({d:r.d,v:r.p20})),"dxy","累计变化",false)}
</div>
        <div class="supplySteps"><b>评分口径</b><span>${scoreNote}${Object.keys(ids).filter(k=>a.source[k]?.cached).map(k=>ids[k]+" 沿用缓存").join(" · ")}</span>
</div>`;
    }
    function streak(rows,key){
      let n=0;
      for(let i=rows.length-1;i>=0&&key(rows[i])===key(rows.at(-1));i--)n++;
      return n+" 期";
    }
    const percentile=r=>finite(r.rank)?"P"+fmt(r.rank,1):"样本不足";
    function detail(a,k,mode,rows){
      const r=rows.at(-1),x=a.dxy.at(-1),f=choices.macroFactor;
      if(!r)return '<aside class="metricBox">暂无有效观测</aside>';
      const key=k==="rates"?mode==="dff"?"dff":mode==="dgs10"?"dgs10":"spread":k;
      const changes=windows.map(n=>[n+" 期变化",change(rows,n,key)]);
      let items=[],label=names[key]||"模型评分",value=num(r.v,key);
      if(k==="score"){
        items=[["压力等级",r.state+" · 连续 "+streak(rows,t=>t.state)],...changes.slice(0,2),
          ["近 252 期分位",percentile(r)],["综合风险贡献",num(r.v*DRIVER_WEIGHTS.macro,k)],
          ["美元偏离 · "+(x?.d||"—"),fmt(x?.z,2)+"σ"]];
      }else if(k==="dxy"){
        items=[["上期变化",change(rows,1,key)],...changes,["近一年分位",percentile(r)],["标准化偏离",fmt(r.z,2)+"σ"],
          ["5 期 ±"+CONST.alertDxy+"% 预警",!finite(r.p5)?"样本不足":r.alert?"已触发":"未触发"]];
      }else if(k==="link"){
        const base=rows.at(-21),usd=f==="dxy";
        const move=base?(usd?pct(r.v,base.v):f==="spread"?r.v-base.v:bp(r.v-base.v)):null;
        const oil=base?pct(r.b,base.b):null;
        label="最近 20 个共同观测期";
        value=!finite(move)||!finite(oil)?"样本不足":!move||!oil?"一方持平":move*oil>0?"同向变化":"反向变化";
        items=[[names[f],delta(move,usd?2:0,usd?"%":" bp")],["Brent",delta(oil,2,"%")],["比较起点",base?.d||"—"],["历史联动",a.signals.links[f].label]];
      }else if(k==="rates"&&key==="spread"){
        const n=mode==="change"?choices.macroRate:5;
        label="10Y / DFF · 共同观测日";
        value=num(r.long,"dgs10")+" / "+num(r.short,"dff");
        items=[["期限利差",num(r.v,"spread")],[n+" 期长端变化",delta(r["attr"+n]?.long,0," bp")],
          [n+" 期短端变化",delta(finite(r["attr"+n]?.short)?-r["attr"+n].short:null,0," bp")],
          [n+" 期利差变化",change(rows,n,"spread")]];
      }else if(key==="dff"){
        const i=rows.findLastIndex(t=>t.v!==r.v);
        items=[["最近变动日",i<0?"样本内未变":rows[i+1].d],["连续持平",streak(rows,t=>t.v)],
          ...[3,6,12].map(m=>{const b=rows.findLast(t=>t.d<=monthStart(r.d,m));return [m+" 个月变化",b?delta(bp(r.v-b.v),0," bp"):"—"]})];
      }else if(key==="dgs10"){
        const vs=rows.slice(-252).map(t=>t.v);
        items=[...changes,["近一年分位",percentile(r)],["近 252 期高点",num(Math.max(...vs),key)],["近 252 期低点",num(Math.min(...vs),key)]];
      }else{
        const n=k==="rates"&&mode==="change"?choices.macroRate:mode==="attr"?choices.macroAttr:5;
        const parts=r["attr"+n];
        items=[["10Y / DFF",num(r.long,"dgs10")+" / "+num(r.short,"dff")],...changes,["近一年分位",percentile(r)],
          [r.v<0?"连续倒挂":"连续非负",streak(rows,t=>t.v<0)],
          [n+" 期长端贡献",delta(parts?.long,0," bp")],[n+" 期短端贡献",delta(parts?.short,0," bp")]];
      }
      return `<aside class="metricBox"><header><small>截至 ${r.d}</small><small>${label}</small></header>
        <strong>${value}</strong><dl>${items.map(([name,v])=>`<div><dt>${name}</dt><dd>${v}</dd></div>`).join("")}</dl>${k==="link"?`<section class="geoReading"><b>${names[f]}与油价</b><p>${rows.length>20?"方向对照仅描述同期变化，单一因素不能解释油价。":"共同观测不足，暂不判断。"}</p></section>`:signals.detail(a,k)}${k==="link"?'<button class="corrRoute" id="openCorrelation">查看完整关联性分析 →</button>':""}</aside>`;
    }
    const scoreNote="美元水平与动量占 40%，十年期收益率变化占 25%，政策利率变化占 20%，长短端利差变化占 15%。";
    const linkNote="按 Brent 与选中指标的共同原生日期配对。相邻共同日期之间取 Brent、美元涨跌幅（%）或利率、利差变化（bp）。按变化终点筛选区间，剔除跨缺失交易日变化，滚动窗口使用起点前历史。少于 20 组、宏观变化非零不足 3 组或任一序列恒定时不估计。相关性不代表因果。";
    function log(rows,a){
      const usd=new Map(a.dxy.map(r=>[r.d,r]));
      const events=rows.filter(t=>t.event||usd.get(t.d)?.alert);
      return `<div class="geoTable"><table><thead><tr><th>模型日期</th><th>评分</th><th>等级变化与边界</th><th>美元 5 期预警</th></tr></thead>
        <tbody>${events.reverse().map(t=>{const x=usd.get(t.d);return `<tr><td>${t.d}</td><td>${fmt(t.v,2)}</td><td>${t.event||"—"}</td><td>${x?.alert?delta(x.p5,2,"%"):"—"}</td></tr>`}).join("")||'<tr><td colspan="4">区间内无等级切换、边界变化或预警</td></tr>'}</tbody></table></div>`;
    }
    choices.rateView="rates";
    const rateTabs=[["rates","长短端利率"],["spread","10Y − DFF 利差"]];
    function draw(a,k){
      const rates=k==="rates"||k==="spread";
      if(rates){
        choices.rateView=k;
        chart(k==="rates"?"macro_spread":"macro_rates",null);
      }
      const id="macro_"+k,el=$(rates?"study_macro_rates":"study_"+id),m=choices[id],f=choices.macroFactor;
      const key=k==="rates"?["dff","dgs10"].includes(m)?m:"spread":k==="score"&&m==="z"?"dxy":k;
      const series=k==="link"?a.links[f]:a[key];
      const start=windowDates()[0],rows=series.filter(r=>r.d>=start),first=rows[0];
      const sets=[],labels=rows.map(r=>r.d),axis=text=>({title:{display:true,text}});
      let y=axis(unit(key)),right,caption="",extra="";
      const add=(label,get,color=blue,opts={})=>sets.push({label,data:rows.map(r=>get(r)??null),pointRadius:0,
        pointHoverRadius:4,borderColor:color,backgroundColor:color,borderWidth:2,fill:false,tension:0,...opts});
      const dash={borderDash:[5,4],borderWidth:1.3};
      const zero={beginAtZero:true,grid:{color:c=>c.tick?.value===0?"#71869e":"#eef2f7"}};
      const fixed={min:0,max:100};
      const bars={type:"bar",borderWidth:0,maxBarThickness:14};
      const select=key=>controls(key,windows.map(n=>[n,n+" 期"]));
      const trend=label=>{
        add(label,r=>r.v);
        add("MA20",r=>r.ma20,teal);
        add("MA60",r=>r.ma60,gold);
      };
      if(m==="rank"){
        y={...axis("分位（%）"),...fixed};
        add("近一年",r=>r.rank);
        add("全部历史",r=>r.full,teal);
        caption="与当期之前最近 252 期或全部可用观测比较，至少 60 期。相同值按中间排名处理。";
      }else if(k==="score"){
        if(m==="z"){
          y=axis("指数点");
          add("广义美元",r=>r.v);
          add("滚动均值",r=>r.avg,teal);
          for(const n of [1,2,3])for(const sign of [1,-1])add((sign>0?"+":"−")+n+"σ",r=>finite(r.sd)?r.avg+n*sign*r.sd:null,["", "#75aabe",gold,red][n],dash);
          caption="原生美元水平与滚动均值、标准差带对照，评分达到边界后仍可观察美元偏离程度。";
        }else caption="按日期倒序列出模型等级变化、进入或离开上下限，以及原生美元 5 期涨跌幅达到 ±"+CONST.alertDxy+"% 的观测日。";
      }else if(k==="dxy"){
        if(m==="level")trend(names.dxy);
        else if(m==="momentum"){
          const n=choices.macroMomentum;
          extra=select("macroMomentum");
          y={...axis("涨跌幅（%）"),...zero};
          add(n+" 期涨跌幅",r=>r["p"+n],blue,{...bars,backgroundColor:rows.map(r=>r["p"+n]<0?gold:teal)});
          if(n===5)for(const sign of [1,-1])add(delta(sign*CONST.alertDxy,0,"%"),()=>sign*CONST.alertDxy,red,dash);
          caption="绿色为上涨，橙色为下跌。仅 5 期变化设置预警线。";
        }else{
          y={...axis("偏离（%）"),...zero};
          [20,60,252].forEach((n,i)=>add("相对 MA"+n,r=>pct(r.v,r["ma"+n]),colors[i]));
          caption="指数相对各期简单移动均线的百分比偏离，正值代表高于均线。";
        }
      }else if(k==="rates"){
        y=axis("利率（%）");
        if(m==="level"){
          add("DFF",r=>r.short,teal,{stepped:"before"});
          add("10Y",r=>r.long,blue,{fill:{target:0,above:"#225dcc18",below:"#bf424220"}});
          caption="只比较两条利率均有观测的日期。蓝色区域为长端高于短端，红色区域为倒挂。";
        }else if(m==="dff"){
          add("DFF",r=>r.v,teal,{stepped:"before"});
          caption=notes.rates.split("。")[0]+"。";
        }else if(m==="dgs10")trend("10Y");
        else{
          const n=choices.macroRate;
          extra=select("macroRate");y={...axis("变化（bp）"),...zero};
          add("10Y 变化",r=>r["attr"+n]?.long,blue,bars);
          add("DFF 变化",r=>r["attr"+n]?-r["attr"+n].short:null,teal,bars);
          caption="以共同观测日为基准，两条柱分别表示长短端各自的变化。";
        }
      }else if(k==="spread"){
        y={...axis("bp"),...zero};
        if(m==="level"){
          add("10Y − DFF",r=>r.v,teal,{fill:{target:"origin",above:"#00877e20",below:"#bf42422a"},
            segment:{borderColor:c=>c.p1.parsed.y<0?red:teal},pointRadius:rows.map(t=>t.cross?4:0)});
          caption="圆点表示穿越零线。"+notes.spread;
        }else{
          const n=choices.macroAttr;
          extra=select("macroAttr");
          add("长端贡献",r=>r["attr"+n]?.long,blue,bars);
          add("短端贡献",r=>r["attr"+n]?.short,gold,bars);
          add("利差变化",r=>r["attr"+n]?.net,teal);
          caption="利差变化 ＝ 10Y 变化 − DFF 变化。短端贡献取 DFF 变化的相反数。";
        }
      }else{
        extra=controls("macroFactor",Object.entries(names));
        const name=names[f],usd=f==="dxy";
        if(m==="relative"){
          y={...axis(name+(usd?"（%）":"（bp）")),...zero};
          if(!usd)right={...axis("Brent（%）"),...zero};
          add(name,r=>usd?pct(r.v,first.v):f==="spread"?r.v-first.v:bp(r.v-first.v));
          add("Brent",r=>pct(r.b,first.b),gold,{yAxisID:usd?"y":"y1"});
          caption="以区间首个共同日期为基准。Brent 和美元展示累计涨跌幅，利率和利差展示累计基点变化。";
        }else{
          y=axis(name+"（"+unit(f)+"）");right=axis("Brent（美元/桶）");
          add(name+" · 左轴",r=>r.v);
          add("Brent · 右轴",r=>r.b,gold,{yAxisID:"y1"});
          caption="双轴仅对照水平走势。相关性使用日度变化，完整统计可从右侧进入。";
        }
      }
      const sources=k==="score"||k==="dxy"?["dxy"]:k==="link"&&f!=="spread"?[f]:["dff","dgs10"];
      const rules={score:scoreNote,dxy:notes.dxy,rates:notes.rates,spread:notes.spread,link:linkNote}[k];
      const scope=rows.length?first.d+" 至 "+labels.at(-1)+" · "+rows.length+" 期":"区间暂无观测";
      const empty=!rows.length||!sets.some(t=>t.data.some(v=>finite(v)||finite(v?.y)));
      chart(id,null);
      el.innerHTML=`<div class="card-hd"><h3>${rates?"美国利率与期限利差分析":titles[k]} <small>${scope}</small></h3>
        ${rates?controls("rateView",rateTabs):`<small>${k==="score"?"计入综合风险":k==="dxy"?"DTWEXBGS · 评分输入":"联动观察"}</small>`}</div>
        <div class="weeklyControls">${controls(id,modes[k])}${extra}</div>
        <div class="seasonLayout"><div><div class="rplot">${m==="log"?log(rows,a):empty?"<p class='rnote'>所选区间有效变化不足，暂不绘制。</p>":`<canvas id="${id}"></canvas>`}</div></div>
        ${detail(a,k,m,k==="score"?a.score:series)}</div>
        <p class="rnote">${caption||notes.dxy}</p>
        <details class="signalRules"><summary>数据来源与口径</summary><p>${rules}<br>${sources.map(t=>status(a,t)).join("<br>")}${k==="link"?"<br>Brent · 看板原油现货价格，仅使用有效观测。":""}</p></details>`;
      bind(el,()=>draw(a,rates?choices.rateView:k));
      if(k==="link")el.querySelector("#openCorrelation")?.addEventListener("click",()=>corrPage.open(f));
      if(empty)return;
      const scales={y,x:{grid:{display:false},ticks:xTime(9,labels)}};
      if(right)scales.y1={...right,position:"right",grid:{display:false}};
      chart(id,{type:"line",data:{labels,datasets:sets},
        options:{animation:false,maintainAspectRatio:false,
        interaction:{intersect:false,mode:"index"},scales,plugins:{
          legend:{labels:{boxWidth:14,boxHeight:3}},
          tooltip:{callbacks:
            {label:c=>c.dataset.label+"  "+fmt(c.parsed.y,k==="link"||k==="dxy"?4:2)}}}}});
    }
    function render(){
      const a=analysis.macroView(STATE),root=$("p_macro");
      const groups=[["美元与宏观压力","结合美元水平、动量、利率和利差衡量金融条件。",["dxy"]],
        ["利率与利差","比较隔夜资金价格与长端收益率，拆分利差变化来源。",["rates"]],
        ["油价联动","以共同观测日为准，检验不同时间窗口的变化关系。",["link"]]];
      root.innerHTML=`<section class="card study" id="dk_macro">${overview(a)}${signals.summary(a)}</section>`+
        groups.map(([title,desc,keys])=>`<div class="subgroup"><div class="subhead"><span class="subnum">${title}</span>
        <span class="subdesc">${desc}</span></div>${keys.map(k=>`<section class="card study geoStudy macroStudy" id="study_macro_${k}"></section>`).join("")}</div>`).join("");
      for(const k of ["dxy",choices.rateView,"link"])draw(a,k);
      root.querySelectorAll("[data-macro-jump]").forEach(b=>b.onclick=()=>{
        const {macroJump:k,mode}=b.dataset;

        if(mode==="momentum")choices.macroMomentum=20;
        choices["macro_"+k]=mode;
        draw(a,k);$("study_macro_"+(k==="spread"?"rates":k)).scrollIntoView({block:"center"});
      });
    }
    return {model,render,signals,diagnostics:()=>draw(analysis.macroView(STATE),"score")};
  })();
