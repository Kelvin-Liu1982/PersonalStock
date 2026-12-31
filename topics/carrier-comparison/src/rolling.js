// 只使用索引中已核对的港股指标。历史案例继续使用原始底稿。
function periodNumber(p){
  return Number(p.slice(0,4))*4+['Q1','H1','Q3','FY'].indexOf(p.slice(4));
}
function rollingHK(group){
  const all=[...new Set(group.flatMap(c=>Object.keys(c.records)))].sort((a,b)=>periodNumber(a)-periodNumber(b));
  const pair=(c,p,k)=>{
    const r=c.records[p];
    if(!r||r.excluded)return;
    const m=r.metrics[k];
    if(m&&[m.now,m.prior].every(Number.isFinite))return m;
    const part={'2026H1':'h1','2026Q3':'nine'}[p];
    const values=part&&c.funding[part+({paid:'Paid',lease:'Lease'}[k]||'')];
    if(Array.isArray(values))return {prior:values[0],now:values[1],source:'annual.json · 港股补录'};
  };
  const common=(...keys)=>all.filter(p=>group.length===3&&group.every(c=>keys.every(k=>pair(c,p,k))));
  const periods=common('revenue','profit');
  const keys=['cash','paid','lease'];
  const annual=(c,y,k)=>y===2025?(k==='profit'?c.funding.profit25:c.funding.cash25[keys.indexOf(k)]):pair(c,y+'FY',k)?.now;
  const trailing=(c,p,k)=>{
    const m=pair(c,p,k);
    if(!m)return;
    if(p.endsWith('FY'))return m.now;
    const a=annual(c,+p.slice(0,4)-1,k);
    if(Number.isFinite(a))return a+m.now-m.prior;
  };
  const ready=(...keys)=>common(...keys).filter(p=>group.every(c=>keys.every(k=>Number.isFinite(trailing(c,p,k)))));
  const profit=ready('profit').at(-1),cashPeriods=ready(...keys),cash=cashPeriods.at(-1);
  const latest=(k,fallback)=>common(k).filter(p=>periodNumber(p)>periodNumber(fallback)&&group.every(c=>pair(c,p,k).now>0)).at(-1)||fallback;
  const div=latest('dividend','2025FY'),payout=latest('payout','2025FY'),shares=latest('shares','2026H1');
  const years=[2021,2022,2023,2024,2025,...common(...keys).filter(p=>p.endsWith('FY')&&+p.slice(0,4)>2025).map(p=>+p.slice(0,4))];
  const end=years.findLast(y=>years.includes(y-4)&&[1,2,3].every(i=>years.includes(y-i)));
  function values(c){
    const h=hkValues[c.code],d=c.funding;
    const series=Array.from({length:5},(_,i)=>{
      const y=end-4+i;
      return y<=2025?[...h.old,d.cash24,d.cash25][y-2021]:keys.map(k=>annual(c,y,k));
    });
    const net=p=>{const [o,a,l]=keys.map(k=>trailing(c,p,k));return o-a-l};
    const dividend=pair(c,div,'dividend')?.now??d.div25;
    return {series,end,profit,cash,div,payout,shares,dividend,net,
      rate:pair(c,payout,'payout')?.now??d.payout[2025],count:pair(c,shares,'shares')?.now??h.shares,
      trailing:trailing(c,profit,'profit'),fcf:net(cash),cover:net(cash)/dividend};
  }
  return {all,periods,pair,trailing,common,keys,cashPeriods,cash,profit,div,payout,shares,end,values};
}
function showHK(data,r){
  const p=r.periods.at(-1),last=r.all.at(-1);
  const short=d=>d.c.name.replace(/^中国/,'');
  const status=$('#hkStatus');
  const gap=last!==p?' · '+last+' 尚未齐备':'';
  if(last!==p)status.open=true;
  status.querySelector('summary').textContent='港股数据  ·  经营 '+p+'  ·  近一年利润截至 '+r.profit+'  ·  近一年现金截至 '+r.cash+gap+'　查看来源与缺项';
  const names={revenue:'收入',profit:'归属利润',cash:'经营现金流',paid:'购建付款',lease:'租赁付款',ar:'应收净额',dividend:'年度股息',payout:'派息率',shares:'股本'};
  for(const t of [...new Set([last,p,r.profit,r.cash,r.div,r.payout,r.shares])]){
    if(!r.all.includes(t))continue;
    const block=el('details');
    block.open=t===last;
    block.append(el('summary',t+' · 港股累计数据与来源'));
    for(const {c} of data){
      const rec=c.records[t],line=el('p');
      if(!rec)line.textContent=c.name+' 尚无报告';
      else{
        line.append(link(c.name+' ↗ ',rootPath(rec.path)));
        if(rec.ifrs)line.append(link('IFRS 核对 ↗ ',rec.ifrs));
        const missing=['revenue','profit',...r.keys].filter(k=>!r.pair(c,t,k));
        line.append(rec.excluded||(missing.length?'缺 '+missing.map(k=>names[k]).join('、'):'经营及现金字段齐备'));
        const rows=Object.keys(names).filter(k=>r.pair(c,t,k)).map(k=>{
          const m=r.pair(c,t,k);
          return [names[k],money(m.now),money(m.prior),m.source];
        });
        if(rows.length)line.append(table([['项目','本期','同期','取数位置'],...rows]));
      }
      block.append(line);
    }
    status.append(block);
  }
  const basis='近一年利润截至 '+r.profit+'，扣租赁后现金截至 '+r.cash+'，五年均值取 '+(r.end-4)+'–'+r.end+'。股息基准 '+r.div+'，派息率 '+r.payout+'，股本 '+r.shares+'。盈利上限仍受 2025 年调整后利润约束。';
  $('#valuation .line').after(el('p',basis,'note'));
  const growth=(d,k,t=p)=>yoy(r.pair(d.c,t,k));
  const margin=d=>ratio(r.pair(d.c,p,'profit').now,r.pair(d.c,p,'revenue').now);
  const ranking=[...data].sort((a,b)=>margin(b)-margin(a));
  data.forEach((d,i)=>{
    const card=$('#tradeoffs').children[i];
    card.querySelector('h3').textContent=short(d)+' · '+p+' 累计利润率 '+pct(margin(d));
    card.querySelector('p').textContent='归属利润同比 '+pct(growth(d,'profit'))+' · 共同可比期';
    drawWatch(card,d.c,r);
  });
  const add=(id,msg)=>$('#'+id).prepend(el('p',msg,'compareGuide'));
  add('quality',p+' 累计报表利润率 · '+ranking.map(d=>short(d)+' '+pct(margin(d))).join('，')+'。首尾相差 '+money(margin(ranking[0])-margin(ranking[2]))+' 个百分点。下方为 2025 年调整案例，未推算新一期会计影响。');
  add('model','以 '+r.div+' 股息为基准，近一年扣租赁后现金覆盖（'+r.cash+'）为 '+data.map(d=>short(d)+' '+money(d.live.cover)+' 倍').join('，')+'。低于 1 倍时，维持派息需要其他资金。下方保留 2026 年压力测试。');
  if(periodNumber(p)>=periodNumber('2026FY')){
    const section=$('#model'),old=el('details');
    old.append(el('summary','历史复盘 · 2026 年压力测试与 2028 年目标'));
    for(const child of [...section.children].slice(1))old.append(child);
    const row=el('div'),slot=el('div');
    slot.id='liveDividend';
    row.append(slot);
    section.prepend(el('h2','维持 '+r.div+' 分红，近一年现金与盈利能否同时覆盖？'));
    section.append(el('p','利润截至 '+r.profit+'，按 '+r.payout+' 派息率测算。','note'),row,old);
    carrierVisuals.dividends(data.map(d=>({net:d.live.fcf,goal:d.live.dividend,atRate:d.live.trailing*d.live.rate/100})),true);
  }
  const ar=r.common('ar','revenue').filter(t=>data.every(d=>r.pair(d.c,t,'ar').prior>0)).at(-1);
  add('receivables',ar?ar+' 应收净额增速减收入增速 · '+data.map(d=>short(d)+' '+signed(diff(growth(d,'ar',ar),growth(d,'revenue',ar)))).join('，')+' 个百分点。正值表示应收增速更快，仍须核对账龄。下方为历史附注。':'账龄对比截至 2026H1。新报告未齐备三家同期期末应收净额及同比数，余额变化无法直接推算回款或核销。');
}
