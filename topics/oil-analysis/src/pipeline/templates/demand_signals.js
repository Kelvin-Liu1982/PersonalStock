  // Physical demand is evaluated once per render, independently of chart filters and scores.
  const demandSignals=(()=>{
    const result=(side,reason,date="",label)=>({side,date,reason,
      label:label??(side===null?"暂不判断":side>0?"偏多":side<0?"偏空":"方向待确认")});
    const missing=(reason,date)=>result(null,reason,date);
    const polarity=(v,n=2)=>finite(v)?Math.sign(Number(v.toFixed(n))):null;
    const agree=(a,b)=>a==null||b==null?null:a===b?a:0;
    const monthBefore=(m,n)=>monthStart(m+"-01",n).slice(0,7);
    const dated=(d,end,days)=>!!d&&d<=end&&Date.parse(end)-Date.parse(d)<=days*day;
    const recent=(m,end,n)=>!!m&&m<=end.slice(0,7)&&m>=monthBefore(end.slice(0,7),n);
    const monthLabel=(a,b)=>a===b?a||"缺期":[a||"缺期",b||"缺期"].join(" / ");
    function us(use,inv,util,end,period){
      const date=monthLabel(use?.date,inv?.date);
      const aligned=use?.date===inv?.date&&dated(use?.date,end,14);
      const u=direction("gasSupplied",use),g=direction("gasinv",inv);
      const refinery=()=>{
        if(!dated(util?.date,end,14)||!finite(util.gap))return missing("周报过期或同期样本不足。",util?.date);
        const side=polarity(util.gap,1);
        const why=side>0?"炼厂用油强于同期，但成品油供应也可能增加。":side<0?"加工活动偏低，原油投入可能减少，也需留意检修影响。":"开工率接近同期水平。";
        return result(side,"开工率较同期 "+delta(util.gap,1," 个百分点")+"。"+why+"只作交叉验证。",util.date);
      };
      const plant=period&&util?.date!==period?missing("最新周缺少开工率，暂停交叉验证。",util?.date):refinery();
      let signal;
      if(period&&(use?.date!==period||inv?.date!==period))signal=missing("最新周 "+period+" 数据不齐，等待同周汽油库存和表观需求。",date);
      else if(!aligned)signal=missing("汽油库存与表观需求不同周，或周报缺失、超过 14 天。",date);
      else if(u.side==null||g.side==null)signal=missing("相邻周报或同期配对样本不足。",date);
      else{
        const four=polarity(use.fourGap);
        const side=agree(u.side,g.side);
        const conflict=side&&four&&side!==four;
        let text=conflict?"最近一周与近四周需求偏离方向相反，等待后续周报。":
          side>0?"需求强于季节性且库存偏紧，可能带动炼厂补充原油。":
          side<0?"需求弱于季节性且库存偏高，后续炼厂采购可能承压。":
          u.side*g.side<0?"库存与表观需求指向相反，需核对供应和进出口变化。":"库存与表观需求未同时确认方向。";
        if(plant.date===use.date&&plant.side>0&&side<0)text+="开工偏高，库存压力也可能来自供应。";
        if(plant.date===use.date&&plant.side<0&&side>0)text+="开工偏低，库存偏紧也可能来自供应。";
        const evidence=finite(use.fourGap)?"近四周需求较同期 "+delta(use.fourGap,2,"%")+"。":"近四周缺少可比样本。";
        signal=result(conflict?0:side,evidence+text,date);
      }
      return {signal,util:plant};
    }
    function domestic(s,proc,end){
      const rows=chinaRates(proc,s),m=[...rows.keys()].at(-1);
      if(!recent(m,end,2)||m>=end.slice(0,7))return missing("缺少近两个月已结束月份的数据。",m);
      const now=rows.get(m),prev=rows.get(monthBefore(m,12));
      if(now.joint||now.estimate||prev?.joint||prev?.estimate)return missing("当期或上年同期含合并值或预估值，暂不作单月比较。",m);
      if(!(prev?.value>0))return missing("上年同月没有有效基数。",m);
      const yoy=(now.value/prev.value-1)*100,side=polarity(yoy);
      const why=proc?(side>0?"炼厂原油投入增加，支持加工需求。":side<0?"原油加工强度低于去年同期，炼厂用油偏弱。":"加工强度与上年同期接近。"):
        (side>0?"到港采购增加，需区分炼厂消耗和补库。":side<0?"到港采购减少，也可能受到船期或库存调整影响。":"采购量与上年同期接近。");
      const prior=rows.get(monthBefore(m,1));
      const mom=prior?.value>0&&!prior.joint&&!prior.estimate?(now.value/prior.value-1)*100:null;
      return {...result(side,"日均量同比 "+delta(yoy,2,"%")+"。"+why,m),yoy,mom};
    }
    function china(p,i){
      const date=monthLabel(p.date,i.date);
      if(p.date!==i.date)return missing("加工与进口最新月份不同，等待同期数据。",date);
      const side=agree(p.side,i.side);
      if(side==null)return missing("加工或进口缺少可比的实际同比数据。",date);
      const why=side>0?"加工和进口同步增加，原油采购与炼厂消耗相互印证。":
        side<0?"加工和进口同步减少，炼厂消耗与外部采购均弱于上年同期。":
        i.side>0&&p.side<0?"进口增长但加工下降，可能涉及补库或到港集中。":
        i.side<0&&p.side>0?"加工增长但进口下降，需核对库存消耗和国内供应。":"加工与采购未形成一致变化。";
      const rebound=side&&polarity(p.mom)===-side&&polarity(i.mom)===-side;
      const comparison=rebound?(side<0?"两项环比回升，但仍低于上年同期。":"两项环比回落，但仍高于上年同期。"):why;
      return result(side,"日均加工同比 "+delta(p.yoy,2,"%")+"，进口同比 "+delta(i.yoy,2,"%")+"。"+comparison,date);
    }
    function manufacturing(s,end){
      const ms=s.pmiMonths||[],m=ms.at(-1),i=ms.length-1;
      if(!recent(m,end,2)||ms[i-1]!==monthBefore(m,1))return missing("PMI 过期或缺少相邻月份。",m);
      const values=[s.pmiUS,s.pmiChina,s.pmiEuro];
      if(!values.every(a=>finite(a?.[i])&&finite(a[i-1])))return missing("缺少中、美、欧元区同月或上月数据。",m);
      const votes=values.map(a=>agree(polarity(a[i]-50,1),polarity(a[i]-a[i-1],1)));
      const up=votes.filter(x=>x>0).length,down=votes.filter(x=>x<0).length;
      const side=up>=2?1:down>=2?-1:0;
      return result(side,up+" 个经济体扩张且改善，"+down+" 个收缩且走弱。"+(side>0?"制造业用油预期改善。":side<0?"工业用油预期承压。":"制造业景气尚未形成多数同向变化。"),m);
    }
    function forecast(s,end){
      const ms=s.imfWoeMonths||[],m=ms.at(-1),j=ms.length-1;
      if(!recent(m,end,3)||ms[j-1]!==monthBefore(m,3))return missing("WEO 报告过期或缺少相邻期次。",m);
      const years=forecastData.yearsOf(s,/^imfWoe(\d{4})Growth$/).filter(y=>y>=end.slice(0,4)&&+y<=+end.slice(0,4)+1);
      const changes=years.map(y=>{
        const a=s["imfWoe"+y+"Growth"];
        return difference(a?.[j],a?.[j-1]);
      });
      if(!years.length||!changes.every(finite))return missing("缺少有效目标年度的相邻预测。",m);
      const signs=changes.map(v=>polarity(v,1)).filter(Boolean);
      const side=signs.length&&new Set(signs).size===1?signs[0]:0;
      return result(side,years.map((y,i)=>y+" 年 "+delta(changes[i],1," 个百分点")).join("，")+"。"+
        (side>0?"增长预期上修，为油品需求提供潜在支撑。":side<0?"增长预期下修，需留意需求放缓。":"预测持平或修订方向分化。"),m);
    }
    function combine(a,b){
      const side=agree(a.side,b.side);
      if(side==null)return missing("美国或中国实物数据不足，暂停组合判断。");
      if(side)return result(side,side>0?"美国汽油消化与中国炼厂采购同步增强，对原油需求形成支撑。":"美国汽油消化与中国炼厂采购均偏弱，原油需求对油价的支撑减弱。");
      return a.side*b.side<0?result(0,"美国与中国实物指标方向相反，暂不外推全球趋势。","","区域分化"):
        result(0,"两地实物指标尚未同时确认方向，等待新一期数据。");
    }
    function model(s=STATE){
      const end=s.kpis.latest_date;
      const week=k=>seasonal(k,s)?.current;
      const {signal:short,util}=us(week("gasSupplied"),week("gasinv"),week("util"),end,s.eiaDates?.at(-1));
      const cnproc=domestic(s,true,end),cnimp=domestic(s,false,end),medium=china(cnproc,cnimp);
      const pmi=manufacturing(s,end),gdp=forecast(s,end);
      const lead=agree(pmi.side,gdp.side);
      const forward=result(lead,"PMI "+pmi.label+"，WEO "+gdp.label+"。"+(lead==null?"宏观数据缺期或过期，暂不推断远期方向。":
        lead>0?"制造业扩张改善，全球增长预期也在上修，远期用油预期转强。":
        lead<0?"制造业收缩加深，全球增长预期也在下修，远期用油预期承压。":
        "制造业景气与增长预测未同时确认方向。"),monthLabel(pmi.date,gdp.date));
      const ix=(s.sessions?.wti||[]).filter(i=>s.dates[i]<=end&&finite(s.crack?.[i]));
      const last=ix.at(-1),change=difference(s.crack?.[last],s.crack?.[ix.at(-6)]);
      const crack=result(null,(!dated(s.dates?.[last],end,14)?"交易日数据已过期。":finite(change)?"近 5 个交易日价差"+(change>0?"扩大 ":change<0?"收窄 ":"持平 ")+fmtNum(Math.abs(change),2)+" 美元/桶。":"交易日样本不足。")+
        "零售价更新较慢，WTI 波动也能改变价差，不单独推断消费强弱。",s.dates?.[last],"仅观察");
      const physical=combine(short,medium);
      const warnings=[];
      if(short.side*util.side<0&&short.date===util.date)warnings.push("美国炼厂开工与汽油消化方向相反，关注后续开工调整。");
      if(physical.side*forward.side<0)warnings.push("宏观预期与实物需求方向相反，关注下一期 PMI 和 WEO 修订。");
      if([short,medium,forward].some(a=>a.side==null))warnings.push("部分判断已暂停，请核对报告期与数据完整性。");
      return {end,physical,short,medium,forward,warnings,items:{util,crack,cnproc,cnimp,pmi,gdp}};
    }
    function summary(a){
      const panels=[["美国汽油 · 1–4 周",a.short],["中国加工与进口 · 1–3 个月",a.medium],["宏观预期 · 3–6 个月",a.forward]];
      return `<div class="supplySteps"><b>需求组合 · 对油价影响</b>${badge(a.physical)}
        <span>${a.physical.reason}</span><small>基准日 ${a.end} · 不计入风险评分</small></div>
        <div class="horizonRows">${panels.map(([title,v])=>`<div><header><b>${title}</b>${badge(v)}</header>
        <small>${v.date||"缺少报告期"}</small><p>${v.reason}</p></div>`).join("")}</div>
        ${a.warnings.length?`<div class="supplyAlert">关注　${a.warnings.join(" ")}</div>`:""}
        <details class="signalRules"><summary>判断规则、数据时效与局限</summary>
        <p>组合只看美国汽油和中国加工与进口，两组同向才给出偏多或偏空。周、月数据各取最新有效期，日期见各栏。期限为观察窗口，方向指需求对油价的可能影响，未经收益回测。顶部时间筛选只改变图表。</p>
        <p>美国采用同周汽油库存与表观需求的季节性判断。两者都要满足水平和超季节性周变化同向，且对油价影响一致。近四周需求相对同期的偏离若与结论相反，降为待确认。开工率按同期偏离交叉验证，零售端价差只观察。周报超过 14 天暂停判断。</p>
        <p>中国按同月日均加工量与日均进口量的同比方向判断。缺上年基数、含预估或合并值时暂停。采用近两个已结束月份内的数据。加工和进口不分别计票。</p>
        <p>宏观仅供前瞻。至少两个经济体 PMI 高于 50 且环比上升，或低于 50 且下降，才确认制造业方向。WEO 比较同一目标年相邻两期的修订，持平不投票，反向修订相抵。两项同向才确认预期。PMI 超过两个月、WEO 超过三个月暂停。宏观日期依次为 PMI 月份与 WEO 期次。</p></details>`;
    }
    function readout(v,key){
      const scope={pmi:"中美欧整体",gdp:"全部有效目标年",cnproc:"日均同比",cnimp:"日均同比",util:"周度验证",crack:"日度价差"}[key];
      return `<section class="demandReading"><header><b>基本面解读 · ${scope}</b>${badge(v)}</header><p>${v.reason}</p></section>`;
    }
    return {model,us,combine,summary,readout};
  })();
