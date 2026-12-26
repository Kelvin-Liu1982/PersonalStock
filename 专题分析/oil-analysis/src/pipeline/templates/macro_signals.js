    // Directional interpretation only. No writes to STATE or the pressure model.
    const signals=(()=>{
      const limits={5:[0.5,10,12],20:[1,20,40],60:[2,35,110]};
      const signal=(label,reason,side=0)=>({label,reason,side});
      const wait=reason=>signal("暂不判断",reason,null);
      const sign=(v,t)=>Math.abs(v)+1e-10>=t?Math.sign(v):0;
      const points=v=>delta(v,0," bp"),percent=v=>delta(v,2,"%");
      const age=(end,d)=>(Date.parse(end)-Date.parse(d))/day;
      const badge=v=>`<span class="direction ${v.side>0?"bull":v.side<0?"bear":"mixed"}">${v.label}</span>`;
      function check(a,rows,n,keys){
        const last=rows.at(-1),base=rows.at(-1-n);
        if(!base)return "有效观测不足 "+(n+1)+" 期。";
        if(keys.some(k=>a.source[k]?.cached))return "部分序列沿用缓存，等待独立刷新。";
        if(age(a.end,last.d)>7)return "最新观测距行情末日超过 7 天。";
        if(age(last.d,base.d)>limits[n][2])return "观测跨度过长，等待连续数据。";
        return "";
      }
      function combine(usd,long,short,n){
        const [u,b]=limits[n],x=sign(usd,u),l=sign(long,b),s=sign(short,b);
        const rates=l||s;
        if(l*s<0)return signal("长短端分化","长短端反向变化，"+(x>0?"美元走强带来计价压力。":x<0?"美元走弱缓解计价压力。":"美元变化有限。"));
        if(x*rates<0)return signal("汇率与利率分化","美元与利率指向相反，金融条件对油价的影响待确认。");
        if(!x)return rates?signal("美元待确认",rates>0?"利率上行，美元尚未同步走强。":"利率下行，美元尚未同步走弱。"):signal("中性","美元和利率变化均低于阈值。");
        if(!rates)return signal(x>0?"美元偏空":"美元偏多",x>0?"美元走强，非美元买家的采购成本可能上升。":"美元走弱，非美元买家的采购压力可能减轻。",-x);
        const driver=l&&s?"长短端利率均":l?"长端收益率":"隔夜资金利率";
        return x>0?signal("偏空","美元走强且"+driver+"上行，采购与融资成本可能同时上升。",-1):
          signal("偏多","美元走弱且"+driver+"下行，计价与融资压力可能同时减轻。",1);
      }
      function horizon(a,rows,n){
        const issue=check(a,rows,n,Object.keys(ids));
        if(issue)return wait(issue);
        const r=rows.at(-1),b=rows.at(-1-n);
        const usd=pct(r.usd,b.usd),long=bp(r.long-b.long),short=bp(r.short-b.short);
        if(!finite(usd))return wait("美元基期无效。");
        return {...combine(usd,long,short,n),usd,long,short,start:b.d,end:r.d,
          evidence:`美元 ${percent(usd)}，10Y ${points(long)}，DFF ${points(short)}。`};
      }
      function linkage(a,k){
        const rows=a.links[k],r=rows.at(-1);
        const issue=check(a,rows,60,k==="spread"?["dff","dgs10"]:[k]);
        if(issue)return wait(issue);
        if(![r.c20,r.c60].every(finite))return wait("有效变化不足或序列恒定，无法比较两个相关窗口。");
        const x=sign(r.c20,.3),y=sign(r.c60,.3);
        const label=!x||!y?"联动较弱":x!==y?"方向切换":x>0?"同向联动":"反向联动";
        const reason=`${names[k]} 与 Brent 的 20 / 60 期相关为 ${fmt(r.c20,2)} / ${fmt(r.c60,2)}。`;
        return signal(label,reason+(!x||!y?"至少一个窗口相关性较弱，单一指标解释有限。":x!==y?"两个窗口方向相反，近期关系不稳定。":"两个窗口方向一致，仍需结合原油供需。"));
      }
      function evaluate(a){
        const common=a.spread.flatMap(t=>{
          const usd=a.source.dxy?.values?.[t.d];
          return finite(usd)?[{...t,usd}]:[];
        });
        const horizons=windows.map(n=>horizon(a,common,n));
        const [short,state,long]=horizons;
        const x=a.dxy.at(-1),score=a.score.at(-1),r=a.spread.at(-1);
        const items={},warnings=[];
        const error=check(a,a.dxy,20,["dxy"]);
        if(error||!finite(x?.p20))items.dxy=wait(error||"美元变化率不可用。");
        else{
          const v=sign(x.p20,1),turn=sign(x.p5,.5)*v<0;
          items.dxy=signal(v>0?"计价偏空":v<0?"计价偏多":"计价中性",
            `美元近 20 期 ${percent(x.p20)}。`+(v>0?"非美元买家可能面临更高的换汇成本。":v<0?"非美元买家的换汇压力可能减轻。":"尚无明显汇率压力变化。")+(turn?"近 5 期动量已反向。":""),-v);
          if(turn)warnings.push("美元短期动量与 20 期方向相反。");
          if(x.alert)warnings.push("美元 5 期变化达到预警阈值，留意汇率波动。");
        }
        items.score=!score?wait("评分样本不足。"):
          signal(score.state+"压力","宏观压力 "+score.v.toFixed(2)+" 分。评分不作为第二个方向信号。");
        const rateViews={};
        for(const n of windows){
          const issue=check(a,a.spread,n,["dff","dgs10"]);
          const view=rateViews[n]={};
          if(issue)view.rates=view.spread=wait(issue);
          else{
            const {long:l,short:c,net}=r["attr"+n],s=-c;
            const ll=sign(l,10),ss=sign(s,10),move=ll||ss;
            view.rates=signal(ll*ss<0?"长短端分化":move>0?"利率上行":move<0?"利率下行":"变化有限",
              `近 ${n} 个共同观测期，10Y ${points(l)}，DFF ${points(s)}。`+
              (ll*ss<0?"短期资金成本与长端收益率走势相反，不能据此确认整体宽松或收紧。":move>0?"融资压力可能增加，也需关注增长预期。":move<0?"融资压力可能减轻，也需排查需求走弱。":"利率对成本的边际影响有限。"));
            const type=net>0?"走阔":net<0?"收窄":"持平";
            view.spread=signal("利差"+type,`近 ${n} 期利差 ${points(net)}，长端贡献 ${points(l)}，短端贡献 ${points(c)}。`+
              (l*c>0?"两端共同推动利差"+type+"。":l*c<0?"两端影响相互抵消。":"")+(r.v<0?"倒挂不能单独确认衰退。":"利差仅解释利率结构。"));
            if(n===5&&a.spread.slice(-5).some(t=>t.cross))warnings.push("利差近 5 期穿越零线，关注长短端变化来源。");
          }
        }
        const links=Object.fromEntries(Object.keys(names).map(k=>[k,linkage(a,k)]));
        const pair=a.links.dxy,b=pair.at(-21),t=pair.at(-1);
        let oil=check(a,pair,20,["dxy"]);
        if(!oil){
          const u=pct(t.v,b.v),v=pct(t.b,b.b);
          oil=finite(u)&&finite(v)?`截至 ${t.d} 的 20 个共同期，美元 ${percent(u)}，Brent ${percent(v)}。`:"缺少有效基期。";
          if(finite(u)&&finite(v)&&sign(u,1)*sign(v,2)>0)warnings.push("美元与油价同期同向变化，需核对库存、需求与供应扰动。");
        }
        if(short.side*state.side<0||state.side*long.side<0)warnings.push("不同期限的宏观方向相反，留意趋势切换。");
        if(state.side===null)warnings.push("组合暂停，评分及单项读数仍按各自日期展示。");
        if(state.end&&r.d!==state.end)warnings.push("组合截至 "+state.end+"，利率已更新至 "+r.d+"，后续变化尚未纳入组合。");
        return {state,horizons,items,rateViews,links,oil,warnings};
      }
      function summary(a){
        const {state,horizons,links,oil,warnings}=a.signals;
        const direction=state.side===null?"暂不判断":state.side>0?"偏多":state.side<0?"偏空":state.label==="中性"?"中性":"待确认";
        return `<section id="macroSummary">
          <div class="geoHeadline"><b>宏观组合 · 对油价影响</b>${badge({...state,label:direction})}
          <strong>${state.label===direction?"":state.label}</strong><small>${state.end?state.start+" 至 "+state.end+" · ":""}20 期主判断 · 独立展示，不计入评分</small></div>
          <p class="geoWhy">${state.reason}</p>
          <div class="horizonRows">${horizons.map((v,i)=>`<div><header><b>${["短期","中期","中长期"][i]} · ${windows[i]} 期</b>${badge(v)}</header>
            <p>${v.evidence||v.reason}</p></div>`).join("")}</div>
          <div class="geoEvidence"><p><b>油价对照</b>　${oil}</p><p><b>美元联动 · ${links.dxy.label}</b></p></div>
          ${warnings.length?`<div class="supplyAlert">关注　${warnings.join(" ")}</div>`:""}
          <details class="signalRules"><summary>组合规则、观察窗口与局限</summary>
            <p>美元、10Y 和 DFF 仅取共同原生观测日。5、20、60 期分别对应美元变化阈值 0.5%、1%、2%，利率阈值 10、20、35 bp，达到即触发。20 期决定主方向，其他期限用于观察变化。图表区间不影响研判。</p>
            <p>美元上涨偏空、下跌偏多。利率同向时加强解释，变化有限时仅标美元方向。长短端显著反向或与美元冲突时待确认。美元未达阈值时利率不单独定向。利差只作归因，宏观分与美元不重复使用。</p>
            <p>油价对照另按共同期计算，20 期美元和 Brent 同向且分别达到 1% 和 2% 时提示。20、60 期相关系数绝对值均达到 0.30 才比较方向。相关性不证明因果，也不参与定向。</p>
            <p>任一所需序列回退缓存、末日落后行情超过 7 天或窗口跨度分别超过 12、40、110 天时暂停对应判断。阈值为观察规则，未经收益回测，期限表示回看窗口。</p>
          </details></section>`;
      }
      function detail(a,k){
        const n=k==="spread"&&choices.macro_spread==="attr"?choices.macroAttr:
          k==="rates"&&choices.macro_rates==="change"?choices.macroRate:5;
        const v=k==="link"?a.signals.links[choices.macroFactor]:a.signals.rateViews[n][k]||a.signals.items[k];
        return `<section class="geoReading"><header><b>基本面解读</b>${badge(v)}</header><p>${v.reason}</p></section>`;
      }
      return {evaluate,summary,detail,combine};
    })();
