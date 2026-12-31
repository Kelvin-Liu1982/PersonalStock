// 港股合并报表原值，百万元。按 24 年末、25 年中、25 年末、26 年中排列。
// book 每档为 [2024 总额, 准备, 2025 总额, 准备]，仅含指定客户组合。
// movement 为 2025 年期初、计提、核销及其他减少、期末。损失准备取正数。
const arReports={
  '00941.HK':{
    net:[75741,105822,99762,122239],long:[9337,14961,16069,18959],
    basis:'发生日 · 净额',customer:'政企 · 账龄', gross:null,
    book:[[15222,9894,18997,10999],[7227,6143,9666,7630],[7295,7295,9571,9266]],
    movement:[35463,8217,2176,41504],priorCharge:13364,
    annual:'https://www.hkexnews.hk/listedco/listconews/sehk/2026/0423/2026042300753_c.pdf#page=142',
    credit:'https://www.hkexnews.hk/listedco/listconews/sehk/2026/0423/2026042300753_c.pdf#page=161',
    prior:'https://www1.hkexnews.hk/listedco/listconews/sehk/2025/0829/2025082901050_c.pdf#page=35',
    page:31
  },
  '00728.HK':{
    net:[42867,70135,53146,71794],long:[10872,16894,16680,22787],
    basis:'账单或服务日 · 总额',customer:'企业 · 账龄',gross:[53587,86116,67878,92591],
    book:[[2978,2037,4787,3274],[1021,1021,2270,2270],[1395,1395,2128,2128]],
    movement:[10720,5004,992,14732],priorCharge:3585,
    annual:'https://www.chinatelecom-h.com/en/ir/report/annual2025/annual2025_19.pdf#page=42',
    credit:'https://www.chinatelecom-h.com/en/ir/report/annual2025/annual2025_19.pdf#page=68',
    prior:'https://www.chinatelecom-h.com/en/ir/report/interim2025.pdf#page=56',
    page:56
  },
  '00762.HK':{
    net:[58874,72636,65994,80415],long:[8315,11634,13000,16280],
    basis:'账单日 · 净额',customer:'主要集团 · 逾期',gross:null,
    book:[[13244,6490,15983,7098],[4864,3871,7319,4860],[4180,4129,6522,6102]],
    movement:[24105,5367,1487,27985],priorCharge:6869,
    annual:'https://www.chinaunicom.com.hk/en/ir/reports/ar2025.pdf#page=187',
    credit:'https://www.chinaunicom.com.hk/en/ir/reports/ar2025.pdf#page=188',
    prior:'https://www1.hkexnews.hk/listedco/listconews/sehk/2025/0903/2025090300794_c.pdf#page=37',
    page:30
  }
};
function arBridge(r){
  const col=i=>r.book.reduce((s,row)=>s+row[i],0);
  const old=col(0)-col(1),current=col(2)-col(3);
  const held=r.book.reduce((s,[a,b,c])=>s+c*(1-b/a),0);
  return {old,current,held,volume:held-old,rate:current-held,gross:col(2),reserve:col(3)};
}
function arStress(d,collection,loss){
  const base=d.ar.net[3]/100;
  const cash=base*collection/100,charge=base*loss/100;
  const profit=d.earnings-charge,net=d.net+cash;
  const capacity=Math.max(0,Math.min(net,profit*d.payout[2025]/100));
  return {cash,charge,profit,net,capacity,ocf:d.ocf+cash};
}
function initReceivables(data,matrix){
  for(const d of data){
    d.ar=arReports[d.ticker];
    d.pool=arBridge(d.ar);
  }
  const text=v=>v;
  const change=(a,b)=>ratio(b-a,a);
  function selectPeriod(i){
    tabs($('#arPeriods'),['2025 年末','2026 年中'],i,selectPeriod);
    const j=i+2;
    comparisons.credit(data,i);
    matrix('#arCompare',[
      ['上年同期应收净额',d=>d.ar.net[i]/100],
      ['应收净额',d=>d.ar.net[j]/100],
      ['应收净额同比',d=>change(d.ar.net[i],d.ar.net[j]),pct],
      ['一年以上列报口径',d=>d.ar.basis,text],
      ['上年同期一年以上',d=>d.ar.long[i]/100],
      ['*本期一年以上',d=>d.ar.long[j]/100],
      ['一年以上同比',d=>change(d.ar.long[i],d.ar.long[j]),pct],
      ['占同口径应收比例',d=>ratio(d.ar.long[j],(d.ar.gross||d.ar.net)[j]),pct],
      ...(i?[
        ['半年收入同比',d=>yoy(d.c.records['2026H1'].metrics.revenue),pct],
        ['期末应收净额 / 半年收入',d=>ratio(d.ar.net[j]/100,d.c.records['2026H1'].metrics.revenue.now),pct],
        ['上半年应收现金流调整',d=>d.history.h26[1]==null?null:d.history.h26[1]/100]
      ]:[])
    ]);
  }
  selectPeriod(1);
  const m=data[0].ar,b=data[0].pool;
  const residual=m.long[2]-m.long[0]-b.current+b.old;
  const parts=[['余额与账龄结构',b.volume],['分档准备比例变化',b.rate],['未分配差额',residual]];
  parts.forEach(([title,v])=>{
    const node=el('div');
    node.style.flex=String(v);
    node.append(el('b',money(v/100)+' 亿'),el('small',title));
    $('#arSplit').append(node);
  });
  const names=['1–2 年','2–3 年','3 年以上'];
  $('#mobileBook').append(table([['政企应收 · 亿元','2024 总额','2025 总额','准备比例变化','2025 准备','2025 净额','净额增量'],
    ...m.book.map(([a,p,c,q],i)=>[names[i],money(a/100),money(c/100),pct(ratio(p,a))+' → '+pct(ratio(q,c)),money(q/100),money((c-q)/100),signed((c-q-a+p)/100)])]));
  matrix('#arEcl',[
    ['客户组合与计时方式',d=>d.ar.customer,text],
    ['一年以上总额',d=>d.pool.gross/100],
    ['对应损失准备',d=>d.pool.reserve/100],
    ['准备 / 总额',d=>ratio(d.pool.reserve,d.pool.gross),pct],
    ['*扣减后账面净额',d=>d.pool.current/100],
    ...names.map((n,i)=>[n+' 准备比例',d=>ratio(d.ar.book[i][3],d.ar.book[i][2]),pct]),
    ['沿用上年各档比例时净额',d=>d.pool.held/100],
    ['实际净额减上行',d=>(d.pool.current-d.pool.held)/100,signed]
  ]);
  matrix('#arRoll',[
    ['2024 年计提',d=>d.ar.priorCharge/100],
    ...['2025 期初准备','当年计提','核销等减少额','*期末准备'].map((k,i)=>[k,d=>d.ar.movement[i]/100]),
    ['期末准备 / 全部应收总额',d=>ratio(d.ar.movement[3],d.ar.movement[3]+d.ar.net[2]),pct]
  ]);
  for(const d of data){
    const a=d.ar,p=el('p',d.c.name+'　');
    for(const [label,url] of [['2025 中报',a.prior],['年报账龄',a.annual],['年报信用风险',a.credit],
      ['2026 中报分析',rootPath(d.c.records['2026H1'].path)],
      ['中报原表 P.'+a.page,rootPath('reports/materials/'+d.ticker+'-2026Q2.pdf#page='+a.page)]])
      p.append(link(label+' ↗',url),'　');
    $('#arSources').append(p);
  }
  const collection=$('#collection'),loss=$('#charge');
  const pairs=[[0,0],[-5,1],[-10,2],[5,0]];
  function render(){
    const a=Number(collection.value),b=Number(loss.value);
    const active=pairs.findIndex(([x,y])=>x===a&&y===b);
    tabs($('#arCases'),['无额外冲击','回款放缓','压力加大','回款加快'],active,i=>{
      [collection.value,loss.value]=pairs[i];render();
    });
    $('#collectionValue').textContent=signed(a)+'%';
    $('#chargeValue').textContent=pct(b);
    for(const d of data)d.shock=arStress(d,a,b);
    matrix('#arImpact',[
      ['回款变动对现金流的影响',d=>d.shock.cash,signed],
      ['*调整后全年经营现金流',d=>d.shock.ocf],
      ['新增减值费用',d=>d.shock.charge],
      ['调整后归属利润估算',d=>d.shock.profit],
      ['维持上年派息率的分红减少额',d=>d.shock.charge*d.payout[2025]/100],
      ['目标全年股息',d=>d.goal],
      ['所需派息率',d=>ratio(d.goal,d.shock.profit),pct],
      ['原情景现金余缺',d=>d.net-d.goal,signed],
      ['*调整后现金余缺',d=>d.shock.net-d.goal,signed],
      ['现金覆盖倍数',d=>money(d.shock.net/d.goal)+' ×',text],
      ['现金与派息率共同约束下的参考分红',d=>d.shock.capacity],
      ['较原情景参考分红变化',d=>d.shock.capacity-d.supported,signed]
    ]);
    $('#arResult').textContent=data.map(d=>{
      const gap=d.shock.net-d.goal;
      return d.c.name+(gap<0?'还需多收 ':'可承受再少收 ')+money(Math.abs(gap))+' 亿元';
    }).join('，')+'。此处只检验现金能否覆盖目标股息，派息率另看表内所需水平。';
  }
  collection.oninput=loss.oninput=render;
  return render;
}
