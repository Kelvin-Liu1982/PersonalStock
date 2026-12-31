  // The archived model and actual price observations have different calendars.
  const other=(()=>{
    const {jumpWindow:w,jumpThreshold:j,alertRet:alert,alertRetHigh:extreme,alertVol:high}=CONST;
    const red="#c24141",green="#00816b",purple="#7952cc",gold="#c27b21",blue=colors[0];
    const fmt=fmtNum,pc=v=>delta(v,2,"%"),vol=v=>finite(v)?fmt(v,2)+"%":"—";
    const ratio=(v,b)=>finite(v)&&finite(b)&&b!==0?(v/b-1)*100:null;
    function level(v){
      if(!finite(v))return null;
      const x=Math.abs(v);
      return x>=extreme-1e-10?3:x>=alert-1e-10?2:x>j+1e-10?1:0;
    }
    const kind=t=>!t?.level?"—":["","普通","预警","极端"][t.level]+(t.ret>0?"上涨":"下跌");
    const sd=(xs,m=mean(xs))=>Math.sqrt(mean(xs.map(x=>(x-m)**2)));
    function stats(rows){
      const valid=rows.filter(t=>finite(t.ret)),events=valid.filter(t=>t.level);
      const up=events.filter(t=>t.ret>0).length;
      let peak=null,run=0,longest=0;
      for(const t of rows){
        if(finite(t.ret)&&(!peak||Math.abs(t.ret)>Math.abs(peak.ret)))peak={d:t.d,ret:t.ret};
        run=t.level?run+1:0;longest=Math.max(longest,run);
      }
      return {n:valid.length,count:events.length,up,down:events.length-up,
        extreme:events.filter(t=>t.level===3).length,alerts:events.filter(t=>t.level>=2).length,
        freq:valid.length?100*events.length/valid.length:null,avg:mean(events.map(t=>Math.abs(t.ret))),peak,longest};
    }
    function model(s=STATE){
      const end=s.kpis.latest_date||s.dates.at(-1);
      const native=s.geoObservations?.brent??s.meta?.observations?.brent;
      const calendar=new Set(native??(s.meta?.calendarApprox?[]:s.sessions.brent.map(i=>s.dates[i])));
      const scores=[],rows=[];
      for(const [i,d] of s.dates.entries()){
        if(d>end)break;
        if(!calendar.has(d)||[0,6].includes(new Date(d).getUTCDay()))continue;
        const p=s.brent[i]>0&&finite(s.brent[i])?s.brent[i]:null;
        const prev=rows.at(-1),ret=ratio(p,prev?.p);
        const t={d,p,ret,level:level(ret),i:rows.length};
        rows.push(t);
        const win=rows.slice(-w),xs=win.map(r=>r.ret).filter(finite);
        t.n=xs.length;

        if(xs.length===w){
          const st=stats(win);
          Object.assign(t,st);
          const v=s.dims?.other?.[i],prior=scores.at(-1);
          if(finite(v))scores.push({d,v,count:t.count,added:t.level>0,removed:!!rows.at(-w-1)?.level,
            change:prior?v-prior.v:null});
          t.rv20=sd(xs)*Math.sqrt(CONST.annualizePeriods);
          t.hot=t.rv20>=high?(prev?.hot||0)+1:0;
        }
      }
      // All rolling windows are computed before the visible date range is applied.
      const history={count:[],rv20:[]};
      for(const [i,t] of rows.entries()){
        const pre=rows.slice(Math.max(0,i-w),i).map(x=>x.ret);
        if(pre.length===w&&pre.every(finite)&&finite(t.ret)){
          const m=mean(pre),sigma=sd(pre,m);
          if(sigma>1e-10)t.z=(t.ret-m)/sigma;
        }
        for(const n of [5,20,60,120]){
          const xs=rows.slice(Math.max(0,i-n+1),i+1).map(x=>x.ret);
          if(xs.length!==n||!xs.every(finite))continue;
          if(n!==w)t["rv"+n]=sd(xs)*Math.sqrt(CONST.annualizePeriods);
          t["freq"+n]=xs.filter(x=>level(x)).length*100/n;
          if(n===20){
            const total=xs.reduce((sum,x)=>sum+x*x,0);
            if(total>0){
              t.positive=100*xs.reduce((sum,x)=>sum+(x>0?x*x:0),0)/total;
              t.negative=100-t.positive;
            }
          }
        }
        for(const k of Object.keys(history)){
          const xs=history[k];
          if(!finite(t[k]))continue;
          if(xs.length>=60){
            t[k+"Rank"]=rank(t[k],xs.slice(-252));
            t[k+"Full"]=rank(t[k],xs);
          }
          xs.push(t[k]);
        }
      }
      return {rows,scores,end,events:rows.filter(t=>t.level),latest:rows.at(-1),score:scores.at(-1)?.d===end?scores.at(-1):null};
    }
    function months(rows,start,end){
      const out=[];
      for(let m=start.slice(0,7);m<=end.slice(0,7);){
        const next=iso(Date.parse(m+"-01")+32*day).slice(0,7);
        const last=iso(Date.parse(next+"-01")-day);
        const partial=start>m+"-01"||end<last;
        const data=rows.filter(t=>t.d.startsWith(m));
        out.push({d:m,partial,from:start>m+"-01"?start:m+"-01",to:end<last?end:last,...stats(data)});
        m=next;
      }
      return out;
    }
    const rules=`单期绝对涨跌幅 > ${j}% 计跳变，≥ ${alert}% 预警，≥ ${extreme}% 极端。按未舍入值判断，各档互斥显示。${w} 期波动率采用简单收益率总体标准差 × √${CONST.annualizePeriods}，满窗才用于预警（≥ ${high}%）。`;
    function summary(a){
      return "已实现波动率 35%、跳变频率 30%、最大绝对涨跌幅 20%、短期波动加速度 15%。";
    }
    function calendar(rows,start,end,mode="rv20"){
      const index=new Map(rows.map(t=>[t.d,t])),years=[];
      const vals=rows.map(t=>mode==="rv20"?t.rv20:Math.abs(t.ret)).filter(finite);
      const max=Math.max(mode==="rv20"?high:extreme,...vals);
      const single=Date.parse(end)-Date.parse(start)<=366*day;
      for(let y=+end.slice(0,4);y>=+start.slice(0,4);y--){
        const first=single?Date.parse(start):Date.UTC(y,0,1);
        const last=single?Date.parse(end):Date.UTC(y,11,31);
        const base=first-((new Date(first).getUTCDay()+6)%7)*day;
        const weeks=Math.ceil((last+day-base)/day/7);
        let body="",prev=-4;
        const initial=new Date(first);
        for(let m=initial.getUTCMonth();;m++){
          const stamp=Date.UTC(initial.getUTCFullYear(),m,1);
          if(stamp>last)break;
          const col=2+Math.floor((Math.max(first,stamp)-base)/day/7);
          if(col-prev<2||col>weeks)continue;
          prev=col;
          body+=`<small style="grid-column:${col}/span 2;grid-row:1">${m%12+1}月</small>`;
        }
        for(let i=0;i<5;i++){
          body+=`<small style="grid-column:1;grid-row:${i+2}">周${"一二三四五"[i]}</small>`;
          for(let h=0;h<weeks;h++){
            const d=iso(base+(h*7+i)*day);
            if((!single&&!d.startsWith(String(y)))||d<start||d>end)continue;
            const t=index.get(d),v=mode==="rv20"?t?.rv20:mode==="ret"?t?.ret:t?.level;
            const tone=mode==="rv20"?purple:t?.ret>0?red:green;
            const alpha=mode==="level"?[0,.35,.66,1][v]:Math.abs(v)/max;
            const bg=!t?"#e4eaf1":!finite(v)?"#efd9a5":!v?"#f5f8fb":tone+Math.round(28+227*alpha).toString(16).padStart(2,"0");
            const tip=!t?"非观测日":!t.p?"价格缺失":`Brent ${fmt(t.p,2)} 美元/桶 · 涨跌 ${pc(t.ret)} · Z ${fmt(t.z,2)} · ${t.level?kind(t):"无跳变"} · RV20 ${vol(t.rv20)} · 分位 ${vol(t.rv20Rank)}${!finite(t.rv20)?"（有效 "+t.n+"/20）":""}`;
            body+=`<button type="button" aria-label="${d} · ${tip}" data-oil-date="${d}" ${!t?.p?"disabled":""} title="${d} · ${tip}" style="grid-column:${h+2};grid-row:${i+2};background:${bg}"></button>`;
          }
        }
        years.push(`<b>${single?start+" 至 "+end:y+" 年"}</b><div class="oilGrid" style="grid-template-columns:30px repeat(${weeks},minmax(0,1fr))">${body}</div>`);
        if(single)break;
      }
      return `<div class="oilYears">${years.join("")}</div><p class="rnote">${mode==="level"?"红涨绿跌 · 由浅至深为普通、预警、极端":(mode==="rv20"?"波动率":"红涨绿跌 · 绝对涨跌幅")+" <i style='background:linear-gradient(to right,#eef2ff,"+(mode==="rv20"?purple:red)+")'></i> 0 至 "+vol(max)}　灰色为非观测日，浅黄为样本不足或缺失</p>`;
    }
    /* __OTHER_SIGNALS__ */
    const modes={
      score:[["count","跳变次数与评分"],["log","评分变化记录"]],
      price:[["price","价格与跳变"],["ret","单日涨跌幅"],["z","标准化冲击"],["log","事件明细"]],
      freq:[["month","月度跳变次数"],["split","上涨与下跌分布"],["rolling","滚动跳变频率"],["extreme","极端事件分布"]],
      rv:[["trend","历史趋势"],["multi","多周期对照"],["rank","历史分位"],["parts","上下行波动贡献"]],
      cal:[["ret","单日涨跌幅"],["rv20","已实现波动率"],["level","异常跳变分布"]]
    };
    const titles={score:"突发压力评分分析",price:"Brent 价格与异常跳变",freq:"跳变频率与方向分布",rv:"Brent 已实现波动率",cal:"市场异常交易日历"};
    for(const k in modes)choices["other_"+k]=modes[k][0][0];
    Object.assign(choices,{oilFilter:"all",oilWindow:20,oilYear:"all"});
    let focusDate=null,sortKey="d",desc=true;
    const num=v=>fmt(v,0),count=v=>finite(v)?num(v)+" 次":"—";
    const diff=(a,b)=>finite(a)&&finite(b)?a-b:null;
    const match=t=>!!t.level&&({all:true,up:t.ret>0,down:t.ret<0,big:t.level===3})[choices.oilFilter];
    const rankText=v=>finite(v)?"P"+fmt(v,1):"样本不足";
    const eventAge=a=>a.events.length?a.latest.i-a.events.at(-1).i+" 期":"—";
    function overview(a){
      const t=a.latest,b=a.rows.at(-1-w);
      const tile=([k,m,title,value,hint,field])=>{
        const rows=a.rows;
        const values=rows.slice(-24).map(r=>field==="peak"?r.peak?.ret:r[field]);
        const mini=field?sparkline(values,purple):"";
        return `<button data-other-jump="${k}" data-mode="${m}"><span class="tileHead">${title} ›</span>
          <span class="tileValue"><strong>${value}</strong></span>
          ${field?`<span class="geoMini">${mini.replace("<svg ",'<svg preserveAspectRatio="none" ')}</span>`:""}
          <span class="tileChanges">${rows.at(-1)?.d||"暂无数据"}<b>${hint}</b></span></button>`;
      };
      const main=[
        ["freq","month","近 20 期跳变",count(t?.count)+" · "+vol(t?.freq),"较前窗 "+delta(diff(t?.count,b?.count),0," 次"),"count"],
        ["rv","trend","20 期年化波动率",vol(t?.rv20),finite(t?.rv20)?t.hot?"达到预警线":"低于预警线":"有效 "+(t?.n||0)+"/20","rv20"],
        ["price","ret","近 20 期最大单日冲击",pc(t?.peak?.ret),t?.peak?t.peak.d+" · 极端 "+count(t.extreme):"样本不足","peak"]];
      const aux=[
        ["freq","split","上涨 / 下跌跳变",num(t?.up)+" / "+num(t?.down),"近 20 期"],
        ["price","log","距最近跳变",eventAge(a),a.events.at(-1)?.d||"—"]];
      return `<div class="card-hd"><h3><span class="dot" style="background:${purple}"></span>其他突发 · 关键指标与综合研判</h3><small>主卡近 24 期 · 点击查看明细</small></div>
        ${scoreStrip("other")}<div class="geoMain">${main.map(tile).join("")}</div><div class="supplyAux">${aux.map(tile).join("")}</div>
        <div class="supplySteps"><b>评分口径</b><span>${summary(a)}</span></div>
        ${!t||t.d<a.end||!t.p?`<div class="supplyAlert">行情末日 ${a.end}，Brent 原生价格缺失或滞后。仅保留可核验样本。</div>`:""}`;
    }
    function detail(a,k,rows,mode){
      const t=a.latest,s=a.score,b=a.rows.at(-21),last=a.events.at(-1),st=stats(rows);
      let date=t?.d,heading="近 20 期",value,items;
      if(k==="score"){
        date=s?.d;heading=riskLevel(s?.v)[0];value=fmt(s?.v,2)+" 分";
        items=[["5 / 20 期变化",delta(diff(s?.v,a.scores.at(-6)?.v),2)+" / "+delta(diff(s?.v,a.scores.at(-21)?.v),2)+" 分"],
          ["窗口跳变",count(s?.count)],["近一年次数分位",rankText(t?.countRank)],
          ["综合风险贡献",s?fmt(s.v*DRIVER_WEIGHTS.other,2)+" 分":"—"]];
      }else if(k==="price"){
        heading="Brent · 美元/桶";value=fmt(t?.p,2);
        items=[["最新涨跌",pc(t?.ret)],["标准化冲击",fmt(t?.z,2)+" σ"],["最近跳变",last?.d||"—"],["跳变类型",kind(last)],["最近跳变幅度",pc(last?.ret)],
          ["区间跳变 / 有效期",st.count+" / "+st.n],["区间预警 / 极端",st.alerts+" / "+st.extreme],["近 20 期平均绝对跳幅",vol(t?.avg)]];
      }else if(k==="freq"){
        value=count(t?.count);
        items=[["前 20 期",count(b?.count)],["上涨 / 下跌",num(t?.up)+" / "+num(t?.down)],["跳变频率",vol(t?.freq)],
          ["极端占跳变比例",t?.count?vol(100*t.extreme/t.count):"—"],["近一年次数分位",rankText(t?.countRank)],
          ["区间跳变频率",vol(st.freq)],["区间最长连续跳变",num(st.longest)+" 期"]];
      }else if(k==="rv"){
        heading="RV20 · 年化";value=vol(t?.rv20);
        const vs=a.rows.slice(-252).map(x=>x.rv20).filter(finite);
        items=[["有效样本",(t?.n||0)+" / 20"],...[5,20].map(n=>[n+" 期变化",delta(diff(t?.rv20,a.rows.at(-1-n)?.rv20),2," 个百分点")]),
          ["近一年分位",rankText(t?.rv20Rank)],["近 252 期高 / 低",vs.length?vol(Math.max(...vs))+" / "+vol(Math.min(...vs)):"—"],
          ["连续达预警线",num(t?.hot)+" 期"],["RV5 / RV20",t?.rv20&&finite(t.rv5)?fmt(t.rv5/t.rv20,2):"—"],["下行平方贡献",vol(t?.negative)]];
      }else{
        const valid=rows.filter(r=>finite(r.ret)),vs=valid.filter(t=>finite(t.rv20));
        date=rows.at(-1)?.d;heading="日历所选区间";value=st.n+" 个有效收益日";
        const up=valid.filter(t=>t.ret>0),down=valid.filter(t=>t.ret<0);
        const busy=st.count?months(rows,rows[0].d,date).sort((a,b)=>b.count-a.count)[0]:null;
        items=[["上涨 / 下跌天数",up.length+" / "+down.length],["跳变次数",count(st.count)],["最大上涨",up.length?pc(Math.max(...up.map(t=>t.ret))):"—"],
          ["最大下跌",down.length?pc(Math.min(...down.map(t=>t.ret))):"—"],["最长连续跳变",st.longest+" 期"],["高波动日占比",vs.length?vol(100*vs.filter(t=>t.hot).length/vs.length):"—"],
          ["跳变最多月份",busy?busy.d+" · "+count(busy.count):"—"]];
      }
      return `<aside class="metricBox"><header><small>截至 ${date||"—"}</small><small>${heading}</small></header><strong>${value}</strong>
        <dl>${items.map(([label,v])=>`<div><dt>${label}</dt><dd>${v}</dd></div>`).join("")}</dl>${signals.detail(a,k,rows)}</aside>`;
    }
    function forward(a,t,n){
      const next=a.rows[t.i+n];
      return next?ratio(next.p,t.p):undefined;
    }
    function log(a,rows,k){
      const score=k==="score",events=rows.filter(t=>score?t.change!=null&&t.change!==0:match(t));
      const cols=score?[["d","模型日期"],["before","前期评分"],["v","本期评分"],["count","窗口次数"],["why","变化原因"]]:
        [["d","日期"],["p","Brent"],["ret","涨跌幅"],["level","等级"],["z","Z 值"],...signals.follow.map(n=>["f"+n,"后 "+n+" 期"])];
      const key=score?"d":sortKey,dir=score||desc?-1:1;
      const data=events.map(t=>score?{...t,before:t.change==null?null:t.v-t.change,why:t.added&&t.removed?"新增与移出各一次":t.added?"新增跳变":t.removed?"跳变移出":"波动或幅度变化"}:
        {...t,...Object.fromEntries(signals.follow.map(n=>["f"+n,signals.outcome(a,t,n).change]))});
      data.sort((a,b)=>a[key]==null?Number(b[key]!=null):b[key]==null?-1:a[key]===b[key]?0:dir*(a[key]>b[key]?1:-1));
      function cell(t,c){
        if(c==="d"||c==="why")return t[c];
        if(c==="level")return kind(t);
        if(c.startsWith("f")){
          const v=signals.outcome(a,t,Number(c.slice(1)));
          return finite(v.change)?pc(v.change)+"<br><small>"+v.label+"</small>":v.label;
        }
        if(c==="ret")return pc(t.ret);
        return fmt(t[c],c==="count"?0:2);
      }
      return `<div class="geoTable"><table><thead><tr>${cols.map(([c,label])=>`<th>${score?label:`<button data-sort="${c}">${label} ${key===c?desc?"↓":"↑":"↕"}</button>`}</th>`).join("")}</tr></thead>
        <tbody>${data.map(t=>`<tr>${cols.map(([c])=>`<td style="color:${c==="ret"||c==="level"?t.ret>0?red:green:"inherit"}">${cell(t,c)}</td>`).join("")}</tr>`).join("")||`<tr><td colspan="${cols.length}">所选区间没有匹配记录</td></tr>`}</tbody></table></div>`;
    }
    choices.shockView="price";
    const shockTabs=[["price","价格与跳变"],["freq","频率与方向"],["cal","异常日历"]];
    function draw(a,k){
      const shared=shockTabs.some(([id])=>k===id);
      if(shared){
        choices.shockView=k;
        for(const [id] of shockTabs)if(id!==k)chart("other_"+id,null);
      }
      const id="other_"+k,el=$(shared?"study_other_price":"study_"+id),mode=choices[id],start=windowDates()[0];
      let rows=(k==="score"?a.scores:a.rows).filter(t=>t.d>=start);
      const statsRows=rows,sets=[],fixed={min:0,max:100},axis=text=>({title:{display:true,text}});
      const zero={beginAtZero:true,grid:{color:c=>c.tick?.value===0?"#849ab0":"#edf2f7"}};
      const bar={type:"bar",borderWidth:0,maxBarThickness:36};
      const add=(label,get,color=purple,opts={})=>sets.push({label,data:rows.map(t=>get(t)??null),pointRadius:0,pointHoverRadius:4,
        tension:0,borderColor:color,backgroundColor:color,borderWidth:2,fill:false,...opts});
      const rule=(label,v,color=gold)=>add(label,()=>v,color,{borderDash:[5,4],borderWidth:1.2,guide:true});
      let extra="",note="",html="",y={},right,monthly=false;
      if(k==="price")extra=controls("oilFilter",[["all","全部"],["up","上涨"],["down","下跌"],["big","极端"]]);
      if(mode==="log"){
        html=log(a,rows,k);
        note=k==="score"?"记录评分变化和同期跳变进出情况。":"点击表头排序。后续收益按事件当日价格至第 1、3、5、10、20 个有效观测日计算，未到期显示待观察。Brent 单位为美元/桶。";
      }else if(k==="score"){
        y={...axis("压力分"),...fixed};
        add("模型评分",t=>t.v,purple,{stepped:"before",pointRadius:rows.map(t=>t.change&&(t.v===100||t.v-t.change===100||riskLevel(t.v)[0]!==riskLevel(t.v-t.change)[0])?3:0)});
        {
          right={...axis("模型跳变次数"),beginAtZero:true,ticks:{precision:0}};
          add("模型跳变次数",t=>t.count,"#638cd8aa",{...bar,yAxisID:"y1",order:2});
          note="右轴为近 20 个观测日的跳变次数，评分同时考虑波动水平、幅度和加速度。";
        }
      }else if(k==="price"){
        const chosen=t=>t.d===focusDate;
        if(mode==="price"){
          y=axis("美元/桶");
          add("Brent",t=>t.p,blue,{pointStyle:rows.map(t=>chosen(t)?"rectRot":"triangle"),
            pointRotation:rows.map(t=>t.ret<0?180:0),pointRadius:rows.map(t=>chosen(t)?8:match(t)?t.level===3?6:3:0),
            pointBackgroundColor:rows.map(t=>chosen(t)?gold:t.ret>0?red:green),pointBorderWidth:0});
          note="红色上三角为上涨跳变，绿色下三角为下跌跳变，大三角为极端事件。筛选仅影响事件标记。";
        }else{
          const z=mode==="z";
          y={...axis(z?"标准差（σ）":"涨跌幅（%）"),...zero};
          add(z?"标准化冲击":"单期涨跌幅",t=>z?t.z:t.ret,purple,{...bar,backgroundColor:rows.map(t=>
            choices.oilFilter!=="all"&&!match(t)?"#dce3ed":(t.ret>0?red:green)+(t.level?"ff":"88"))});
          (z?[2,3]:[j,alert,extreme]).forEach((v,i)=>{
            for(const sign of [1,-1])rule(delta(v*sign,Number.isInteger(v)?0:1,z?"σ":"%"),v*sign,[blue,gold,purple][i]);
          });
          note=z?"当期收益减前 20 期均值，再除以前 20 期总体标准差。样本不足或标准差为零时留空。筛选按固定涨跌幅等级。":"红涨绿跌，未选中事件以浅灰显示。虚线分别标记跳变、预警与极端阈值。";
        }
        const picked=rows.find(chosen);
        if(picked&&mode==="price")note="选中 "+picked.d+" · "+fmt(picked.p,2)+" 美元/桶 · "+pc(picked.ret)+"　"+note;
      }else if(k==="freq"){
        if(mode==="rolling"){
          const n=choices.oilWindow;
          extra=controls("oilWindow",[20,60,120].map(n=>[n,n+" 期"]));
          y={...axis("跳变频率（%）"),beginAtZero:true};
          add(n+" 期跳变频率",t=>t["freq"+n]);
          note="滚动窗口内跳变次数 ÷ 有效收益数，完整窗口才展示。右侧固定为近 20 期及所选区间。";
        }else{
          monthly=true;
          rows=months(rows,start,a.end);
          y={...axis("次数"),...zero,ticks:{precision:0,callback:v=>Math.abs(v)}};
          if(mode==="split"){
            add("上涨",t=>t.n?t.up:null,red,bar);
            add("下跌",t=>t.n?-t.down:null,green,bar);
          }else{
            const big=mode==="extreme";
            add(big?"极端跳变":"跳变次数",t=>t.n?big?t.extreme:t.count:null,purple,
              {...bar,backgroundColor:rows.map(t=>t.partial?"#b6a4e0":purple)});
            right={...axis("频率（%）"),beginAtZero:true};
            add(big?"极端频率":"月度频率",t=>big?t.n?t.extreme/t.n*100:null:t.freq,gold,{yAxisID:"y1",pointRadius:3,order:-1});
          }
          note="* 表示非完整月，按所选区间实际有效收益日统计，无样本时留空。"+(mode==="split"?"零轴上方为上涨次数，下方为下跌次数。":"频率按当月对应事件数除以有效收益数计算。");
        }
      }else if(k==="rv"){
        y={...axis("年化波动率（%）"),beginAtZero:true};
        if(mode==="trend"){
          add("RV20",t=>t.rv20);
          rule("预警 "+high+"%",high,red);
          const avg=mean(a.rows.map(t=>t.rv20).filter(finite));
          if(finite(avg))rule("全样本均值 "+vol(avg),avg,blue);
          note="仅显示完整 20 期年化波动率。全样本均值取当前数据集所有完整窗口。";
        }else if(mode==="multi"){
          [5,20,60,120].forEach((n,i)=>add("RV"+n,t=>t["rv"+n],[gold,purple,blue,green][i]));
          note="各周期均使用有效观测日，短窗口对近期价格变化更敏感。";
        }else if(mode==="rank"){
          y={...axis("历史分位（%）"),...fixed};
          add("近一年",t=>t.rv20Rank);add("全部历史",t=>t.rv20Full,green);
          note="使用当期之前最近 252 个或全部有效窗口计算分位，至少 60 个样本，同值取中间排名。";
        }else{
          y={...axis("收益平方占比（%）"),...fixed};
          add("上涨贡献",t=>t.positive,red);add("下跌贡献",t=>t.negative,green);
          rule("均衡",50,"#7991ad");
          note="近 20 期正、负收益平方各占全部收益平方的比例。全为零时留空。";
        }
      }else{
        const years=[...new Set(rows.map(t=>t.d.slice(0,4)))].reverse();
        if(!years.includes(choices.oilYear))choices.oilYear="all";
        extra=controls("oilYear",[[ "all","全部年份"],...years.map(v=>[v,v])]);
        let from=start,to=a.end;
        if(choices.oilYear!=="all"){
          rows=rows.filter(t=>t.d.startsWith(choices.oilYear));
          from=[start,choices.oilYear+"-01-01"].sort().at(-1);
          to=[a.end,choices.oilYear+"-12-31"].sort()[0];
        }
        html=calendar(rows,from,to,mode);
        note="悬停查看日度明细，点击交易日定位至 Brent 价格图。周末不展示。";
      }
      const visible=k==="cal"?rows:statsRows;
      const scope=visible.length?visible[0].d+" 至 "+visible.at(-1).d+" · "+visible.length+(k==="score"?" 个模型日":" 个观测日"):"区间暂无数据";
      const hasData=sets.some(ds=>!ds.guide&&ds.data.some(finite));
      chart(id,null);
      el.innerHTML=`<div class="card-hd"><h3>${shared?"Brent 价格冲击与跳变分析":titles[k]} <small>${scope}</small></h3>${shared?controls("shockView",shockTabs):`<small>${k==="score"?"模型权重 "+vol(100*DRIVER_WEIGHTS.other):"Brent · 原生观测"}</small>`}</div>
        <div class="weeklyControls">${controls(id,modes[k])}${extra}</div>
        <div class="seasonLayout"><div>${k==="cal"?html:`<div class="rplot">${html||(hasData?`<canvas id="${id}"></canvas>`:"<p class='rnote'>区间有效样本不足</p>")}</div>`}</div>
          ${detail(a,k,visible,mode)}</div><p class="rnote">${note}</p>
          <details class="signalRules"><summary>数据来源与口径</summary><p>Brent 现货价格来自看板原油行情，按原生观测日期计算相邻收益。周末和补齐值不进入统计。${rules} 历史分位至少需 60 个前期样本。价格跳变不直接归因于外部事件。</p></details>`;
      bind(el,()=>draw(a,shared?choices.shockView:k));
      el.querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{
        desc=sortKey===b.dataset.sort?!desc:true;sortKey=b.dataset.sort;draw(a,k);
      });
      el.querySelectorAll("[data-oil-date]:enabled").forEach(b=>b.onclick=()=>{
        focusDate=b.dataset.oilDate;go(a,"price","price");
      });
      if(!hasData)return;
      const labels=rows.map(t=>t.d+(t.partial===true?"*":""));
      const scales={x:{grid:{display:false},ticks:monthly?{maxRotation:45,maxTicksLimit:14}:xTime(8,labels)},y};
      if(right)scales.y1={...right,position:"right",grid:{display:false}};
      chart(id,{type:"line",data:{labels,datasets:sets},
        options:{animation:false,maintainAspectRatio:false,interaction:{intersect:false,mode:"index"},scales,
        plugins:{legend:{display:mode!=="price",labels:{boxWidth:14,boxHeight:3}},tooltip:{filter:t=>!t.dataset.guide,callbacks:{
          afterBody:items=>{
            const t=rows[items[0]?.dataIndex];
            if(!t)return "";
            if(monthly)return t.from+" 至 "+t.to+" · "+t.n+" 个有效收益日";
            if(k==="price")return "Brent "+fmt(t.p,2)+" · "+pc(t.ret)+" · "+kind(t)+" · Z "+fmt(t.z,2);
            return "";
          }}}}}});
    }
    function go(a,k,mode){
      choices["other_"+k]=mode;
      if(k==="price")choices.oilFilter="all";
      if(mode==="rolling")choices.oilWindow=20;
      draw(a,k);$("study_other_"+(shockTabs.some(([id])=>k===id)?"price":k)).scrollIntoView({block:"center"});
    }
    function render(){
      const root=$("p_other"),a={...analysis.shock(STATE)};
      a.signals=signals.evaluate(a);
      const groups=[
        ["价格冲击分析","按涨跌方向和幅度识别异常价格变化，统计窗口内的有效样本。",["price"]],
        ["波动率分析","对比不同观察周期的实际波动，定位异常日期。",["rv"]]];
      root.innerHTML=`<section class="card study" id="dk_other">${overview(a)}${signals.summary(a)}</section>`+
        groups.map(([name,desc,keys])=>`<div class="subgroup"><div class="subhead"><span class="subnum">${name}</span><span class="subdesc">${desc}</span></div>
        ${keys.map(k=>`<section class="card study geoStudy oilStudy" id="study_other_${k}"></section>`).join("")}</div>`).join("");
      for(const k of [choices.shockView,"rv"])draw(a,k);
      root.querySelectorAll("[data-other-jump]").forEach(b=>b.onclick=()=>{
        focusDate=null;go(a,b.dataset.otherJump,b.dataset.mode);
      });
    }
    return {model,months,stats,level,render,forward,signals,diagnostics:()=>draw(analysis.shock(STATE),"score")};
  })();
