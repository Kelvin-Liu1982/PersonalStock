    // Direction is a read-only interpretation of physical and pricing evidence.
    // 地缘评分, inventories, capacity and positioning never add votes to a weighted sum.
    const signals=(()=>{
      const result=(label,reason,side=0)=>({label,reason,side});
      const wait=why=>result("暂不判断",why,null);
      const fresh=(date,end,days)=>!!date&&date<=end&&Date.parse(end)-Date.parse(date)<=days*day;
      const sign=(x,band)=>Math.abs(x)+1e-9>=band?Math.sign(x):0;
      const rate=(x,y)=>finite(x)&&y>0?100*(x/y-1):null;
      const weekApart=(r,p)=>r&&p&&Date.parse(r.d)-Date.parse(p.d)===7*day;
      function market(a){
        const {score,bw,ovx,term}=a.series;
        const lookup=rows=>new Map(rows.map(r=>[r.d,r]));
        const vol=lookup(ovx),spread=lookup(bw),curve=lookup(term);
        const common=score.filter(r=>vol.has(r.d)&&spread.has(r.d)&&finite(spread.get(r.d).brent)).slice(-6);
        const p=common[0],q=common.at(-1);
        if(common.length<6||!fresh(q.d,a.end,5)||!fresh(p.d,q.d,12))return null;
        const oil=rate(spread.get(q.d).brent,spread.get(p.d).brent);
        if(!finite(oil))return null;
        const move=map=>map.get(q.d).v-map.get(p.d).v;
        const v=move(vol),b=move(spread);
        const t=curve.get(q.d),old=curve.get(p.d);
        const problem=!t||!old?"期限结构与市场观察窗口缺少同日价格。":
          t.substitute||old.substitute?"对比端点含替代合约，暂停期限变化验证。":
          !t.contract||t.contract!==old.contract?"远月合约发生切换，暂停跨合约比较。":"";
        const diff=problem?null:move(curve);
        return {start:p.d,end:q.d,oil,v,b,diff,problem,front:t?.v,
          price:sign(oil,2),vol:sign(v,2),spread:sign(b,1),term:problem?null:sign(diff,1)};
      }
      function pressure(a){
        const rows=a.series.score,q=rows.at(-1),p=rows.at(-6);
        if(!p||q.d!==a.end||!fresh(p.d,q.d,12))
          return wait("近 5 个交易日评分覆盖不足。");
        const diff=q.v-p.v;
        const label=diff>0?(p.v<33?"风险重新积累":"风险强化"):
          diff<0?(p.v>=75?"高风险降温":"风险回落"):q.v>=75?"高风险维持":"风险持平";
        const shifts=Object.keys(factors).filter(k=>p.parts[k]!==q.parts[k])
          .map(k=>factors[k]+" "+(Number.isFinite(q.parts[k])&&Number.isFinite(p.parts[k])?delta(q.parts[k]-p.parts[k],2)+" 分":"覆盖变化"));
        return {...result(label,"近 5 个交易日 "+fmtNum(p.v,2)+" → "+fmtNum(q.v,2)+" 分，当前风险"+level(q.v)+"。"+
          (shifts.length?shifts.join("，")+"。":"各分项期初与期末相同。")+"压力变化不直接决定涨跌。"),diff,high:q.v>=75};
      }
      function pricing(m){
        if(!m)return wait("现货与 OVX 缺少近期共同观测。");
        const {price,vol,spread}=m;
        const text="Brent "+delta(m.oil,2,"%")+"，OVX "+delta(m.v,2," 点")+"，现货价差 "+delta(m.b,2," 美元/桶")+"。";
        const label=vol>0&&price<0?"下行波动升温":price>0&&spread>0?"供应风险定价升温":
          price<0&&spread<0?"风险定价回落":vol>0&&price>0?"上涨波动升温":vol<0?"波动预期下降":"定价方向待确认";
        return result(label,text);
      }
      function inventories(s){
        const [us,oecd]=supplyStudy.inventory(s),end=s.kpis.latest_date;
        const usableUS=fresh(us.date,end,14)&&finite(us.excess)&&us.signal.side!=null;
        const usableOECD=oecd.date&&oecd.date<end.slice(0,7)&&oecd.date>=monthStart(end,3).slice(0,7)&&finite(oecd.excess);
        const w=usableUS?us.signal.side:null;
        const o=usableOECD?-sign(oecd.excess,1):null;
        const conflict=w*o<0;
        const side=conflict?0:w||o||(w===0||o===0?0:null);
        const describe=v=>v==null?"缺少可比数据":v>0?"偏紧":v<0?"偏松":"中性";
        return {side,conflict,text:"美国商业原油（"+(us.date||"缺期")+"）"+describe(w)+
          (usableUS?"，超季节性周变化 "+delta(us.excess,2," 百万桶"):"")+"。OECD 商业库存（"+(oecd.date||"缺期")+"）"+describe(o)+
          (usableOECD?"，超季节性月变化 "+delta(oecd.excess,2," 百万桶"):"")+"。"};
      }
      function physical(m,inv){
        if(!m||m.problem)return wait(m?.problem||"缺少同日价格，无法验证近端变化。");
        const text=structure(m.front)+"，近远月价差变化 "+delta(m.diff,2," 美元/桶")+"。";
        if(inv.side==null)return wait(text+"缺少有效库存对照。");
        if(inv.conflict)return result("库存分化",text+"美国与 OECD库存指向不同。");
        if(m.term&&m.term===inv.side){
          if(m.term>0&&m.front>0)return result("实物偏紧",text+"库存偏紧与近端升水扩大相互印证。",1);
          if(m.term<0)return result(m.front<0?"近端偏松":"供应压力缓解",text+"库存偏松进一步印证近端压力减轻。",-1);
          return result("贴水收窄",text+"库存偏紧，但近端尚未升水。");
        }
        if(m.term*inv.side<0)return result("实物信号分化",text+(m.term<0?"库存仍偏紧，供应宽松尚未确认。":"库存偏松，近端走强尚未得到库存印证。"));
        return result("实物待确认",text+"价格和库存缺少一致变化。");
      }
      function buffer(cap){
        if(!cap||cap.stale)return wait("当前月份没有有效产能参考值。");
        const [p,q]=cap.outlook;
        const text=cap.ref+" "+(cap.ref>=cap.forecast?"预测参考":"参考")+" "+fmtNum(cap.value,2)+"，3 / 6 个月后 "+
          fmtNum(p.value,2)+" / "+fmtNum(q.value,2)+" 百万桶/日。";
        if(!finite(p.value)||!finite(q.value))return wait(text+"预测覆盖不足。");
        const low=CONST.spareLow;
        if(q.value<low)return result("缓冲偏低",text+"若再次发生供应中断，可用缓冲有限。",1);
        if(cap.value<low||p.value<low)return result("缓冲有望恢复",text+"若恢复兑现，供应冲击的影响可能减弱。",-1);
        return result("缓冲未低于阈值",text+"预测产能不等于实际增产。");
      }
      function funds(a,s){
        const rows=a.series.cot,r=rows.at(-1);
        if(!r||!fresh(r.d,a.end,14)||s.brentCotMeta?.fallback)return wait("持仓缺失、回退或超过 14 天，暂停拥挤与背离判断。");
        const sample=rows.filter(x=>x.d>monthStart(r.d,12));
        const pct=sample.length>=26?rank(r.v,sample.map(x=>x.v)):null;
        const extreme=pct!=null&&((pct>=90&&r.v>0)||(pct<=10&&r.v<0));
        const crowd=pct==null?"样本不足":extreme?(r.v>0?"净多拥挤":"净空拥挤"):
          pct<=10&&r.v>0?"净多处于低位":pct>=90&&r.v<0?"净空规模较低":"未见极端拥挤";
        const prev=rows.at(-2),weekly=weekApart(r,prev);
        const dir=weekly?Math.sign(r.v-prev.v):0;
        let streak=0;
        for(let j=rows.length-1;j>0&&dir;j--){
          if(!weekApart(rows[j],rows[j-1])||Math.sign(rows[j].v-rows[j-1].v)!==dir)break;
          streak++;
        }
        const brentDays=new Set(s.geoObservations?.brent||[]);
        const price=new Map(s.dates.flatMap((d,i)=>brentDays.has(d)?[[d,s.brent[i]]]:[]));
        const ret=weekly?rate(price.get(r.d),price.get(prev.d)):null;
        const divergence=finite(ret)&&sign(ret,2)*dir<0;
        const trend=!weekly?"相邻报告未相隔 7 天，暂停周数和背离判断。":(dir?"净持仓连续 "+streak+" 周"+(dir>0?"增加":"减少"):"净持仓周度持平")+"。"+
          (!finite(ret)?"统计日缺少同日油价。":divergence?"Brent 与净持仓反向变化，留意背离。":"未见明显价仓背离。");
        return {...result(crowd,"净持仓近一年分位 "+percent(pct)+"。"+trend+"拥挤不代表价格即将反转。"),pct,streak:weekly?streak:null,divergence,extreme};
      }
      function combine(m,pressure,physical,demand){
        if(!m)return wait("缺少可比市场价格，暂停组合判断。");
        const {price,vol,spread,term,front}=m;
        if(price<0&&vol>0&&spread<=0&&demand===-1&&physical.side===-1)
          return result("需求恐慌迹象","油价下跌、波动预期升温，实物偏松且需求侧偏弱，需警惕消费压力。",-1);
        if(price>0&&spread>0&&vol>=0&&physical.side===1)
          return result("供应冲击强化迹象","油价与区域价差同步走高，期限结构和库存也指向偏紧。",1);
        if(price<0&&spread<0&&term<0&&vol<=0)
          return result("风险溢价回吐迹象","油价下跌，区域与近远月价差同步收窄。"+(front>0?"近端仍有升水，边际降温不代表供应充裕。":"近端升水支撑有限。"),-1);
        if(price>0&&vol>0&&spread>=0&&term!==-1&&physical.side!==-1)
          return result("风险预期升温","油价与隐含波动率同升，供应冲击尚待实物数据确认。",1);
        if(term==null)return wait(m.problem);
        if(pressure.high&&pressure.diff===0&&!price&&!spread&&!vol&&!term)
          return result("高风险维持","风险压力仍高，市场价格没有进一步明显变化。");
        return result("信号分化","价格、波动预期和期限结构未形成足够一致的方向。");
      }
      function evaluate(a,s=STATE){
        const m=market(a),cap=capacity.buffer(s),inv=inventories(s);
        const risk=pressure(a),short=pricing(m),medium=physical(m,inv),long=buffer(cap),cot=funds(a,s);
        const demand=m?.vol>0&&m.price<0?analysis.demandView(s).physical.side:null;
        const state=combine(m,risk,medium,demand);
        const warnings=[];
        if(inv.conflict)warnings.push("美国周度和 OECD 月度库存指向不同。");
        if(m?.term*inv.side<0)warnings.push("期限与库存证据存在分化，留意后续库存报告。");
        if(cap&&!cap.stale&&cap.value<CONST.spareLow)warnings.push("当前产能缓冲偏低，仍需防范供应中断。");
        if(cot.extreme||cot.divergence)warnings.push("留意持仓集中或价仓背离带来的反转风险。");
        const items={score:risk,term:medium,cot,ovx:m?result(short.label,"同期 OVX "+delta(m.v,2," 点")+"，Brent "+delta(m.oil,2,"%")+"。隐含波动反映不确定性，方向需结合油价。"):short,
          bw:m?result(m.spread>0?"区域价差扩大":m.spread<0?"区域价差收窄":"区域价差变化有限",
            "共同窗口价差变化 "+delta(m.b,2," 美元/桶")+"。"+(m.spread>0?"国际原油相对走强，也需核对美国库存与运输成本。":m.spread<0?"Brent 相对 WTI 走弱，区域溢价下降。":"尚未达到变化阈值。")):short};
        return {m,state,risk,short,medium,long,cot,items,inv,warnings};
      }
      function summary(a){
        const {m,state,risk,short,medium,long,cot,inv,warnings}=a.signals;
        const tone=state.side>0?"偏多":state.side<0?"偏空":state.side==null?"暂不判断":"待确认";
        const horizons=[["短期 · 1–10 个交易日",short],["中期 · 1–3 个月",medium],["中长期 · 3–6 个月",long]];
        return `<section id="geoSummary">
          <div class="geoHeadline"><b>地缘组合 · 对油价影响</b>${badge({...state,label:tone})}<strong>${state.label}</strong>
          <small>${m?m.start+" 至 "+m.end:"截至 "+a.end} · 独立展示，不计入评分</small></div>
          <p class="geoWhy">${state.reason}</p>
          <div class="horizonRows">${horizons.map(([h,v])=>`<div><header><b>${h}</b>${badge(v)}</header><p>${v.reason}</p></div>`).join("")}</div>
          <div class="geoEvidence"><p><b>库存验证</b>　${inv.text}</p><p><b>资金观察</b>　${cot.label}</p></div>
          ${warnings.length?`<div class="supplyAlert">关注　${warnings.join(" ")}</div>`:""}
          <details class="signalRules"><summary>组合规则、观察窗口与局限</summary>
            <p>只观察市场定价与实物数据，无法据此确认冲突或供应中断的原因。期限为观察参考，规则未经收益回测。方向取最新资料，不随图表缩放改变。</p>
            <p>风险水平沿用 地缘评分，比较近 5 个 Brent 交易日。定价取 Brent、OVX 和现货价差最近 6 个共同观测的首尾，末日距行情不超过 5 天，跨度不超过 12 天。Brent 变化达到 2%、OVX 达到 2 点、各价差达到 1 美元/桶才视为明显变化。期限结构要求两端远月合约一致且无替代。</p>
            <p>油价和区域价差上行、波动未明显下降且实物偏紧，提示供应冲击强化。油价与波动同升且其他市场未明显反向，提示预期升温。油价与两项价差同时走低、波动未明显升温，提示溢价回吐。若油价跌、波动升、区域价差未扩大，且实物偏松和需求侧偏弱，才提示需求恐慌。地缘评分维持在 75 分及以上且四项变化有限时提示高风险维持，其他情况标注分化或暂停。</p>
            <p>实物验证沿用供给侧美国商业原油方向和 OECD 商业库存超季节性变化。美国周报超过 14 天、OECD 超过 3 个月或历史配对不足三年时不采用。OECD 偏离不足 1 百万桶视作中性。两者相反时不确认，单边有效时仅作一组旁证。产能只解释缓冲路径，预测并非实际增产。</p>
            <p>NYMEX 管理基金净持仓近一年至少 26 期才计算拥挤，净多且分位 ≥90% 或净空且分位 ≤10% 提示拥挤。只按相隔 7 天的统计日计算连续周数及与 Brent 涨跌幅达到 2% 时的背离。回退或超过 14 天暂停。资金不改变方向。地缘评分及其分项不重复加权。</p>
          </details></section>`;
      }
      function detail(a,k){
        const v=a.signals.items[k];
        return `<section class="geoReading"><header><b>基本面解读</b>${badge(v)}</header><p>${v.reason}</p></section>`;
      }
      return {evaluate,summary,detail,combine,physical,market,pressure,funds,buffer,inventories};
    })();
