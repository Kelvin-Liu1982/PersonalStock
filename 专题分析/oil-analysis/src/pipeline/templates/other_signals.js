    // Descriptive, read-only shock signals. Neither scores nor forward returns enter direction.
    const signals=(()=>{
      const result=(label,reason,side=0)=>({label,reason,side});
      const wait=why=>result("暂不判断",why,null);
      const badge=v=>`<span class="direction ${v.side>0?"bull":v.side<0?"bear":"mixed"}">${v.label}</span>`;
      const horizons=[5,20,60],follow=[1,3,5,10,20];
      function issue(a,n){
        const r=a.latest,b=a.rows.at(-1-n);
        if(!b||!r||a.rows.slice(-n).some(t=>!finite(t.ret)))return "有效收益不足 "+n+" 期或价格缺失。";
        if(Date.parse(a.end)-Date.parse(r.d)>5*day)return "原生价格落后行情超过 5 天。";
        if(Date.parse(r.d)-Date.parse(b.d)>(2*n+2)*day)return "观测跨度过长，等待连续样本。";
        return "";
      }
      function horizon(a,n){
        const error=issue(a,n);
        if(error)return wait(error);
        const rows=a.rows.slice(-n),base=a.rows.at(-1-n),move=ratio(a.latest.p,base.p);
        const events=rows.filter(t=>t.level),{up,down,count,extreme}=stats(rows);
        const net=events.reduce((v,t)=>v+t.ret,0);
        const total=events.reduce((v,t)=>v+Math.abs(t.ret),0);
        const share=total?net/total:0;
        const compound=100*(events.reduce((v,t)=>v*(1+t.ret/100),1)-1);
        const evidence=`Brent ${pc(move)}，上涨跳变 ${up} 次，下跌 ${down} 次。`;
        const direction=Math.sign(up-down);
        const make=(label,reason,side)=>({...result(label,reason,side),n,move,up,down,count,extreme,share,compound,evidence,start:base.d});
        if(!count)return make("正常波动","窗口内没有超过跳变阈值的交易日。");
        if(!direction||direction*share<.1-1e-10){
          const both=events.some(t=>t.level===3&&t.ret>0)&&events.some(t=>t.level===3&&t.ret<0);
          return make(both?"双向剧烈震荡":"方向分化","跳变次数与幅度未共同确认单一方向。");
        }
        if(direction*move<=-1+1e-10)return make(direction>0?"上涨冲击回吐":"下跌冲击修复","窗口累计走势与跳变优势方向相反。");
        if(direction*move<1-1e-10)return make("方向待确认","累计价格变化尚未确认跳变方向。");
        return make(direction>0?"上行冲击占优":"下行冲击占优","跳变次数、幅度及累计价格变化同向。",direction);
      }
      function strength(a){
        const error=issue(a,40);
        if(error)return wait(error);
        const t=a.latest,b=a.rows.at(-21),d=t.count-b.count,e=t.extreme-b.extreme;
        const label=d>=2&&e>=0?"冲击快速增强":d<=-2&&e<=0?
          (t.count<=b.count/2&&t.extreme===0?"冲击明显消退":"冲击边际缓解"):
          t.countRank>=80||t.extreme>=2?"冲击高位维持":t.count<=1?"正常波动":"冲击强度分化";
        return result(label,`前后两个 20 期窗口，跳变由 ${b.count} 次变为 ${t.count} 次，极端事件由 ${b.extreme} 次变为 ${t.extreme} 次。当前跳变频率 ${vol(t.freq)}。`);
      }
      function volatility(a){
        const error=issue(a,60);
        if(error)return wait(error);
        const {rv5:x,rv20:y,rv60:z,negative:q}=a.latest;
        const expanding=x>y&&y>z;
        const label=expanding?(q>=55?"下行波动扩张":q<=45?"上行波动扩张":"双向波动扩张"):
          x<y&&y>=high?"高波动边际回落":x<y&&y<z?"波动逐步回落":y>=high?"高波动维持":"波动结构分化";
        return result(label,`5、20、60 期年化波动率分别为 ${vol(x)}、${vol(y)}、${vol(z)}。`+
          (finite(q)?`下跌贡献 ${vol(q)} 的收益平方。`:"窗口收益均为零。")+(x<y&&y>=high?"短期波动放缓，20 期仍在预警区。":""));
      }
      function outcome(a,t,n){
        const base=a.rows[t.i-1]?.p,next=a.rows[t.i+n];
        if(!next)return {label:"待观察"};
        const change=forward(a,t,n);
        if(!finite(change)||!finite(base)||a.rows.slice(t.i+1,t.i+n+1).some(r=>!finite(r.ret)))return {label:"样本缺失",change:null};
        const up=t.ret>0,sign=up?1:-1;
        const label=sign*(next.p-base)<0?(up?"上涨反转":"下跌反转"):
          change===0?"持平":sign*change>0?(up?"上涨延续":"下跌延续"):(up?"上涨回吐":"下跌修复");
        return {label,change};
      }
      function recent(a){
        const error=issue(a,20);
        if(error)return wait(error);
        const t=a.events.at(-1);
        if(!t||a.latest.i-t.i>=20)return result("暂无近期冲击","最近 20 期内没有可跟踪的跳变。");
        const age=a.latest.i-t.i,post=age?outcome(a,t,age):{label:"待观察"};
        return result(post.label,`${t.d} ${kind(t)} ${pc(t.ret)}。`+
          (age?`此后 ${age} 期累计 ${pc(post.change)}，跳变前价格 ${fmt(a.rows[t.i-1].p,2)} 美元/桶。`:"尚无后续观测。"));
      }
      function combine(short,main,intensity,rv){
        if(main.side==null)return main;
        if(short.side==null)return wait(short.reason);
        if(main.side*short.side<0)return result("短中期分化","近 5 期与 20 期冲击方向相反，等待更多有效观测。");
        if(!main.side){
          if(main.label==="正常波动"&&rv.label==="高波动维持")return result("高风险维持","窗口无跳变，但已实现波动仍处于预警区。");
          return result(main.label,main.reason);
        }
        const strong=short.side===main.side&&intensity.label==="冲击快速增强"&&
          rv.label===(main.side>0?"上行波动扩张":"下行波动扩张");
        const label=strong?(main.side>0?"上行冲击强化":"下行冲击强化"):main.label;
        return result(label,`近 20 期跳变日复合收益 ${pc(main.compound)}，同期 Brent ${pc(main.move)}。`+
          (short.side===main.side?"短期与中期方向一致。":"短期尚未确认中期方向。"),main.side);
      }
      // Compare today's signals only. Do not attach them to historical event dates.
      function context(s){
        const world=analysis.supply(s).items.world,demand=analysis.demandView(s);
        const geoNow=analysis.geoView(s).signals,macroNow=analysis.macroView(s).signals.state;
        const end=s.kpis.latest_date.slice(0,7),month=world?.date;
        const fresh=month&&month<=end&&month>=monthStart(s.kpis.latest_date,2).slice(0,7);
        const flow=fresh?world.signal.side:null;
        const side=demand.physical.side;
        return [
          ["供给侧",month,flow,flow==null?"全球产量缺失或过期":flow>0?"全球供给趋紧":flow<0?"全球供给扩张":"全球供给中性"],
          ["需求侧",[demand.short.date,demand.medium.date].filter(Boolean).join(" / "),side,
            side==null?"实物需求待确认":side>0?"美中实物需求偏强":side<0?"美中实物需求偏弱":"美中实物需求分化"],
          ["地缘政治",geoNow.m?.end,geoNow.state.side,geoNow.state.label],
          ["宏观金融",macroNow.end,macroNow.side,macroNow.label]
        ];
      }
      function evaluate(a,s=STATE){
        const periods=horizons.map(n=>horizon(a,n)),[short,main,long]=periods;
        const intensity=strength(a),rv=volatility(a),price=recent(a);
        const state=combine(short,main,intensity,rv),warnings=[];
        const evidence=s?.kpis?.latest_date?context(s):[];
        if(state.side*long.side<0)warnings.push("60 期与主方向相反。");
        if(a.score?.v===100)warnings.push("模型评分已封顶，次数变化需单独观察。");
        if(state.side&&evidence.some(t=>t[2]*state.side<0))warnings.push(evidence.filter(t=>t[2]*state.side<0).map(t=>t[0]).join("、")+"与价格冲击方向相反。");
        if(state.side&&intensity.label==="冲击边际缓解")warnings.push("跳变频率回落，方向占优不代表冲击加速。");
        if(state.side==null)warnings.push("组合暂停，核对行情日期与价格完整性。");
        const freq=main.side==null?main:result(main.label,`近 20 期跳变 ${main.count} 次，其中极端 ${main.extreme} 次。跳变日复合收益 ${pc(main.compound)}。`+main.reason,main.side);
        return {periods,state,intensity,rv,price,evidence,warnings,items:{score:intensity,price,freq,rv}};
      }
      function summary(a){
        const {state,periods,intensity,rv,warnings}=a.signals;
        const label=state.side==null?"暂不判断":state.side>0?"偏多观察":state.side<0?"偏空观察":state.label==="正常波动"?"中性":"待确认";
        return `<section id="otherSummary"><div class="geoHeadline"><b>价格冲击组合 · 对油价影响</b>${badge({...state,label})}
          <strong>${state.label===label?"":state.label}</strong><small>截至 ${a.latest?.d||"—"} · 独立展示，不计入评分</small></div>
          <p class="geoWhy">${state.reason}</p>
          <div class="horizonRows">${periods.map((v,i)=>`<div><header><b>${["短期","中期","较长期"][i]} · ${horizons[i]} 期</b>${badge(v)}</header><p>${v.evidence||v.reason}</p></div>`).join("")}</div>
          <div class="geoEvidence"><p><b>冲击强度</b>　${intensity.label}</p><p><b>波动结构</b>　${rv.label}</p></div>
          ${warnings.length?`<p class="supplyAlert">关注　${warnings.join(" ")}</p>`:""}
          <details class="signalRules"><summary>组合规则、观察窗口与局限</summary>
          <p>5、20、60 期均为回看窗口，采用最新原生数据，不随图表缩放改变。20 期决定主方向，5 期明确反向时暂停定向。上涨与下跌跳变次数须有一方占优，且该方绝对涨跌幅合计至少占 55%，窗口累计收益同向达到 1% 才确认。复合收益仅连乘跳变日收益。</p>
          <p>相邻两个 20 期窗口比较，次数增减至少 2 次且极端次数未反向才判断增强或缓解。减半且无极端事件视为明显消退。否则次数分位达到 80% 或极端至少 2 次视为高位。RV5 ＞ RV20 ＞ RV60 表示扩张，收益平方贡献达到 55% 的一侧占优。短中期一致、冲击快速增强且同向波动扩张才标记强化。</p>
          <p>事件复盘以跳变当日为基点，跨过跳变前价格才标记反转。后续收益只供复盘。行情滞后超过 5 天、缺失收益或窗口跨度超过期数 × 2 ＋ 2 天时暂停对应判断。观察规则未经收益回测。</p></details></section>`;
      }
      function detail(a,k,rows){
        let v=a.signals.items[k];
        if(k==="cal"){
          const st=stats(rows);
          v=!st.n?wait("所选日期无有效收益。"):result("所选区间",`${st.n} 个有效收益日中有 ${st.extreme} 次极端跳变，最长连续跳变 ${st.longest} 期。${st.longest>=2?"相邻跳变可能来自同一轮冲击，不能按次数推断外部事件数量。":"未出现连续跳变。"}`);
        }
        return `<section class="geoReading"><header><b>基本面解读</b>${badge(v)}</header><p>${v.reason}</p></section>`;
      }
      return {evaluate,summary,detail,combine,horizon,outcome,follow,strength,volatility};
    })();
