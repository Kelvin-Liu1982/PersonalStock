// 港股合并报表。2024、2025 年，人民币百万元。处置收益为正，损失为负。
// interest 为利息收入扣财务费用，other 不含权益法利润与利息净额。
const earningsHK={
  '00941.HK':[
    {sales:1040759,op:142590,da:191101,interest:6275-3273,equity:11097,other:4970+16730,pbt:178389,tax:39863,nci:153,disposal:-419,release:0},
    {sales:1050187,op:148932,da:189999,interest:5292-3657,equity:12456,other:-426+13011,pbt:175608,tax:38344,nci:169,disposal:-80,release:0}
  ],
  '00728.HK':[
    {sales:529417,op:39803,da:101044,interest:-228,equity:2525,other:72,pbt:42172,tax:9197,nci:-37,disposal:null,release:0},
    {sales:529559,op:39674,da:104198,interest:-388,equity:2674,other:720,pbt:42680,tax:9457,nci:38,disposal:null,release:0}
  ],
  '00762.HK':[
    {sales:389589,op:16033,da:83392,interest:1981-1784,equity:2592+1481,other:4951,pbt:25254,tax:4521,nci:120,disposal:2827,release:2059},
    {sales:392223,op:18591,da:80831,interest:1771-1276,equity:2668+1487,other:2212,pbt:25453,tax:4543,nci:94,disposal:2694,sale:106,release:1205}
  ]
};
// narrow 仅剔除可拆的处置净损益与应付转回。strict 直接从营业利润加净融资结果出发。
// 不把联营、合营税后收益再次扣税。其他调整采用当期有效税率估算。
function annualQuality(d,year,scope,oldEcl,flatDA){
  const a=earningsHK[d.ticker][year],base=earningsHK[d.ticker][0];
  const ar=year&&oldEcl?creditCase(d,false,false).extra*100:0;
  const da=year&&flatDA?base.da-a.da:0;
  const disposal=scope?(a.disposal??0):0;
  const release=scope===1?a.release:0;
  const sale=scope===1?(a.sale||0):0;
  const other=scope===2?a.other:0;
  const equity=scope===2?a.equity:0;
  const reported=a.pbt-a.tax-a.nci;
  const op=a.op-disposal-ar-da;
  const taxable=disposal+release+sale+other+ar+da;
  const profit=(reported-taxable*(1-a.tax/a.pbt)-equity)/100;
  return {profit,reported:reported/100,op:op/100,margin:100*op/a.sales,
    netMargin:10000*profit/a.sales,ebitda:(op+a.da+da)/100,
    taxes:taxable*a.tax/a.pbt/100,disposal:disposal/100,sale:sale/100,release:release/100,other:other/100,
    equity:equity/100,ar:ar/100,da:da/100,pretax:(a.pbt-taxable-equity)/100};
}
function initQuality(data,matrix,signedPct){
  const bridge=table([
    ['联通 · 人民币亿元','同比利润贡献','累计增量'],
    ...unicomBridge().map(([label,delta,total])=>[label,signed(delta/100),signed(total/100)])
  ]);
  bridge.querySelectorAll('tr').forEach((r,i)=>{if([9,12,14].includes(i))r.className='em'});
  $('#qualityBridge').replaceChildren(bridge);
  let scope=1;
  const groups=['报表基础','剔除处置与应付转回','仅经营与净融资'];
  const explanations=[
    '保留报表损益。关闭两项假设，即可核对原报归属利润。',
    '两年均剔除单列的经营资产处置净损益、联通股权处置收益及无需支付的应付款收益。保留投资、补助及其他混合项目。电信未拆出处置纯额，保留原报。',
    '从经营利润扣除可单列的经营资产处置净损益，再加利息收入减财务费用。联营、合营、投资及其他营业外净损益不纳入。已移除的其他收入不再扣应付转回。'];
  const old=$('#qualityEcl'),flat=$('#qualityDA');
  const multiple=x=>x==null?'—':money(x)+' ×';
  const approx=x=>Math.abs(x)<.005?'≈ 0.00':money(x);
  function render(){
    tabs($('#qualityTabs'),groups,scope,i=>{scope=i;render()});
    $('#qualityExplanation').textContent=explanations[scope];
    for(const d of data){
      d.q0=annualQuality(d,0,scope,false,false);
      d.q=annualQuality(d,1,scope,old.checked,flat.checked);
    }
    comparisons.quality(data,groups[scope],old.checked,flat.checked);
    matrix('#qualityResults',[
      ['2025 报表归属利润',d=>d.q.reported],
      ['2024 所选口径归属利润',d=>d.q0.profit],
      ['*2025 所选口径归属利润',d=>d.q.profit],
      ['所选口径同比',d=>ratio(d.q.profit-d.q0.profit,d.q0.profit),signedPct],
      ['经营利润率',d=>d.q.margin,pct],
      ['归属利润率',d=>d.q.netMargin,pct],
      ['2025 年度股息约',d=>d.div25],
      ['*维持股息所需派息率',d=>ratio(d.div25,d.q.profit),pct],
      ['按原派息率可派',d=>d.q.profit*d.payout[2025]/100],
      ['扣租赁后现金 FCF',d=>d.b.net],
      ['*2025 现金覆盖倍数',d=>d.b.net/d.div25,multiple],
      ['覆盖股息后现金余缺',d=>d.b.net-d.div25,signed],
      ['2024–25 合计实付覆盖倍数',d=>(d.a.net+d.b.net)/(d.a.div+d.b.div),multiple],
      ['截至 2026 年中近 12 个月 / 上年股息',d=>d.ttm.net/d.div25,multiple]
    ]);
    matrix('#qualityMath',[
      ['报表税前利润',d=>earningsHK[d.ticker][1].pbt/100],
      ['减 · 经营资产处置净收益',d=>scope&&d.ticker==='00728.HK'?null:d.q.disposal],
      ['减 · 联通股权处置收益',d=>d.q.sale],
      ['减 · 单独剔除的应付转回',d=>d.q.release],
      ['减 · 整体剔除的其他净损益',d=>d.q.other],
      ['减 · 权益法投资收益',d=>d.q.equity],
      ['减 · 旧计提比例差额',d=>d.q.ar,approx],
      ['减 · 折旧摊销补差',d=>d.q.da],
      ['*调整后税前利润',d=>d.q.pretax],
      ['减 · 估算所得税',d=>earningsHK[d.ticker][1].tax/100-d.q.taxes],
      ['减 · 非控股权益利润',d=>earningsHK[d.ticker][1].nci/100],
      ['*调整后归属利润',d=>d.q.profit],
      ['调整后经营利润',d=>d.q.op],
      ['经营利润加回折旧摊销',d=>d.q.ebitda]
    ]);
  }
  old.onchange=flat.onchange=render;
  $('#qualityReset').onclick=()=>{scope=1;old.checked=true;flat.checked=false;render()};
  render();
}
function unicomBridge(){
  let total=0;
  return [
    ['营业收入',2634],['网间结算成本',189],['折旧及摊销',2561],
    ['网络运行及支撑成本',-906],['人工成本',-1620],['销售通信产品成本',-471],
    ['信用减值费用',1698],['设备处置收益',-133],['其他经营成本余项 · 至经营利润',-1394],
    ['净融资收益',298],['联营及合营收益',82],['其他净收入 · 至税前利润',-2739],
    ['所得税',-22],['非控股权益 · 至归属利润',26]
  ].map(([label,delta])=>[label,delta,total+=delta]);
}
