// 每期只使用当时已有的上年基准，不能让新年报改变历史验证条件。
function watchPeriod(c,r,p){
  const y=Number(p.slice(0,4))-1,fy=y+'FY';
  const pair=k=>r.pair(c,p,k);
  const base=(k,v)=>y===2025?v:r.pair(c,fy,k)?.now;
  const div=base('dividend',c.funding.div25),rate=base('payout',c.funding.payout[2025]);
  const profit=r.trailing(c,p,'profit');
  const [ocf,paid,lease]=r.keys.map(k=>r.trailing(c,p,k));
  const cash=ocf-paid-lease;
  function check(title,value,limit,reason,fail,pass,below=true){
    const available=Number.isFinite(value)&&Number.isFinite(limit);
    const delta=available?(value-limit)*(below?1:-1):null;
    const hit=available&&delta < -1e-8;
    return {title,value,limit,below,delta,hit,available,message:available?(hit?fail:pass):reason};
  }
  const missing=!(div>0)?'缺少 '+fy+' 正股息基准，需核对派息。':'缺少近一年归属利润或上年全年数。';
  const cashTest=check('近一年扣租赁后自由现金流',cash,div>0?div:null,
    div>0?'经营现金、购建或租赁付款不足以计算近一年现金。':missing,
    '近一年自由现金流不足以覆盖上年股息，需核对回款和现金储备。','近一年现金已覆盖上年股息。');
  let checks,thesis;
  if(c.code==='00941.HK'){
    thesis='分红能否靠自身现金支撑？';
    const net=arReports[c.code].net;
    const ar=pair('ar')??(p==='2026H1'?{now:net[3]/100,prior:net[1]/100}:null);
    const rev=pair('revenue');
    const gap=ar?.prior>0&&rev?.prior>0?100*(ar.now/ar.prior-rev.now/rev.prior):null;
    checks=[cashTest,check('应收净额增速 − 收入增速',gap,0,'缺少可比的应收净额或收入同比数据。',
      '应收增长更快，需查账龄及回款。','应收增速未超过收入增速。',false)];
  }else if(c.code==='00728.HK'){
    thesis='维持股息需要提高派息率吗？';
    checks=[check('近一年归属利润',profit,rate>0&&div>0?div*100/rate:null,
      rate>0?missing:'缺少 '+fy+' 正派息率，无法反推利润。',
      '按上年派息率无法维持股息，增派需要利润回升或提高派息率。','按上年派息率可维持股息。'),cashTest];
  }else if(c.code==='00762.HK'){
    thesis='保住股息还剩多少利润余量？';
    const basePeriod=previous(p);
    const q=c.records[p]?.excluded||c.records[basePeriod]?.excluded?{}:quarterMetrics(c,p,basePeriod);
    const a=q.revenue,b=q.profit;
    const change=a?.now>0&&a.prior>0&&b?100*(b.now/a.now-b.prior/a.prior):null;
    checks=[check('近一年归属利润',profit,div>0?div:null,missing,
      '即使派出全部近一年利润也不足以维持股息。','利润仍能覆盖股息，需另查实际派息率和现金。'),
      check('单季归属利润率同比变化',change,0,'缺少同口径单季收入或利润。',
        '利润率仍低于上年同季，盈利修复尚未得到验证。','利润率已持平或高于上年同季。')];
  }else throw Error('非指定港股主体');
  return {p,fy,thesis,checks,div,rate,profit};
}

function drawWatch(card,c,r){
  const periods=r.all.filter(p=>periodNumber(p)>=periodNumber('2026Q1')&&c.records[p]).reverse();
  const history=periods.map(p=>watchPeriod(c,r,p));
  const current=history[0],box=el('div',null,'watch');
  box.append(el('h4',current.thesis));
  const boundary=t=>Number.isFinite(t.limit)?(t.below?'低于 ':'高于 ')+(t.limit===0?'0 个百分点':money(t.limit)+' 亿元')+'时触发':'临界值待核';
  const actual=t=>t.available?(t.limit===0?signed(t.value)+' 个百分点':money(t.value)+' 亿'):'—';
  const state=t=>!t.available?'待核对':t.hit?'已触发':'未触发';
  const distance=t=>Math.abs(t.delta)<1e-8?'恰好达线':(t.hit?'缺口 ':'余量 ')+(Math.abs(t.delta)<.005?'不足 0.01':money(Math.abs(t.delta)))+(t.limit===0?' 个百分点':' 亿');
  for(const [i,t] of current.checks.entries()){
    const row=el('div',null,'watchRow');
    const head=el('div',null,'watchHead');
    head.append(el('b',t.title),el('span',state(t),!t.available?'pending':t.hit?'hit':'ok'));
    row.append(head);
    if(t.available){
      const last=history[1];
      const prior=last&&periodNumber(last.p)===periodNumber(current.p)-1?last.checks[i]:null;
      const transition=prior?.available&&prior.hit!==t.hit?(t.hit?'本季新触发 · ':'本季已解除 · '):'';
      row.append(el('div',current.p+' · '+actual(t)+(t.limit===0?'':' · '+distance(t)),'watchValue'),
        el('small',boundary(t)),el('p',transition+t.message));
    }else{
      row.append(el('small',current.p+' · '+boundary(t)),el('p',c.records[current.p].excluded||t.message));
      const old=history.find(h=>h.checks[i].available);
      if(old)row.append(el('small','上次可核对 '+old.p+' · '+actual(old.checks[i])+' · '+state(old.checks[i])));
    }
    if(i===0&&c.code!=='00941.HK'&&t.available&&current.profit>0){
      const priorRate=current.rate>0?'（上年 '+pct(current.rate)+'）':'';
      row.append(el('small','维持上年股息需派出利润的 '+pct(100*current.div/current.profit)+priorRate));
    }
    box.append(row);
  }
  if(c.code==='00941.HK'&&current.p==='2026Q3')box.append(el('small','前三季租赁同期数与中报存在差异，现金缺口按前三季公告测算。'));
  card.querySelector('p').after(box);
  const detail=el('details');
  detail.append(el('summary',c.name+' · '+current.p+' · '+current.fy+' 股息 '+money(current.div)+' 亿'+(c.code==='00728.HK'?' · 派息率 '+pct(current.rate):'')));
  const rows=[['报告期',...current.checks.map(t=>t.title)]];
  for(const h of history){
    const record=c.records[h.p];
    rows.push([link(h.p+' ↗',record.ifrs||rootPath(record.path)),...h.checks.map(t=>
      t.available?actual(t)+' · '+state(t)+'（'+boundary(t)+'）':state(t)+' · '+(record.excluded||t.message))]);
  }
  detail.append(table(rows));
  const source=el('p');
  for(const fy of new Set(history.map(h=>h.fy))){
    const url=fy==='2025FY'?c.funding.annual:c.records[fy]?.path&&rootPath(c.records[fy].path);
    if(url)source.append(link(fy+' 年报 ↗　',url));
  }
  if(c.code==='00941.HK')source.append(link('2026 中报应收附注 ↗',rootPath('reports/materials/00941.HK-2026Q2.pdf#page='+arReports[c.code].page)));
  detail.append(source);
  $('#watchHistory').append(detail);
}
