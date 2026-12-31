// 每个模块使用自己的已选口径。保持公司顺序，缺数时只比较有数据的公司。
const comparisons=(()=>{
  const pp=n=>money(n)+' 个百分点';
  const amount=n=>money(Math.abs(n))+' 亿';
  const signedRate=n=>signed(n)+'%';
  function spread(values,label){
    const rows=values.map((v,i)=>({v,name:group[i].name.replace(/^中国/,'')}))
      .filter(r=>Number.isFinite(r.v)).sort((a,b)=>b.v-a.v);
    if(rows.length<2)return label+'缺少同口径数据，暂不比较。';
    const scope=rows.length<group.length?'仅'+rows.map(r=>r.name).join('、')+'可比。':'';
    const gap=rows[0].v-rows.at(-1).v;
    if(gap<.005)return scope+label+'差距小于 '+pp(.01)+'。';
    const names=v=>rows.filter(x=>Math.abs(x.v-v)<.000001).map(x=>x.name).join('、');
    return scope+label+'，'+names(rows[0].v)+'比'+names(rows.at(-1).v)+'高 '+pp(gap)+'。';
  }
  function show(id,title,rows){
    const box=$('#'+id);
    box.parentElement.querySelector('.compareGuide').textContent=title;
    box.replaceChildren(...rows.map(([metric,note],i)=>{
      const article=el('article');
      article.append(el('h3',group[i].name.slice(2)),el('strong',metric),el('small',note));
      return article;
    }));
  }
  function valuation(data,period,label,target){
    const pass=data.filter(d=>d.v.limit>=d.v.price).map(d=>d.v.h.name);
    const ranked=data.map(d=>d.v).sort((a,b)=>b.irr-a.irr);
    const lead=ranked[0].irr-ranked[1].irr;
    const difference=lead<.005?'前两名年化回报相差不到 0.01 个百分点。':ranked[0].h.name+'年化回报最高，比'+ranked[1].h.name+'高 '+pp(lead)+'。';
    show('vCards',label+' · '+period+' 年，'+(pass.length?pass.join('、')+'达到':'三家均未达到')+'年化 '+pct(target)+' 的目标。'+difference,data.map(({v})=>{
      const gap=100*(v.limit/v.price-1);
      return ['买入上限 HK$'+v.limit.toFixed(3),'首年股息率 '+pct(v.yield)+' · '+(gap>=0?'已达标':'还需跌 '+pct(-gap))];
    }));
    carrierVisuals.valuation(data,period,label,target);
  }
  function dividends(data,target){
    const capacity=d=>100*d.supported/d.goal;
    const pass=data.filter(d=>d.supported>=d.goal).map(d=>d.c.name.slice(2));
    show('verdict',(target===0?'若全年股息持平':'全年股息目标较上年 '+signedRate(target*100))+'，'+(pass.length?pass.join('、')+'能同时满足':'三家均未同时满足')+'现金与原派息率要求。'+spread(data.map(capacity),'按现金与利润可兑现的目标比例'),data.map(d=>{
      const cash=d.net-d.goal;
      return ['现金'+(cash>=0?'结余 ':'缺口 ')+amount(cash),'维持目标需派出利润的 '+pct(ratio(d.goal,d.earnings))];
    }));
    carrierVisuals.dividends(data);
  }
  function cash(data,p,divYear){
    const cover=d=>d.selectedNet/d.selectedDiv;
    const covers=data.map(cover);
    const covered=data.filter(d=>cover(d)>=1).map(d=>d.c.name.slice(2));
    show('cashCards','截至 '+p+' 近一年'+'，'+(covered.length?covered.join('、')+'的扣租赁后现金足以':'三家扣租赁后现金均不足以')+'覆盖 '+divYear+' 股息。最高与最低覆盖倍数相差 '+money(Math.max(...covers)-Math.min(...covers))+'。'+
      '图中变动为所选累计期同比。',data.map(d=>{
      const balance=d.selectedNet-d.selectedDiv;
      return ['覆盖 '+money(cover(d))+' 倍','按 '+divYear+' 股息'+(balance>=0?'结余 ':'缺口 ')+amount(balance)];
    }));
    carrierVisuals.cash(data);
  }
  function quality(data,scope,credit,flat){
    const options=[scope,credit?'旧计提率':'',flat?'折旧持平':''].filter(Boolean).join('＋');
    show('qualityCards',options+'。'+spread(data.map(d=>d.q.netMargin),'2025 年归属利润率'),data.map(({q,div25})=>{
      return ['归属利润率 '+pct(q.netMargin),'维持股息需派出利润的 '+pct(ratio(div25,q.profit))];
    }));
    carrierVisuals.quality(data);
  }
  function credit(data,i){
    const rows=data.map(d=>{
      const j=i+2,a=d.ar;
      const rev=i?d.c.records['2026H1'].metrics.revenue:{now:earningsHK[d.ticker][1].sales/100,prior:earningsHK[d.ticker][0].sales/100};
      const share=ratio(a.net[j]/100,rev.now);
      const old=ratio(a.long[j]-a.long[i],a.long[i]);
      return {share,info:['应收占收入 '+pct(share),'一年以上'+(a.gross?'总额':'净额')+'同比 '+signedRate(old)]};
    });
    show('creditCards',spread(rows.map(r=>r.share),i?'2026 年中应收净额占半年收入比例':'2025 年末应收净额占全年收入比例'),rows.map(r=>r.info));
    carrierVisuals.credit(data,i);
  }
  return {valuation,dividends,cash,quality,credit};
})();
