// Read-only supply study. The direction index never enters the risk model.
  const supplyStudy=(()=>{
    const titles={world:"全球",opec:"OPEC",doc:"非 OPEC 合作国",other:"其他产油国",us:"美国"};
    const percent=v=>finite(v)?fmtNum(v,1)+"%":"—";
    const flow=s=>s==null?"样本不足":s>0?"收紧":s<0?"扩张":"平稳";
    const grade=z=>{
      const side=!finite(z)?null:Math.abs(z)<0.3?0:Math.sign(z);
      return {side,label:side==null?"暂不判断":!side?"中性":(Math.abs(z)>=1?"明显":"")+(side>0?"偏多":"偏空")};
    };
    const clip=z=>Math.min(3,Math.max(-3,z));
    function volatility(values,min){
      const a=values.filter(finite);
      if(a.length<min)return null;
      const m=mean(a),sd=Math.sqrt(a.reduce((sum,v)=>sum+(v-m)**2,0)/(a.length-1));
      return sd>1e-9?sd:null;
    }
    function breadth(members,idx,prev,net){
      const pairs=Object.entries(members||{}).map(([name,v])=>({name,v:difference(v[idx],v[prev])}));
      if(!pairs.length||pairs.some(d=>!finite(d.v)))return null;
      pairs.sort((a,b)=>b.v-a.v);
      const up=pairs.filter(d=>d.v>1e-8),down=pairs.filter(d=>d.v< -1e-8);
      const cuts=-down.reduce((sum,d)=>sum+d.v,0),leader=down.at(-1);
      return {up:up.length,down:down.length,flat:pairs.length-up.length-down.length,
        max:up[0],min:leader,cuts,concentration:leader?-100*leader.v/cuts:null,
        share:leader&&net< -1e-8?100*leader.v/net:null};
    }
    function assess(k,s,focus){
      const us=k==="us",other=k==="other",spec=producers[k];
      const rows=other?outputRows("world",s).map(r=>({...r,value:difference(s.steoNonOpecMonthly?.[r.i],s.steoDoCTotal?.[r.i])})):outputRows(k,s);
      const r=rows.findLast(v=>!v.forecast&&finite(v.value)&&(!focus||v.date===focus));
      if(!r)return null;
      const {avg,prior}=outputHistory(rows,us);
      const diff=(p,n)=>difference(p.value,prior(p,n)?.value);
      const smoothed=p=>difference(avg(p,4),prior(p,4)?avg(prior(p,4),4):null);
      const hist=rows.filter(v=>!v.forecast&&v.date<=r.date&&finite(v.value));
      const start=us?iso(Date.parse(r.date)-260*7*day):monthStart(r.date+"-01",60).slice(0,7);
      const ref=hist.filter(v=>v.date>=start&&v.date<r.date);
      const std=fn=>volatility(ref.map(fn),us?52:24);
      const sd=n=>std(p=>diff(p,n));
      const first=sd(1),sigma3=us?null:sd(3);
      const inputs=us?[[smoothed(r),std(smoothed),0.6],[diff(r,13),sd(13),0.4]]:
        [[diff(r,1),first,0.4],[diff(r,3),sigma3,0.4],[diff(r,12),sd(12),0.2]];
      const score=inputs.every(([v,d])=>finite(v)&&d)?-inputs.reduce((a,[v,d,w])=>a+clip(v/d)*w,0):null;
      const sample=hist.filter(v=>v.date>start).map(v=>v.value);
      const a={k,date:r.date,value:r.value,change:diff(r,1),average:avg(r,us?4:3),recent:diff(r,us?4:3),
        year:diff(r,us?52:12),sigma:first,score,signal:grade(score),sample:sample.length,
        rank:sample.length>=(us?52:24)?rank(r.value,sample):null,
        gap:r.value-Math.max(...hist.map(v=>v.value))};
      if(us){
        a.quarter=diff(r,13);
        a.smooth=smoothed(r);
        a.excess=seasonal("prod",s)?.current.excess;
      }
      if(k==="world"){
        a.parts=[s.steoOpecMonthly?.[r.i],s.steoDoCTotal?.[r.i],difference(s.steoNonOpecMonthly?.[r.i],s.steoDoCTotal?.[r.i])];
        a.forecast=[3,6,12].map(n=>{
          const target=prior(r,-n),v=target?.forecast?difference(target.value,r.value):null;
          const d=n===3?sigma3:sd(n);
          return {n,date:target?.date,v,side:grade(d&&finite(v)?-v/d:null).side};
        });
      }
      if(spec?.members){
        const members=s[spec.members],prev=prior(r);
        a.b=prev?breadth(members,r.i,prev.i,a.change):null;
        if(k==="doc"){
          const ru=members?.["俄罗斯"],v=ru?.[r.i];
          a.ru={value:v,portion:r.value>0&&finite(v)?100*v/r.value:null,
            change:difference(v,ru?.[prev?.i]),recent:difference(v,ru?.[prior(r,3)?.i])};
          a.ru.rest=difference(a.change,a.ru.change);
          const o=s.steoOpecMonthly;
          const peer=difference(o?.[r.i],o?.[prev?.i]);
          a.match=!finite(peer)||!finite(a.change)?"缺数据":!peer||!a.change?"一方持平":peer*a.change>0?"同向":"反向";
        }
      }
      return a;
    }
    function outlook(now,next){
      if(now==null||next==null)return "暂不判断";
      return [["明显偏空","偏空","短空中多"],["潜在偏空","中性","潜在偏多"],["短多中空","偏多","明显偏多"]][now+1][next+1];
    }
    function inventory(s){
      const weekly=seasonal("total",s)?.current;
      const o=monthlyStocks(s,"oecdTotal");
      const monthChange=m=>{
        const before=monthStart(m+"-01",1).slice(0,7);
        return difference(o.byMonth.get(m)?.oecdTotal,o.byMonth.get(before)?.oecdTotal);
      };
      const date=o?.latest.date,official=s.oecdReportedChanges?.[date]?.oecdTotal;
      const actual=finite(official)?official:date?monthChange(date):null;
      const sample=date?Array.from({length:5},(_,i)=>monthChange(monthStart(date+"-01",(i+1)*12).slice(0,7))).filter(finite):[];
      return [{name:"美国商业原油",date:weekly?.date,excess:weekly?.excess,signal:direction("total",weekly)},
        {name:"OECD 商业库存合计",date,excess:sample.length>=3?difference(actual,mean(sample)):null,n:sample.length}];
    }
    function alerts(items,stocks,asOf){
      const {world:w,opec:o,doc:d,us:u}=items,list=[];
      const unusual=a=>a?.sigma&&finite(a.change)&&Math.abs(a.change)>2*a.sigma;
      if(unusual(w))list.push("全球月度"+(w.change<0?"减产":"增产")+"幅度超过两倍历史波动。");
      if(unusual(u))list.push("美国周产量异常"+(u.change<0?"下滑":"上升")+"，关注后续周报。");
      for(const a of [o,d]){
        if(a?.b?.concentration>70&&a.sigma&&a.b.cuts>=0.3*a.sigma)
          list.push(titles[a.k]+" 减产集中于"+a.b.min.name+"（"+percent(a.b.concentration)+"），关注复产风险。");
      }
      if(o&&d&&o.date===d.date&&o.change*d.change<0&&[o,d].every(a=>a.sigma&&Math.abs(a.change)>=0.3*a.sigma))
        list.push("OPEC 与非 OPEC 合作国当月增减产方向分化。");
      if(w){
        const turns=w.forecast.filter(f=>w.signal.side*f.side<0);
        if(turns.length)list.push("未来 "+turns.map(f=>f.n).join("、")+" 个月预测方向与当前综合方向相反。");
      }
      const lag=m=>m?(Number(asOf.slice(0,4))-Number(m.slice(0,4)))*12+Number(asOf.slice(5,7))-Number(m.slice(5,7)):Infinity;
      const stale=Object.keys(titles).filter(k=>k!=="us"&&lag(items[k]?.date)>2).map(k=>titles[k]);
      for(const [name,date] of [["美国周产量",u?.date],["美国周库存",stocks[0]?.date]])
        if(!date||Date.parse(asOf)-Date.parse(date)>14*day)stale.push(name);
      if(lag(stocks[1]?.date)>3)stale.push("OECD 库存");
      if(stale.length)list.push(stale.join("、")+" 数据滞后或缺失，方向仅供参考。");
      return list;
    }
    function model(s=STATE){
      const world=assess("world",s);
      const items={world};
      for(const k of ["opec","doc","other","us"])items[k]=assess(k,s,k==="us"?null:world?.date);
      const stocks=inventory(s);
      return {items,stocks,warnings:alerts(items,stocks,s.kpis.latest_date)};
    }
    const level=v=>fmtNum(v,2);
    const short=(a,n)=>finite(a)?a>0?"增产":a<0?"减产":"持平":n;
    function explain(a){
      const {k,signal,b,change,recent}=a;
      if(!finite(change))return "缺少相邻报告期，暂不判断边际变化。";
      const impact=signal.side==null?"历史样本或波动估计不足，暂不评定强弱。":signal.side===0?
        "多周期综合信号中性。":signal.side>0?"供给趋紧，对油价形成支撑。":"供应增加，油价可能承压。";
      if(k==="us"){
        const trend=finite(a.smooth)&&finite(a.quarter)?
          "四周均值较前四周"+short(a.smooth)+"，13 周产量"+short(a.quarter)+"。":"趋势样本不足。";
        return "本周"+short(change)+(change*a.smooth<0?"，但":"，")+trend+impact;
      }
      if(k==="world"){
        const next=a.forecast[0].side;
        const ahead=next==null?"":next>0?"若三个月后产量按预测回落，供应可能趋紧。":next<0?"若未来三个月增产兑现，油价可能承压。":"未来三个月预测变化有限。";
        return "本月"+short(change)+(finite(recent)?(change*recent<0?"，但":"，")+"三个月累计"+short(recent):"")+"。"+impact+ahead;
      }
      if(!b)return "分国数据不完整，暂不计算贡献和集中度。"+impact;
      const top=change<0?b.min:change>0?b.max:null;
      const ru=k==="doc"&&a.ru.change*a.ru.rest<0?"俄罗斯与其余合作国变化相反。":"";
      return (top?top.name+"是本月最大"+short(change)+"国。":"本月合计持平。")+ru+impact;
    }
    function panel(a){
      if(!a)return '<aside class="metricBox">暂无有效产量数据。</aside>';
      const {k,b}=a,us=k==="us",n=us?"4 周":"3 个月";
      const entry=(name,v)=>`<div><dt>${name}</dt><dd>${v}</dd></div>`;
      const change=(name,v)=>entry(name,signedOutput(v));
      const pair=d=>d?d.name+" "+signedOutput(d.v):"—";
      const pos=entry("近五年分位",percent(a.rank))+change("距历史峰值",a.gap);
      let extra="",head="";
      if(k==="world"){
        head="STEO 预测变化 · 较 "+a.date;
        extra=a.forecast.map(f=>entry(f.n+" 个月",signedOutput(f.v)+(finite(f.v)?" · "+flow(f.side):""))).join("");
      }else if(us){
        head="周度趋势";
        extra=change("四周均值变化",a.smooth)+change("近 13 周",a.quarter)+change("超季节性变化",a.excess);
      }else{
        head="成员国增减产";
        extra=b?entry("增 / 减 / 平",b.up+" / "+b.down+" / "+b.flat+" 国")+
          entry("最大增产",pair(b.max))+entry("最大减产",pair(b.min))+
          entry("减产集中度",percent(b.concentration))+entry("净减产贡献率",percent(b.share)):"分项缺失";
        if(a.ru)extra+=entry("俄罗斯产量",level(a.ru.value)+" · "+percent(a.ru.portion))+
          change("俄罗斯月变化",a.ru.change)+change("其余合作国",a.ru.rest)+change("俄近 3 个月",a.ru.recent)+entry("与 OPEC",a.match);
      }
      return `<aside class="metricBox prodFacts">
        <header><small>${k==="world"||us?titles[k]:"成员国合计"} · ${a.date}</small>${badge(a.signal)}</header>
        <strong>${level(a.value)} <small>百万桶/日</small></strong>
        <dl>${change(us?"周变化":"月变化",a.change)}${entry(n+"均值",level(a.average))}
          ${change("近 "+n,a.recent)}${change(us?"较 52 周前":"同比变化",a.year)}
          ${us||k==="world"?pos:""}</dl>
        ${k==="world"?'<div class="partValues">'+a.parts.map((v,i)=>'<span>'+["OPEC","合作国","其他"][i]+' <b>'+level(v)+'</b></span>').join("")+'</div>':""}
        <h4>${head}</h4><dl class="prodExtra ${us||k==="world"?"trendRows":"memberRows"}">${extra}</dl>
        <p><b>基本面解读　</b>${explain(a)}</p></aside>`;
    }
    function attribution(items){
      const {world:w,other,opec,doc}=items;
      const parts=[opec,doc,other];
      if(!w||!finite(w.change)||parts.some(p=>!finite(p?.change)))return "同月分项不齐，暂缓归因。";
      if(Math.abs(w.change)<0.0005)return "本月全球产量基本持平。";
      const lead=parts.sort((a,b)=>(b.change-a.change)*Math.sign(w.change))[0];
      const opposite=parts.filter(p=>p.change*w.change<0);
      const offset=opposite.reduce((a,p)=>a+p.change,0);
      return "全球当月"+short(w.change)+"主要来自 "+titles[lead.k]+"（"+signedOutput(lead.change)+"）"+
        (Math.abs(offset)>=0.0005?"，"+opposite.map(p=>titles[p.k]).join("、")+"（"+signedOutput(offset)+"）部分抵消该变化。":"。");
    }
    function attributionPanel({items,warnings}){
      const parts=["opec","doc","other"].map(k=>`<span>${titles[k]} <b>${signedOutput(items[k]?.change)}</b></span>`).join("");
      return `<div class="outputAttribution"><div class="supplySteps"><b>${items.world?.date||"—"} · 月变化</b>${parts}<strong>全球 ${signedOutput(items.world?.change)}</strong></div>
        <p class="balanceContext">${attribution(items)}</p>
        ${warnings.length?`<p class="supplyAlert">${warnings.join("　")}</p>`:""}</div>`;
    }
    const outputRules=`
          <p>仅全球历史产量确定当前方向。OPEC、非 OPEC 合作国、其他产油国用于归因。美国包含在全球数据中，周报与库存独立观察。红色偏多、绿色偏空均指对油价的供给影响。</p>
          <p>月度将 1、3、12 个月的变化分别除以前期同跨度样本标准差，限于 ±3，按 40%、40%、20% 加权后取反。美国使用最近四周均值相对前四周均值的变化和 13 周变化，权重 60%、40%。以此前最多 60 月或 260 周为参考，每项至少 24 月或 52 周，缺样本或波动为零时暂不判断。正值偏多，负值偏空，绝对值低于 0.3 为中性，达到 1 为明显。</p>
          <p>STEO 预测与最新历史月对比，变化达到对应历史波动的 0.3 倍判为收紧或扩张。当前与未来 3 个月同向则加强，反向提示短中期分化，6、12 个月独立观察。预测路径不代表历次预测修订。分位采用最近最多五年有效值，峰值为已有历史最高值。</p>
          <p>最大减产国的减产量除以所有减产国减产量为集中度，除以组织净减产量为净贡献率，后者可能超过 100%。组织无净减产时不展示净贡献率。集中度超过 70% 且总减产至少为月波动的 0.3 倍、联盟双方反向且均达 0.3 倍、全球月或美国周变化超过两倍波动、预测反转时提示。</p>
    `;
    return {assess,breadth,inventory,model,attributionPanel,outputRules,panel,grade,outlook,alerts};
  })();
