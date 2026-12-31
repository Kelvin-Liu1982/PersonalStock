  // Read-only report comparisons. No score inputs or writes.
  const forecastSignals=(()=>{
    const {shift,sub,stats}=forecastData;
    const sign=(v,t)=>!finite(v)?null:Math.abs(v)<t?0:Math.sign(v);
    const amount=(v,n=2)=>finite(v)?delta(v,n):"—";
    const demandUnit=v=>finite(v)?amount(v*100,1)+" 万桶/日":"—";
    const priceUnit=v=>finite(v)?amount(v)+" 美元/桶":"—";
    const direction=v=>v===null?"缺基期":v>0?"上调":v<0?"下调":"变化有限";
    const missing=text=>({label:"待确认",side:null,text});
    function freshness(a,m,step=1){
      return !m?"无可比期":shift(m,2*step)<=a.end.slice(0,7)?"历史对照 · 待核验":"报告期观察";
    }
    function revision(a,y,m){
      const one=a.records.map(r=>r.change(y,m)),three=a.records.map(r=>r.change(y,m,3));
      if(!one.every(finite))return missing("需三机构同一目标年、同月及上月的完整预测。");
      const votes=one.map(q=>sign(q,.05)),up=votes.filter(q=>q>0).length,down=votes.filter(q=>q<0).length;
      const recent=stats(one).avg,trend=stats(three).avg;
      const vote=up>=2?1:down>=2?-1:0;
      const confirmed=vote&&sign(recent,.05)===vote&&sign(trend,.05)===vote&&three.filter(q=>sign(q,.05)===vote).length>=2;
      const label=confirmed?(vote>0?"需求预期改善 · 偏多":"需求预期走弱 · 偏空"):
        !vote&&!up&&!down?"修订有限":!finite(trend)?"近三期不足":up&&down?"修订分化":"趋势待确认";
      const text="本期均值修订 "+demandUnit(recent)+"，近 3 期累计 "+demandUnit(trend)+"。"+up+" 家上调，"+down+" 家下调，"+(3-up-down)+" 家变化有限。";
      return {label,text,side:confirmed?vote:finite(trend)?0:null,up,down,recent,trend};
    }
    function dispersion(a,y,m){
      const now=a.at(y,m);
      if(!finite(now.range))return missing("三机构缺少同期读数，暂停分歧比较。");
      const change=sub(now.range,a.at(y,shift(m,-1)).range);
      const levels=a.records.map(r=>r.get(y,m));
      const pos=levels.filter(q=>q>0).length,neg=levels.filter(q=>q<0).length;
      const label=!finite(change)?"缺少上期极差":change>0?"分歧扩大":change<0?"分歧收窄":"极差持平";
      const d=revision(a,y,m);
      const agreement=d.up===3||d.down===3?"三家修订同向":d.up&&d.down?"修订方向分化":d.up===undefined?"修订基期不足":"修订未全部同向";
      const sorted=a.records.slice().sort((r,b)=>r.get(y,m)-b.get(y,m));
      const gap=sub(now.avg,now.median);
      const skew=now.range>0&&Math.abs(gap)>=.2*now.range?
        (gap>0?sorted.at(-1):sorted[0]).name+" "+(gap>0?"高值拉高":"低值拉低")+"均值。":"";
      return {label,change,side:0,text:pos+" 家预计增长，"+neg+" 家预计收缩"+(3-pos-neg?"，其余持平":"")+"。"+agreement+"。极差较上期 "+demandUnit(change)+"。"+skew};
    }
    function recovery(a,y){
      const z=String(+y+1);
      const m=a.months.filter(d=>[y,z].every(yr=>finite(a.at(yr,d).avg))).at(-1);
      if(!m)return missing("缺少三家机构同一期的连续两年预测，无法判断恢复程度。");
      const first=a.at(y,m).avg,second=a.at(z,m).avg,sum=sub(first,-second);
      const label=first<0&&second>0?(sum<0?"低基数反弹 · 尚未恢复":sum===0?"恢复至基年水平":"低基数反弹 · 超过基年"):
        first<0&&second<0?"连续收缩":first>0&&second>0?"持续增长":second<0?"次年转弱":second>0?"次年回升":"次年持平";
      const below=a.records.filter(r=>sub(r.get(y,m),-r.get(z,m))<0).map(r=>r.name);
      const prev=shift(m,-1);
      const change=sub(sum,sub(a.at(y,prev).avg,-a.at(z,prev).avg));
      return {label,m,sum,change,text:z+" 年相对 "+(+y-1)+" 年日均需求 "+demandUnit(sum)+"，两年合计较上期 "+demandUnit(change)+"。"+
        (below.length?below.join("、")+" 仍低于基年。":"三家均不低于基年。")+(first<0&&second>0?"次年增量包含低基数影响。":"")};
    }
    function prices(p,y,m){
      const z=String(+y+1),first=p?.change(y,m),next=p?.change(z,m);
      const u=sign(first,1),v=sign(next,1);
      if(u===null||v===null)return missing("两目标年缺少相邻可比报告，暂停年度对照。");
      const label=u===v?(u>0?"两年同步上调":u<0?"两年同步下调":"两年变化有限"):
        y+" "+direction(u)+"，"+z+" "+direction(v);
      return {label,side:u===v?u:0,text:y+" 年修订 "+priceUnit(first)+"，"+z+" 年修订 "+priceUnit(next)+"。"};
    }
    function combine(d,p){
      const u=sign(d,.05),v=sign(p,1);
      if(u===null||v===null)return missing("缺少同一目标年及相邻报告的 EIA 需求或价格数据。");
      const label="需求"+direction(u)+" · 油价"+direction(v);
      if(!u||!v)return {label,side:0,text:"至少一项修订幅度有限，组合方向待确认。"};
      if(u===v)return {label,side:u,text:u>0?"需求改善与年均价上修一致，需求端偏多，需核对实际消费。":"需求走弱与年均价下修一致，需求端偏空，需核对库存积累。"};
      return {label,side:0,text:u<0?"需求与油价预期背离，需核查供应约束和风险溢价。":"需求与油价预期背离，需核查供应扩张或风险溢价回落。"};
    }
    function joint(a,y){
      const eia=a.records.find(r=>r.name==="EIA"),p=a.price;
      const m=a.months.filter(d=>finite(eia.get(y,d))&&finite(p.get(y,d))).at(-1);
      const d=eia.change(y,m),v=p.change(y,m),result=combine(d,v);
      const stale=m&&shift(m,2)<=a.end.slice(0,7);
      const cross=revision(a,y,m);
      return {...result,y,m,d,v,cross,stale:!!stale,side:stale?null:result.side};
    }
    function model(a){
      const y=a.now,z=String(+y+1);
      const annual=[y,z].map(yr=>joint(a,yr));
      return {annual,recovery:recovery(a,y),price:prices(a.price,y,a.price.latest)};
    }
    function path(k,series,labels){
      const us=k==="aeo",last=series.at(-1),prev=series.at(-2);
      if(!last)return missing("年度版本不足。");
      if(us){
        const high=series.find(t=>t.label==="高增长"),low=series.find(t=>t.label==="低增长");
        const spread=sub(high?.data.at(-1),low?.data.at(-1));
        return finite(spread)?{label:"美国消费情景",text:labels.at(-1)+" 年高低增长情景相差 "+fmtNum(spread,2)+" 百万桶/日。仅反映美国消费对增长假设的敏感性。"}:missing("高低增长情景未配齐。");
      }
      const i=last.data.findLastIndex(finite);
      if(i<1)return missing("缺少相邻年份的路径数据。");
      const step=sub(last.data[i],last.data[i-1]),change=sub(last.data[i],prev?.data[i]);
      if(!finite(step))return missing("缺少相邻阶段的需求水平。");
      const peak=Math.max(...last.data.filter(finite)),peakYear=labels[last.data.indexOf(peak)];
      return {label:labels[i-1]+"–"+labels[i]+" 年"+(step>0?"增长":step<0?"回落":"持平"),
        text:"最新版本末段 "+amount(step)+" 百万桶/日。"+(finite(change)?"末年较前版 "+amount(change)+" 百万桶/日。":"")+
          (step<0?"所列年份中 "+peakYear+" 年最高，尚不能确认长期拐点。":"仅描述已收录路径，未外推更远年份。")};
    }
    const routes=[["demand","season_demand","美国汽油供需"],["supply","sparecap","剩余产能"],["geo","study_geo_term","Brent 期限结构"],["macro","study_macro_dxy","广义美元"],["other","dk_other","突发与波动"]];
    function summary(a,paths){
      const s=analysis.outlook(a.source);
      const card=(title,label,body,side)=>`<div><span>${title}</span><strong class="${side>0?"fcUp":side<0?"fcDown":""}">${label}</strong><p>${body}</p></div>`;
      const horizons=s.annual.map(({m,y,label,text,d,v,cross,side})=>card(y+" 年 · EIA "+(m||"—")+" · "+freshness(a,m),label,
        (finite(d)&&finite(v)?"需求修订 "+demandUnit(d)+"，年均价修订 "+priceUnit(v)+"。":"")+text+
        (finite(cross.recent)?"三家平均修订 "+demandUnit(cross.recent)+"。":""),side));
      const [iea,opec]=paths;
      horizons.push(card("中长期 · 各自最新收录版","全球需求路径","IEA "+iea.label+"，OPEC "+opec.label+"。"+(iea.label==="待确认"||opec.label==="待确认"?"部分版本不足，暂停路径对照。":"期限和基准不同，不能据此认定全球需求见顶。")));
      const eia=a.records[2].latest,p=a.price.latest;
      const issue=a.metrics.find(t=>t.year===a.now)?.common;
      const consensus=dispersion(a,a.now,issue);
      const warning=eia&&p&&eia!==p?"EIA 需求收录至 "+eia+"，价格至 "+p+"，仅比较相同报告月。":"";
      return `<div id="fcSummary"><div class="corrReadHead"><b>预测组合与分期限研判</b><small>按行情年及次年固定展示 · 独立观察，不计入五维度评分</small></div>
        <div class="corrReadGrid">${horizons.join("")}</div>
        <div class="corrContext"><b>需求恢复 · ${s.recovery.m||"—"}</b><span>${s.recovery.label}。${s.recovery.text}</span></div>
        <p class="rnote"><b>${a.now} 年需求共识 · ${issue||"—"}</b>　${consensus.label}。${consensus.text}</p>
        <p class="rnote">${warning}年均价含已实现月份。历史对照只说明当期预期变化，不能确认供给冲击或推断当前现货方向。</p>
        <div class="fcLinks"><b>交叉验证</b>${routes.map(([tab,id,name])=>`<button class="corrRoute" data-fc-route="${tab}" data-target="${id}">${name} →</button>`).join("")}</div>
        <details class="signalRules"><summary>信号规则与使用限制</summary>
        <p>修订绝对值达到 5 万桶/日或 1 美元/桶才标记上调、下调。单项需求方向要求本期及近 3 期累计均有至少两家同向，且两个窗口的均值修订均达到同向阈值。近 3 期需要连续四份报告。阈值用于过滤小幅调整，未做收益回测。图中连续修订与机构数保留原始变化。</p>
        <p>预测水平按增量正负区分，极差衡量分歧。均值偏离中位数达到极差的 20% 时提示单家影响。两年累计值按相同报告月比较，无法拆分历史基数修订。EIA 组合使用同目标年、同报告月及其上月，需求与价格同向才给组合方向。三机构、IMF 和跨模块数据仅供核对，不投票、不加分。相隔两个发布周期起只展示历史结果。</p></details></div>`;
    }
    function detail(a,k,v,c,pathInfo){
      const y=c.fcYear,t=a.metrics.find(t=>t.year===y);
      let m=t?.common,result,step=1;
      if(pathInfo)result=pathInfo;
      else if(["iea","opec","aeo"].includes(k))return "";
      else if(k==="brent"||k==="imf"){
        const imf=k==="imf",p=imf?a.imf[c.fcEdition]:a.price;
        m=p?.latest;step=imf?3:1;
        result=prices(p,imf?c.fcEdition:m?.slice(0,4),m);
        if(imf)result.text+=" 宏观假设仅供对照，不与 Brent 合并。";
      }else if(k==="spread"&&v===3){
        result=recovery(a,y);m=result.m;
      }else if(k==="demand"&&v===1){
        const r=a.records.find(q=>q.name===c.fcAgency);
        if(a.mode==="latest"||!m)m=r.latest;
        const d=r.change(y,m),trend=r.change(y,m,3);
        result={label:r.name+" · "+direction(sign(d,.05)),text:"本期 "+demandUnit(d)+"，近 3 期累计 "+demandUnit(trend)+"。单家修订不能代表三家共识。"};
      }else if(!t?.same||!finite(t.avg)){
        result=missing("各家报告月份不同或数据不足，请切换同期报告核对。");m=null;
      }else if(k==="spread")result=dispersion(a,y,m);
      else if(k==="demand"){
        const positives=t.values.filter(q=>q>0).length,negatives=t.values.filter(q=>q<0).length;
        result={label:t.avg>0?"需求增长":t.avg<0?"需求收缩":"需求持平",
          text:y+" 年，"+positives+" 家预计增长，"+negatives+" 家预计收缩。"+(positives&&negatives?"机构对需求方向存在分歧，均值可能掩盖差异。":"增量水平与预测上调或下调应分开解读。")};
      }else if(k==="revision"&&v===2){
        const values=a.records.map(r=>r.change(y,m,6));
        result=values.every(finite)?{label:"近 6 期累计",text:"三机构平均修订 "+demandUnit(stats(values).avg)+"，其中 "+values.filter(q=>q>0).length+" 家上调，"+values.filter(q=>q<0).length+" 家下调。"}:missing("连续报告不足，暂停六期对比。");
      }else if(k==="revision"&&v===3){
        result={label:"连续修订",text:"连续期数用于判断预期变化是否持续。正值为上调，负值为下调，次数不代表修订幅度。"};
      }
      else result=revision(a,y,m);
      if(!result)return "";
      const stamp=pathInfo?"最新路径":m?m+" · "+freshness(a,m,step):"样本不足";
      return `<div class="fcReading"><small>${stamp}</small><b>${result.label}</b><p>${result.text}</p></div>`;
    }
    return {model,joint,combine,revision,dispersion,recovery,prices,path,summary,detail};
  })();
