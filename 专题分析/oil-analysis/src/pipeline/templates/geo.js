  // Read-only market observations. Never replace the inputs of the five risk dimensions.
  const geo=(()=>{
    const names={score:"地缘风险评分",ovx:"OVX 原油隐含波动率指数",bw:"Brent–WTI 原油现货价差",
      term:"Brent 近月－约 12 个月远月价差",cot:"NYMEX Brent 管理基金净持仓"};
    const units={score:"分",ovx:"点",bw:"美元/桶",term:"美元/桶",cot:"手"};
    const digits=k=>k==="cot"?0:2;
    const fmt=(x,k)=>finite(x)?fmtNum(x,digits(k)):"—";
    const structure=v=>!finite(v)?"暂无观测":v===0?"平坦":v>0?"近端升水":"近端贴水";
    const factors={ovx:"OVX",bw:"现货价差",term:"期限结构",premiumChange:"波动变化"};
    const totalParts=x=>fmt(Object.keys(factors).reduce((sum,k)=>sum+(x[k]??0),0));
    const reasons=r=>Object.keys(factors).filter(k=>r.prev&&r.parts[k]!==r.prev[k])
      .map(k=>factors[k]+" "+fmt(r.prev[k])+" → "+fmt(r.parts[k])).join(" · ");
    function model(s=STATE){
      const end=s.kpis.latest_date,obs=s.geoObservations||{},cot=s.brentCotMeta||{},term=s.brentTermMeta||{};
      const indices=new Map(s.dates.map((d,i)=>[d,i]));
      const select=(days,read)=>[...(days||[])].sort().filter(d=>d<=end).map(d=>({d,...read(d,indices.get(d))})).filter(r=>finite(r.v));
      const ovx=select(obs.ovx,(_,i)=>({v:s.ovx?.[i],brent:s.brent[i],vol:s.vol20[i]}));
      const bw=select(obs.spot,(_,i)=>({v:s.spread_bw[i],brent:s.brent[i],wti:s.wti[i]}));
      const positions=select(Object.keys(cot.records||{}),d=>({v:cot.records[d].net,...cot.records[d]}));
      const curve=select(Object.keys(term.records||{}),(d,i)=>({v:s.brentTerm?.[i],...term.records[d]}));
      const scoreDays=obs.brent?.length?obs.brent.map(d=>indices.get(d)):s.sessions.brent;
      const partsAt=i=>({...s.geoParts[i],bw:s.geoParts[i].basis});
      const score=scoreDays.filter(i=>s.dates[i]<=end&&finite(s.dims?.geo?.[i])&&s.geoParts?.[i]).map((i,j,ix)=>({
        d:s.dates[i],v:s.dims.geo[i],parts:partsAt(i),prev:j?partsAt(ix[j-1]):null}));
      const latest=score.at(-1)?.d===end?score.at(-1):null;
      const series={score,ovx,bw,cot:positions,term:curve};
      const status=k=>{
        const r=series[k].at(-1);
        if(!r||!finite(r.v))return k==="cot"&&cot.error?"CFTC · "+cot.error:k==="term"&&term.error?"合约取数失败":"缺少有效观测";
        if(k==="score")return "地缘维度 · 权重 20%";
        const age=(Date.parse(end)-Date.parse(r.d))/day;
        return [k==="cot"&&cot.fallback?"回退 · "+cot.error:"",age>(k==="cot"?14:5)?"已过期":r.d<end?"距行情 "+age+" 天":"同日观测",
          s!==SNAPSHOT&&k!=="bw"?"快照":""].filter(Boolean).join(" · ");
      };
      const notes={
        score:"OVX 水平 35%、现货价差 25%、期限结构 25%、OVX 变化 15%。可用权重达到 50% 时按可用项重新分配权重。",
        ovx:"Yahoo Finance ^OVX · USO 期权隐含的未来约 30 天波动预期，不直接表示油价方向或冲突原因。",
        bw:"EIA 日度现货 · Brent 减 WTI，仅展示两地同日观测。价差也受运输、库存及区域供需影响。",
        cot:"CFTC 期货分类报告 · NYMEX Brent Last Day 06765T，Managed Money 多头减空头。横轴为持仓统计日，源表未提供逐期发布日期。未计分。",
        term:"Yahoo Finance · BZ=F 连续近月减行情月后第 12 个月合约。缺约时允许前后一个月替代，连续代码不披露逐日近月合约。"
      };
      const issues=[];
      for(const k of ["ovx","bw","term"]){
        const r=series[k].at(-1);
        if(!finite(r?.v))issues.push(factors[k]+"缺少原生观测");
        else if(r.d<latest?.d)issues.push(factors[k]+"沿用较早观测 "+r.d);
      }
      if(s.meta?.calendarApprox)issues.push("使用近似交易日历，图表按可核验的观测日展示");
      return {series,end,status,issues,notes,latest,term};
    }
    const keys=["ovx","bw","term","cot"];
    const range=rows=>rows.filter(r=>r.d>=windowDates()[0]);
    function plot(id,k,rows,sets,opts={}){
      const labels=rows.map(r=>r.d),score=k==="score"&&!opts.custom;
      const datasets=sets.map(({name,data,color=colors[0],...style})=>({
        label:name,data,borderWidth:2.2,borderColor:color,backgroundColor:color,pointRadius:labels.length<=1?4:labels.length<=18?2:0,
        fill:false,stepped:score?"before":false,tension:0,spanGaps:false,...style}));
      chart(id,{type:"line",data:{labels,datasets},plugins:[],options:{
        responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
        plugins:{legend:{display:sets.length>1,labels:{boxWidth:12}},tooltip:{callbacks:{
          label:c=>c.dataset.label+"　"+fmtNum(c.raw,opts.precision??digits(k))+" "+(c.dataset.unit??opts.unit??units[k]),
          afterBody:items=>{
            const r=rows[items[0].dataIndex];
            if(k==="score")return Object.keys(factors).map(k=>factors[k]+" "+fmt(r.parts[k])+" 分");
            if(k==="term")return "BZ=F − "+r.contract+(r.substitute?"（替代 "+r.target+"）":"");
            return "";
          }}}},scales:{x:{ticks:xTime(9,labels),grid:{display:false}},y:score?{min:0,max:100,ticks:{stepSize:20}}:
          {title:{display:true,text:opts.unit??units[k]},ticks:{maxTicksLimit:8}},...opts.scales}
      }});
    }
    const modes={
      score:[["parts","评分分项拆解"],["log","评分变化记录"]],
      ovx:[["level","历史趋势"],["rank","历史分位"],["oil","OVX 与 Brent"],["vol","隐含与实际波动率"]],
      bw:[["level","历史趋势"],["prices","价格构成"],["annual","季节性分析"],["rank","历史分位"]],
      term:[["level","历史趋势"],["ratio","期限结构强度"],["rank","历史分位"]],
      cot:[["level","净持仓趋势"],["legs","多空持仓拆解"],["change","周变化"],["rank","历史分位"]]
    };
    choices.geo_score="parts";
    for(const k of keys)choices["geo_"+k]="level";
    const level=v=>riskLevel(v)[0];
    const change=(rows,n=1)=>difference(rows.at(-1)?.v,rows.at(-1-n)?.v);
    const percent=v=>finite(v)?fmtNum(v,1)+"%":"—";
    const deltaText=(v,k)=>finite(v)?delta(Number(v.toFixed(digits(k))),digits(k)):"—";
    function percentile(rows,j,months=12){
      const r=rows[j];
      if(!r)return null;
      const start=monthStart(r.d,months);
      // Require coverage of the window, with a tolerance for market closures.
      if(Date.parse(rows[0].d)>Date.parse(start)+8*day)return null;
      const sample=rows.slice(0,j+1).filter(p=>p.d>start);
      return sample.length<30?null:rank(r.v,sample.map(p=>p.v));
    }
    function runLength(rows,classify){
      let n=0;
      for(let i=rows.length-1;i>=0&&classify(rows[i].v)===classify(rows.at(-1).v);i--)n++;
      return n;
    }
    const lastEvent=rows=>rows.findLast(r=>reasons(r));
    /* __GEO_SIGNALS__ */
    function overview(a){
      const main=["ovx","bw","term","cot"];
      const tile=k=>{
        const rows=a.series[k],r=rows.at(-1),value=fmt(r?.v,k);
        const contribution=k in factors?"贡献 "+fmt(a.latest?.parts[k]):k==="term"?structure(r?.v):"";
        return `<button data-geo-jump="${k}"><span class="tileHead">${names[k]} › <small>${contribution}</small></span>
          <span class="tileValue"><strong>${value}</strong> ${units[k]}</span>
          <span class="geoMini">${sparkline(rows.slice(-24).map(r=>r.v),colors[0]).replace("<svg ",'<svg preserveAspectRatio="none" ')}</span>
          <span class="tileChanges">${r?.d||"暂无记录"} <b>${ "较上期 "+deltaText(change(rows),k)}</b></span>
          <small>${a.status(k)}</small></button>`;
      };
      return `<div class="card-hd"><h3><span class="dot" style="background:#dc2626"></span>地缘政治 · 关键指标与综合研判</h3>
        <small>主卡近 24 期 · 点击查看明细</small></div>
        ${scoreStrip("geo")}<div class="geoMain">${main.map(tile).join("")}</div>
        <button class="riskLink" data-geo-jump="spare">供应缓冲与远期产能见供给侧 →</button>
        ${signals.summary(a)}
        ${a.issues.length?`<p class="rnote">${a.issues.join("。")}。</p>`:""}`;
    }
    function detail(a,k){
      const rows=a.series[k],r=rows.at(-1);
      if(!r)return "";
      const n=rows.length-1,items=[],add=(label,x)=>items.push([label,x]);
      const move=(label,j)=>add(label,deltaText(change(rows,j),k));
      if(k==="score"){
        add("当前等级",level(r.v)+" · "+runLength(rows,level)+" 个交易日");
        move("较前一交易日",1);move("近 5 日 / 分",5);move("近 20 日 / 分",20);
        for(const key of Object.keys(factors))add(factors[key]+"贡献",fmt(r.parts[key])+" 分");
        const event=lastEvent(rows);
        if(event)add(event.d,reasons(event));
        add("综合风险贡献",fmtNum(r.v*DRIVER_WEIGHTS.geo,2)+" 分");
      }else{
        if(k==="cot"){
          add("管理基金多头",fmt(r.long,k)+" 手");add("管理基金空头",fmt(r.short,k)+" 手");
          move("较上期 / 手",1);move("较前 4 期 / 手",4);
        }else{
          move("较上次观测",1);move("近 5 个观测日",5);move("近 20 个观测日",20);
        }
        if(k==="ovx"||k==="bw"){
          add("评分贡献",fmt(a.latest?.parts[k])+" 分");
          const next=k==="bw"?CONST.spreadHigh:r.v<CONST.ovxMid?CONST.ovxMid:CONST.ovxHigh;
          add("距 "+next+" 参考线",r.v>next?"已超过":fmt(next-r.v,k)+" "+units[k]);
        }
        if(k==="bw"){
          const p=rows.at(-6);
          add("Brent / WTI",fmt(r.brent,k)+" / "+fmt(r.wti,k));
          add("5 日变动 · Brent / WTI",deltaText(difference(r.brent,p?.brent),k)+" / "+deltaText(difference(r.wti,p?.wti),k));
        }
        if(k==="term"){
          add("期限结构",structure(r.v)+" · "+runLength(rows,structure)+" 个观测日");
          add("近月 / 远月",fmt(r.front,k)+" / "+fmt(r.far,k));
          add("合约","BZ=F / "+r.contract);
          add("目标远月",r.substitute?r.target+" · 已替代":"原月合约");
          add("相对价差",percent(r.front>0?100*r.v/r.front:null));
        }
        add("近一年分位",percent(percentile(rows,n)));
        if(k==="ovx")add("近三年分位",percentile(rows,n,36)==null?"样本不足":percent(percentile(rows,n,36)));
        if(!finite(percentile(rows,n)))add("覆盖期分位",percent(rows.length>=30?rank(r.v,rows.map(p=>p.v)):null));
      }
      return `<aside class="metricBox"><header><small>${k==="cot"?"统计日":"截至"} ${r.d}</small><small>${a.status(k)}</small></header>
        <strong>${fmt(r.v,k)} <small>${k==="score"?"/ 100":units[k]}</small></strong>
        <dl>${items.map(([label,val])=>`<div><dt>${label}</dt><dd>${val}</dd></div>`).join("")}</dl>${signals.detail(a,k)}</aside>`;
    }
    function changes(el,rows){
      const events=rows.filter(reasons).reverse();
      el.innerHTML=events.length?`<div class="geoTable"><table><thead><tr><th>日期</th><th>评分变化</th><th>触发分项</th></tr></thead>
        <tbody>${events.map(r=>`<tr><td>${r.d}</td><td>${totalParts(r.prev)} → ${fmt(r.v)}</td><td>${reasons(r)}</td></tr>`).join("")}</tbody></table></div>`:'<p class="rnote">本区间没有分项变化。</p>';
    }
    function annual(id,rows){
      const years=[...new Set(rows.map(r=>r.d.slice(0,4)))];
      const stamps=Array.from({length:366},(_,i)=>({d:iso(Date.UTC(2024,0,1)+i*day).slice(5)}));
      const lookup=new Map(rows.map(r=>[r.d,r.v]));
      plot(id,"bw",stamps,years.map((y,i)=>({name:y+" 年",color:prodColors[i%prodColors.length],spanGaps:6,
        data:stamps.map(r=>lookup.get(y+"-"+r.d)??null)})),{scales:{x:{grid:{display:false},ticks:{autoSkip:false,callback:i=>stamps[i].d.endsWith("-01")?Number(stamps[i].d.slice(0,2))+"月":""}}}});
    }
    function draw(a,k){
      const id="geo_"+k,mode=choices[id],el=$("study_"+id),all=a.series[k];
      chart(id,null);
      let rows=mode==="annual"?all:range(all);
      let sets=[],options={},caption="";
      const add=(name,fn,style={})=>sets.push({name,data:rows.map(fn),color:prodColors[sets.length],...style});
      const threshold=(v,color)=>add(v+" "+units[k],()=>v,{color,borderWidth:1.2,borderDash:[5,4],pointRadius:0});
      const base=()=>add(names[k],r=>r.v);
      if(mode==="parts"){
        for(const key of Object.keys(factors))add(factors[key],r=>r.parts[key],{type:"bar",borderWidth:0,maxBarThickness:32});
        options={custom:true,scales:{x:{stacked:true,offset:true,ticks:xTime(9,rows.map(r=>r.d)),grid:{display:false}},
          y:{stacked:true,min:0,max:100,ticks:{stepSize:20}}}};
      }else if(mode==="rank"){
        const offset=all.length-rows.length;
        add("滚动分位",(_,i)=>{
          const end=i+offset,start=monthStart(all[end].d,12);
          const sample=all.slice(0,end+1).filter(r=>r.d>start);
          return sample.length>=30?rank(all[end].v,sample.map(r=>r.v)):null;
        });
        options={unit:"%",precision:1,scales:{y:{min:0,max:100,ticks:{callback:v=>v+"%"}}}};
        caption="滚动回看最多一年，初期按已有样本计算，至少 30 个观测。右侧一年及三年分位要求覆盖对应周期。";
      }else if(mode==="oil"||mode==="vol"){
        const oil=mode==="oil",brentDays=new Set(STATE.geoObservations?.brent||[]);
        rows=rows.filter(r=>brentDays.has(r.d)&&finite(oil?r.brent:r.vol));
        base();
        add(oil?"Brent 现货（右轴）":"Brent 20 日实际波动率（右轴）",r=>oil?r.brent:r.vol,{yAxisID:"y1",unit:oil?"美元/桶":"%"});
        options.scales={y1:{position:"right",title:{display:true,text:oil?"美元/桶":"%"},grid:{display:false}}};
        caption=oil?"仅展示有现货和 OVX 观测的共同日期。":"USO 约 30 天隐含波动与 Brent 20 日年化实际波动的标的及期限不同，仅作对照。";
      }else if(mode==="prices"){
        add("Brent 现货",r=>r.brent);add("WTI 现货",r=>r.wti);
        caption="同日变动归因　价差变化 = Brent 变化 − WTI 变化。";
      }else if(mode==="ratio"||k==="term"&&mode==="level"){
        const ratio=mode==="ratio";
        add(ratio?"近远月价差 / 近月":"近月减远月",r=>ratio?(r.front>0?100*r.v/r.front:null):r.v,
          {fill:{target:"origin",above:"#dc544c25",below:"#225dcc24"},segment:{borderColor:c=>c.p1.parsed.y<0?colors[0]:"#c64440"}});
        options={unit:ratio?"%":units[k],scales:{y:{beginAtZero:true,grid:{color:c=>c.tick?.value===0?"#52677d":"#eef2f7"},title:{display:true,text:ratio?"%":units[k]}}}};
        caption="零轴以上为近端升水，以下为近端贴水。"+(ratio?"强度 =（近月 − 远月）÷ 近月 × 100%。":"")+
          "所选区间含 "+rows.filter(r=>r.substitute).length+" 个替代合约观测日。";
      }else if(mode==="legs"){
        add("管理基金多头",r=>r.long);add("管理基金空头",r=>r.short);
      }else if(mode==="change"){
        const values=new Map(all.map(r=>[r.d,r.v]));
        add("净持仓周变化",r=>difference(r.v,values.get(iso(Date.parse(r.d)-7*day))),
          {type:"bar",borderWidth:0,maxBarThickness:28,backgroundColor:c=>c.raw<0?colors[1]:"#d9655a"});
        caption="仅比较相隔 7 天的统计日，缺周或非标准间隔留空。右侧较上期按相邻报告计算。";
      }else if(mode==="annual"){
        caption="按月日对齐全部可用年份，独立于顶部区间。样本不足五年，仅作分年度对照。";
      }else{
        base();
        if(k==="ovx"){threshold(CONST.ovxMid,colors[2]);threshold(CONST.ovxHigh,"#c64440");}
        if(k==="bw"){threshold(0,"#8493a6");threshold(CONST.spreadHigh,"#c64440");}
      }
      const empty=!rows.length||(!["log","annual"].includes(mode)&&!sets.some(s=>s.data.some(finite)));
      const coverage=rows.length?rows[0].d+" 至 "+rows.at(-1).d+" · "+rows.length+(k==="cot"?" 期":" 个观测日"):a.status(k);
      el.innerHTML=`<div class="card-hd"><h3>${names[k]} <small>${mode==="parts"?"分":options.unit??units[k]} · ${coverage}</small></h3></div>
        <div class="weeklyControls">${controls(id,modes[k])}<small>${k==="score"?"计入综合风险":k in factors?"评分分项":"辅助观测 · 不计分"}</small></div>
        <div class="seasonLayout"><div><div class="rplot">${empty?"<p class='rnote'>所选区间暂无有效样本。</p>":mode==="log"?"":`<canvas id="${id}"></canvas>`}</div></div>${detail(a,k)}</div>
        ${caption?`<p class="rnote">${caption}</p>`:""}
        <details class="signalRules"><summary>数据来源与口径</summary><p>${a.notes[k]}${k==="term"&&a.term.contracts?` 本次请求 ${a.term.contracts} 个远月合约，未取到 ${a.term.missing} 个。`:""}</p></details>`;
      el.classList.toggle("geoEmpty",empty);
      bind(el,()=>draw(a,k));
      if(empty)return;
      if(mode==="log")changes(el.querySelector(".rplot"),rows);
      else if(mode==="annual")annual(id,rows);
      else plot(id,k,rows,sets,options);
    }
    function render(){
      const a=analysis.geoView(STATE),root=$("p_geo");
      const groups=[
        ["市场风险定价","观察隐含波动与区域现货价差，两者都可能受地缘以外的因素影响。",["ovx","bw"]],
        ["实物市场紧张程度","用近远月价差观察不同交付月份的相对定价。",["term"]],
        ["资金与投机情绪","按 CFTC 持仓统计日展示 NYMEX Brent Last Day 管理基金头寸。",["cot"]]];
      root.innerHTML=`<section class="card study" id="dk_geo">${overview(a)}</section>`+
        groups.map(([title,desc,items])=>`<div class="subgroup"><div class="subhead"><span class="subnum">${title}</span>
          <span class="subdesc">${desc}</span></div>${items.map(k=>`<section class="card study geoStudy" id="study_geo_${k}"></section>`).join("")}</div>`).join("");
      keys.forEach(k=>draw(a,k));
      root.querySelectorAll("[data-geo-jump]").forEach(b=>b.onclick=()=>{
        const k=b.dataset.geoJump;
        if(k==="spare"){
          return visit("supply","sparecap");
        }
        choices["geo_"+k]="level";draw(a,k);$("study_geo_"+k).scrollIntoView({block:"center"});
      });
    }
    return {model,structure,render,percentile,signals,diagnostics:()=>draw(analysis.geoView(STATE),"score")};
  })();
