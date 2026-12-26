  const outlookPage=(()=>{
    const F=forecastData,C=choices,{shift,sub}=F;
    const oil="百万桶/日",usd="美元/桶",rev="万桶/日";
    const palette=["#225dcc","#00877e","#c27b21","#8256ac","#b03f54"];
    const groups={
      demand:["全球石油需求预测与修订",["机构横向对比","机构年度对比","预测明细","逐期修订","近 3 期累计","近 6 期累计","连续修订"]],
      spread:["机构预测分歧与需求恢复",["预测区间","机构极差","偏离均值","两年累计变化"]],
      brent:["EIA Brent 年均价格预测",["年均价格预测","逐期修订","年度预测价差"]],
      imf:["IMF 全球经济展望 · 油价假设",["油价假设路径","逐期修订","年度假设价差"]],
      iea:["IEA 全球石油中期需求展望",["历版需求路径","同年预测修订","阶段需求增量"]],
      opec:["OPEC 全球石油长期需求展望",["历版需求路径","同年预测修订","阶段需求增量"]],
      aeo:["EIA 美国液体燃料长期消费展望",["情景路径","情景差异","阶段消费变化"]]
    };
    for(const k in groups)C["fc_"+k]=0;
    const fmt=(v,n=2)=>finite(v)?fmtNum(v,n):"—";
    const scaled=v=>finite(v)?Math.round(v*1e6)/1e4:null;
    const fmtRev=v=>delta(scaled(v),1);
    const set=(label,data,i=0,props={})=>({label,data,borderColor:palette[i%5],backgroundColor:palette[i%5],...props});
    const years=ys=>ys.map(y=>[y,y+" 年"]);
    const reports=()=>controls("report",[["common","同期报告"],["latest","最新收录"]]);
    function select(key,values,fallback){
      if(!values.includes(C[key]))C[key]=fallback??values.at(-1)??"";
    }
    function paired(a,y,m){
      const z=String(+y+1);
      return a.records.map(r=>{
        const b=r.get(y,m),c=r.get(z,m);
        return finite(b)&&finite(c)?b+c:null;
      });
    }
    function top(a){
      const {now,price,records,end,imf}=a,next=String(+now+1),p=price.latest;
      const sources=[...records.map(r=>[r.name+" "+r.report,r]),["EIA Brent",price],["IMF WEO",Object.values(imf).at(-1)]];
      const status=sources.map(([name,r])=>{
        const state=F.status(r,end),m=r?.latest;
        return `<span><b>${name}</b> ${m||"—"} <em class="${state==="已收录"?"ok":""}">${state}</em></span>`;
      }).join("");
      const errors=sources.flatMap(([name,r])=>(r?.errors||[]).map(e=>name+" "+e));
      const trend=(data,color)=>{
        const tail=data.slice(data.findLastIndex(v=>!finite(v))+1);
        return sparkline(tail,color).replace("<svg ",'<svg preserveAspectRatio="none" ')||"连续样本不足";
      };
      const tile=(k,label,v,u,m,d,vals,y,view=0)=>`<button data-fc="${k}" data-year="${y}" data-view="${view}">
        <span class="tileHead">${label} › <small>${m||"—"}</small></span>
        <span class="tileValue"><strong>${v}</strong> ${u}</span>
        ${vals?`<span class="geoMini">${trend(vals,k==="brent"?palette[1]:palette[0])}</span><span class="tileChanges">较上期<b>${d}</b></span>`:""}</button>`;
      const get=y=>{
        const m=a.metrics.find(t=>t.year===y)?.common;
        const seq=a.months.filter(t=>t<=m).map(t=>a.at(y,t).avg);
        return {m,seq,d:sub(seq.at(-1),seq.at(-2)),v:seq.at(-1)};
      };
      const demand=[now,next].map(y=>{
        const {m,v,d,seq}=get(y);
        return tile("demand",y+" 需求增量均值",delta(v,2),oil,m,fmtRev(d)+" "+rev,seq,y);
      });
      const brent=[now,next].map(y=>tile("brent",y+" Brent 年均价",fmt(price.get(y,p)),usd,p,delta(price.change(y,p),2)+" "+usd,price.labels.map(m=>price.get(y,m)),y));
      const both=a.months.filter(m=>paired(a,now,m).every(finite)).at(-1);
      const aux=[],m=get(now).m;
      aux.push(tile("spread",now+" 机构极差",fmt(a.at(now,m).range),oil,m,null,null,now,1),
        tile("spread","两年累计变化均值",delta(F.stats(paired(a,now,both)).avg,2),oil,both,null,null,now,3),
        tile("brent","Brent 次年减当年",delta(sub(price.get(next,p),price.get(now,p)),2),usd,p,null,null,now,2));
      return `<section class="card study" id="dk_forecast"><div class="card-hd"><h3><span class="dot" style="background:#00877e"></span>未来展望 · 关键指标</h3>
        <small>需求采用三机构同期简单均值 · Brent 取 EIA 最新收录期 · 点击查看明细</small></div>
        <div class="fcStatus">${status}</div><div class="geoMain">${demand.concat(brent).join("")}</div>
        <div class="supplyAux">${aux.join("")}</div><p class="rnote">收录截至行情日 ${end}，更新行情不会下载机构报告。月报与季报分别按 1、3 个月检查，间隔满两个周期提示待核验。发布日期不详时按报告月筛选。</p>
        ${errors.length?'<p class="supplyAlert">'+errors.join(" · ")+'</p>':""}</section>`;
    }
    function demand(a,k,v){
      const {records,metrics,months,mode}=a;
      let t=metrics.find(t=>t.year===C.fcYear);
      if(!t)return {note:"尚未收录年度需求预测。"};
      const y=t.year,z=String(+y+1),common=mode==="common",two=k==="spread"&&v===3;
      const m=two?months.filter(d=>paired(a,y,d).every(finite)).at(-1):t.common;
      const fallback=common&&!m&&!two;
      const sync=(common&&!fallback)||two;
      if(fallback)t=compare(a.source,"latest").metrics.find(q=>q.year===y);
      const labels=months.filter(d=>!sync||d<=m),last=labels.at(-1);
      const val=(r,i)=>r.get(y,t.issues[i]);
      const lines=fn=>records.map((r,i)=>set(r.name,labels.map(d=>fn(r,d,i)),i));
      let extra="";
      let data=lines((r,d)=>r.get(y,d)),type="line",unit=oil,body="";
      const caption=two?y+"–"+z+" 年":y+" 年";
      let title=caption+" · 三机构简单均值",main=delta(t.avg,2);
      const count=t.values.filter(finite).length;
      let info=records.map((r,i)=>[r.name+" · "+(t.issues[i]||"—"),delta(val(r,i),2)]);
      const names=n=>records.filter((r,i)=>t.values[i]===n).map(r=>r.name).join("、");
      info.push(["中位数",fmt(t.median)],["机构极差",fmt(t.range)],["最高 / 最低",finite(t.avg)?names(t.max)+" / "+names(t.min):"—"],["有效机构",count+" / 3"]);
      let note="各机构覆盖范围不同，横向比较仅作参考。";
      if(k==="demand"&&v===1){
        const r=records.find(r=>r.name===C.fcAgency);
        extra+=controls("fcAgency",records.map(r=>[r.name,r.name]));
        data=a.years.map((yr,i)=>set(yr+" 年",labels.map(d=>r.get(yr,d)),i,{borderWidth:yr===y?3:1.6}));
        const asOf=sync?last:r.latest;
        title=r.name+" "+r.report+" · "+y+" 年 · "+(asOf||"暂无收录");main=delta(r.get(y,asOf),2);
        info=a.years.flatMap(yr=>[[yr+" 年增量",delta(r.get(yr,asOf),2)],["较上期（万桶/日）",fmtRev(r.change(yr,asOf))]]);
        note="同一机构各目标年度的同比增量。同期模式按选定目标年的共同期截止。";
      }else if(k==="demand"&&v===2){
        const rows=records.map((r,i)=>{
          const d=t.issues[i],prev=d?shift(d,-1):null;
          return [r.name+" "+r.report,d||"—",r.published[d]||"未记录",delta(val(r,i),2),finite(r.get(y,prev))?prev:"—",fmtRev(r.change(y,d))];
        });
        const summary=[["简单均值",t.avg],["中位数",t.median],["机构极差",t.range]];
        body=`<div class="geoTable"><table class="forecastTable"><thead><tr>${["机构","报告月","发布日",y+" 增量","比较基期","修订（万桶/日）"].map(h=>"<th>"+h+"</th>").join("")}</tr></thead><tbody>${rows.map(row=>"<tr>"+row.map(c=>"<td>"+c+"</td>").join("")+"</tr>").join("")}${summary.map(([n,q])=>'<tr class="total"><th colspan="3">'+n+'</th><td>'+fmt(q)+'</td><td colspan="2"></td></tr>').join("")}</tbody></table></div>`;
        note="增量单位为百万桶/日，修订与上一个自然月比较。";
      }else if(k==="revision"){
        const n=[1,3,6,1][v],streak=v===3;
        const read=(r,d)=>streak?F.streak(r,y,d):scaled(r.change(y,d,n));
        data=lines(read);unit=streak?"期":rev;type="bar";
        const vals=records.map((r,i)=>read(r,t.issues[i]));
        title=caption+" · "+(streak?"连续修订":n+" 期修订均值");
        main=streak?"上调 / 下调":delta(t.same?F.stats(vals).avg:null,1);
        info=records.map((r,i)=>[r.name+" · "+(t.issues[i]||"—"),delta(vals[i],streak?0:1)]);
        const comparable=t.same&&vals.every(finite);
        for(const [l,sign] of [["上调",1],["持平",0],["下调",-1]])info.push([l+"机构",comparable?vals.filter(q=>Math.sign(q)===sign).length+" 家":"—"]);
        note=streak?"正数为连续上调期数，负数为连续下调期数。持平归零，缺期中断。":"本期减去 "+n+" 个月前预测，需连续 "+(n+1)+" 期数据。";
      }else if(k==="spread"){
        const at=d=>a.at(y,d);
        const agg=(n,key,i,props)=>set(n,labels.map(d=>at(d)[key]),i,props);
        data=[agg("最高","max",0,{fill:1,backgroundColor:"#225dcc20"}),agg("最低","min",0),agg("简单均值","avg",1)];
        note="阴影为三家预测的最高至最低范围。";
        if(v===1){
          data=[agg("机构极差","range",0)];title=caption+" · 机构极差";main=fmt(t.range);
          info=[["较上期",delta(sub(t.range,last?at(shift(last,-1)).range:null),2)],...info.slice(0,3),...info.slice(-2)];
          note="机构极差为同期最高预测减最低预测。";
        }
        if(v===2){
          data=lines((r,d)=>sub(r.get(y,d),at(d).avg));type="bar";
          info=records.map((r,i)=>[r.name+" 偏离",delta(sub(t.values[i],t.avg),2)]);
          note="各机构预测减去当期三机构简单均值。";
        }
        if(two){
          data=lines((r,d,i)=>paired(a,y,d)[i]);type="bar";
          const values=paired(a,y,m);
          main=delta(F.stats(values).avg,2);
          info=records.map((r,i)=>[r.name,delta(values[i],2)]);

          note="同一家机构同一期的连续两年增量之和，表示 "+z+" 年相对 "+(+y-1)+" 年的日均需求水平变化。";
        }
      }
      const mixed=!sync&&!finite(t.avg);
      const issue=fallback?"暂无同期 · 展示各自最新":sync?m||"暂无共同期":mixed?"各自最新 · 同期截至 "+(t.common||"暂无共同期"):last;
      if(mixed&&k==="spread"&&t.common)note+=" 最新期不齐，图中保留历史同期数据，右侧不汇总跨期数值。";
      return {labels,data,body,type,extra,unit,issue,info,title,main,note:note+(mixed?" 跨月或缺值时不计算三家汇总。":"")};
    }
    function prices(a,k,v){
      const imf=k==="imf",p=imf?a.imf[C.fcEdition]:a.price;
      if(!p?.latest)return {note:"暂无有效价格报告。"};
      const {years:ys,latest:m,labels}=p;
      const adjacent=ys.filter(y=>ys.includes(String(+y+1)));
      const key=k==="imf"?"fcImfBase":"fcPriceBase";
      select(key,adjacent,adjacent.includes(a.now)?a.now:adjacent.at(-1));
      const base=C[key],next=String(+base+1);
      let extra=imf?controls("fcEdition",Object.keys(a.imf).map(e=>[e,e+" 辑"])):"";
      const diff=d=>sub(p.get(next,d),p.get(base,d));
      const data=v===2?[set("次年减当年",labels.map(diff),1)]:
        ys.map((y,i)=>set(y+" 年",labels.map(d=>v?p.change(y,d):p.get(y,d)),i));
      if(v===2&&adjacent.length>1)extra+=controls(key,adjacent.map(y=>[y,(+y+1)+" − "+y]));
      const y=ys.find(y=>y===m.slice(0,4))||ys.find(y=>finite(p.get(y,m)));
      const info=ys.flatMap(yr=>[[yr+" 年均价",fmt(p.get(yr,m))],["较上期 / 近 3 期",delta(p.change(yr,m),2)+" / "+delta(p.change(yr,m,3),2)]]);
      if(base)info.push([next+" − "+base+" 年",delta(diff(m),2)]);
      for(const yr of ys){
        const actual=p.actual[yr];
        if(yr===m.slice(0,4)&&yr<a.now&&finite(actual)){
          info.push([yr+" 全年实际",fmt(actual)]);
          if(v===0)data.push(set(yr+" 实际",labels.map(()=>actual),0,{borderColor:"#7f8fa2",backgroundColor:"#7f8fa2",borderDash:[5,4],pointRadius:0}));
        }
      }
      const title=v===2?(base?next+" − "+base+" 年":"无连续年度"):y+" 年 · "+(v?"本期修订":imf?"三品种均价假设":"Brent 年均价");
      const main=v===2?delta(diff(m),2):v?delta(p.change(y,m),2):fmt(p.get(y,m));
      return {labels,data,type:v===0?"line":"bar",extra,unit:usd,issue:m,info,title,main,
        note:(imf?"IMF WEO 按季度修订，采用 Brent、Dubai、WTI 简单平均的油价假设。":"EIA STEO 表 2，Brent 现货全年均价包含已实现月份，不能用作当前现货目标价。")+
          (v===2?" 年度价差仅比较同一报告的相邻年度均价，与期货月差口径不同。":"")};
    }
    function annualData(a,k){
      const s=a.source,aeo=k==="aeo",iea=k==="iea";
      const prefix=iea?"ieaOutlook":aeo?"eiaAeo":"opecWoo";
      const years=Array.isArray(s[prefix+"Years"])?s[prefix+"Years"].map(Number):[];
      const labels=[...new Set(years.filter(y=>Number.isInteger(y)&&y>=1900&&y<=2200))].sort((b,c)=>b-c);
      const source=aeo?s.eiaForecastMeta?.aeoSrc:s.opecForecastMeta?.wooSrc;
      const edition=source?.match(/(?:Outlook |AEO)(\d{4})/)?.[1];
      const cols=[];
      const add=(label,arr,pairs=false)=>{
        if(!Array.isArray(arr)||(!pairs&&arr.length!==years.length))return;
        const values=labels.map(y=>{
          const candidates=pairs?arr.filter(t=>Array.isArray(t)&&t[0]===y).map(t=>t[1]):arr.filter((_,i)=>years[i]===y);
          return candidates.length===1&&finite(candidates[0])?candidates[0]:null;
        });
        if(values.some(finite))cols.push({label,values});
      };
      if(aeo){
        if(!edition||edition<=a.now)for(const [l,f] of [["高增长","High"],["反事实基准","Base"],["低增长","Low"]])add(l,s["eiaAeoCons"+f]);
      }else{
        const editions=F.yearsOf(s,iea?/^ieaOutlook(\d{4})$/:/^opecWoo(\d{4})$/);
        if(!iea&&edition&&!editions.includes(edition))editions.push(edition);
        for(const e of editions.sort())if(e<=a.now)add(e,s[prefix+e]??(e===edition?s.opecWooDemand:null),!iea);
      }
      if(!cols.length)return {note:"暂无可用的年度展望，请核对来源和年份。"};
      const last=cols.at(-1),prev=cols.at(-2),issue=(aeo?edition:last.label)||"版次未记录";
      return {aeo,labels,cols,last,prev,issue};
    }
    function annual(a,k,v){
      const {aeo,labels,cols,last,prev,issue,note:emptyNote}=annualData(a,k);
      if(!cols)return {note:emptyNote};
      const key="fcTarget_"+k;
      const available=labels.filter((y,i)=>cols.some(c=>finite(c.values[i]))).map(String);
      select(key,available);
      const index=labels.indexOf(+C[key]);
      const extra=controls(key,available.map(y=>[y,y]));
      const info=cols.map(c=>[aeo?c.label:c.label+" 版",fmt(c.values[index])]);
      let title=C[key]+" 年 · "+(aeo?"反事实基准":"最新版本");
      let main=fmt((aeo?cols.find(c=>c.label==="反事实基准"):last)?.values[index]);
      let data=cols.map((c,i)=>set(c.label+(aeo?"":" 版"),c.values,i));
      const pathInfo=forecastSignals.path(k,data,labels);
      let note=aeo?"美国国内产品供应量口径。高低增长情景展示假设差异，不代表统计置信区间。":"横轴为需求对应年份，图例为报告版次。路径含各版本的历史基期，空缺年份不插值。";
      if(aeo){
        const diff=labels.map((_,i)=>sub(cols.find(c=>c.label==="高增长")?.values[i],cols.find(c=>c.label==="低增长")?.values[i]));
        info.push(["高增长减低增长",fmt(diff[index])]);
        if(v===1)data=[set("高增长减低增长",diff,1)];
      }else{
        info.push(["较上一收录版",delta(sub(last.values[index],prev?.values[index]),2)]);
        if(v===1){
          data=cols.slice(1).map((c,i)=>set(c.label+" − "+cols[i].label,c.values.map((q,j)=>sub(q,cols[i].values[j])),i+1));
          note="对同一目标年，后版减去上一收录版。仅计算两版均有记录的年份。";
        }
      }
      if(v===2){
        data=cols.map((c,i)=>set(c.label+(aeo?"":" 版"),c.values.map((q,j)=>sub(q,c.values[j-1])),i));
        note="横轴为阶段终点，数值为该年减去上一列年份的日均水平，未年化。";
        if(index>0)info.push(["比较基期",labels[index-1]+" 年"]);
      }
      if(v){
        const item=aeo&&v===2?data.find(d=>d.label==="反事实基准"):data.at(-1);
        main=delta(item?.data[index],2);
        title=C[key]+" 年 · "+(item?.label||"暂无比较基期")+(v===2?" 阶段变化":"");
      }
      return {labels,data,pathInfo,type:v?"bar":"line",extra,unit:oil,issue:issue+" 版",info,title,main,note,highlight:index};
    }
    function draw(a,k){
      const id="fc_"+k,v=C[id],el=$("study_"+id);
      const revisionView=k==="demand"&&v>=3;
      const active=revisionView?"revision":k,index=revisionView?v-3:v;
      const fn=["demand","spread"].includes(k)?demand:["brent","imf"].includes(k)?prices:annual;
      const {labels=[],data=[],type="line",extra="",unit="",issue="暂无收录",info=[],title="",main="—",note,body,highlight,pathInfo}=fn(a,active,index);
      const ready=!body&&data.some(d=>d.data.some(finite));
      const empty=labels.length?"当前视图缺少可比记录":"暂无有效期次";
      const markup=body||(ready?`<canvas id="${id}"></canvas>`:`<p class="fcEmpty">${empty}</p>`);
      chart(id,null);
      el.innerHTML=`<div class="card-hd"><h3>${groups[k][0]} <small>${unit}</small></h3><small>${issue}</small></div>
        <div class="weeklyControls">${controls(id,groups[k][1].map((name,i)=>[i,name]))}<div class="corrMore">${extra}</div></div>
        <div class="seasonLayout"><div><div class="rplot">${markup}</div></div>
        <aside class="metricBox"><header>${title||"数据状态"}</header><strong>${main}</strong>
        <dl>${info.map(([l,q])=>`<div><dt>${l}</dt><dd>${q}</dd></div>`).join("")}</dl>${forecastSignals.detail(a,active,index,C,pathInfo)}</aside></div>
        <p class="rnote">${note}</p>`;
      if(ready){
        const datasets=data.map(d=>({borderWidth:type==="bar"?0:2.4,maxBarThickness:42,pointHoverRadius:5,
          pointRadius:labels.map((_,i)=>i===highlight?5:3),spanGaps:false,tension:0,...d}));
        chart(id,{type,data:{labels,datasets},options:{animation:false,maintainAspectRatio:false,responsive:true,
          interaction:{mode:"index",intersect:false},
          scales:{x:{grid:{display:false},ticks:{maxRotation:0,maxTicksLimit:12}},y:{beginAtZero:type==="bar",
            grid:{color:c=>c.tick?.value===0?"#8da5be":"#eaf0f6"},title:{display:true,text:unit}}},
          plugins:{legend:{display:true,labels:{boxWidth:14,boxHeight:5,padding:16}},
            tooltip:{callbacks:{label:c=>c.dataset.label+"  "+fmt(c.raw,unit==="期"?0:unit===rev?1:2)+" "+unit}}}}});
      }
      el.querySelectorAll("[data-choice]").forEach(b=>b.onclick=()=>{
        const key=b.dataset.choice;
        if(key==="fc_spread"&&b.dataset.value==="3")C.report="common";
        C[key]=typeof C[key]==="number"?Number(b.dataset.value):b.dataset.value;
        if(key==="fc_spread")render();else draw(a,k);
      });
    }
    function normalize(a){
      select("fcAgency",a.records.map(r=>r.name),"IEA");
      const consecutive=a.years.filter(y=>a.years.includes(String(+y+1)));
      const ys=C.fc_spread===3&&consecutive.length?consecutive:a.years;
      select("fcYear",ys,ys.includes(a.now)?a.now:ys.at(-1));
      select("fcEdition",Object.keys(a.imf));
    }
    function render(){
      const root=$("p_outlook"),a=compare(STATE,C.report);
      normalize(a);
      const sections={demand:["需求预期","两张图共用报告口径和目标年。两年累计变化按同期报告比较。"],
        brent:["价格展望","区分 Brent 年均价格与三品种均价假设，分别查看修订路径。"],
        };
      const eligible=a.years.filter(y=>a.years.includes(String(+y+1)));
      const shared=`<div class="fcShared">${reports()}${controls("fcYear",years(C.fc_spread===3&&eligible.length?eligible:a.years))}</div>`;
      const opened=root.querySelector("#longOutlook")?.open;
      root.innerHTML=top(a)+Object.keys(groups).map(k=>
        (k==="iea"?`<details id="longOutlook" ${opened?"open":""}><summary>中长期展望 · IEA Oil、OPEC WOO 与 EIA AEO <small>年度版本与情景对比</small></summary>`:"")+
        (sections[k]?`<div class="subhead"><span class="subnum">${sections[k][0]}</span><span class="subdesc">${sections[k][1]}</span>${k==="demand"?shared:""}</div>`:"")+
        `<section class="card study geoStudy fcStudy" id="study_fc_${k}"></section>`).join("")+"</details>"+
        `<details class="card study signalRules"><summary>机构来源、报告期次与计算口径</summary>
        <p>IEA OMR 表 2 采用全球需求年度差，OPEC MOMR 表 4-1 / 4-2 采用全球同比增量，EIA STEO 表 3e 包括石油及其他液体燃料。三家简单均值仅供比较。缺项、跨月或重复的期次不汇总，三家同期按目标年独立匹配。历史修订按存储精度计算，可能与报告正文的修订额不同。</p>
        <p>部分报告按摘要或约数收录，精度差异可能影响环比。修订以相同目标年、相邻报告期为准。</p>
        <p>EIA STEO 表 2 为 Brent 现货年均价，IMF WEO 全球假设取 Brent、Dubai、WTI 均价。月度按相邻自然月、季度按相隔三个月的报告比较。仅记录报告月的资料无法判断月内具体可用日。未收录同口径供应数据，不推算全球供需差额。</p>
        <p>IEA Oil 各版需求表采用 Total products，OPEC WOO 采用全球分部门需求合计，EIA AEO 图表 14 使用美国国内产品供应量。年度表按版本年展示，版本年不代表具体发布日期。各时间序列均来自本地收录，行情刷新保留原版本。</p></details>`;
      bind(root.querySelector(".fcShared"),()=>{if(C.report==="latest"&&C.fc_spread===3)C.fc_spread=0;render()});
      const paths=["iea","opec"].map(k=>annual(a,k,0).pathInfo||{label:"待确认"});
      $("dk_forecast").insertAdjacentHTML("beforeend",forecastSignals.summary(a,paths));
      root.querySelectorAll("[data-fc-route]").forEach(b=>b.onclick=()=>{
        visit(b.dataset.fcRoute,b.dataset.target);
      });
      const fold=$("longOutlook");
      const annualKeys=["iea","opec","aeo"];
      for(const k in groups)if(!annualKeys.includes(k))draw(a,k);
      function syncAnnual(){
        if(!fold.isConnected)return;
        for(const k of annualKeys){
          if(fold.open)draw(a,k);
          else{chart("fc_"+k,null);$("study_fc_"+k).replaceChildren()}
        }
      }
      if(fold.open)syncAnnual();
      fold.ontoggle=syncAnnual;
      root.querySelectorAll("[data-fc]").forEach(b=>b.onclick=()=>{
        const {fc:k,view,year}=b.dataset;
        C["fc_"+k]=+view;
        if(k==="brent")C.fcPriceBase=year;
        else{
          C.fcYear=year;C.report="common";
          if(k!=="spread"&&C.fc_spread===3)C.fc_spread=0;
        }
        render();$("study_fc_"+k).scrollIntoView({block:"center"});
      });
    }
    return {render,annualData};
  })();
  function forecast(){outlookPage.render()}
