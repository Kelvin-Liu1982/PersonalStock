// 港股合并年报，输入人民币百万元。short 与 arReports.book 的四列顺序相同。
// pool23 为三档一年以上总额。flow23 为原报应收账款现金流调整。
// roll23 为 2023 年期初准备、计提、核销等、期末准备。联通采用当年原口径。
const creditEvidence={
  '00941.HK':{
    short:[[33405,1002,49054,1472],[18683,4671,21379,4992]],
    labels:['180 天内','181 天至一年'],pool23:[10143,3604,4586],
    roll23:[15587,9254,1202,23639],write24:1540,flow23:-21378,
    gross23:54881+23639, profit24:138373,tax:38344,pbt:175608,
    prior:'https://www.hkexnews.hk/listedco/listconews/sehk/2025/0411/2025041100489_c.pdf#page=154',
    matrix24:172
  },
  '00728.HK':{
    short:[[13415,305,16923,386],[4073,929,4962,1131]],
    labels:['6 个月内','7–12 个月'],pool23:[1812,587,894],
    roll23:[6117,3124,1003,8238],write24:1103,flow23:-11067,
    gross23:40448,profit24:33012,tax:9457,pbt:42680,
    prior:'https://www.chinatelecom-h.com/en/ir/report/annual2024/annual2024_20.pdf#page=68',
    matrix24:67
  },
  '00762.HK':{
    short:[[14146,309,13943,350],[33770,4755,36013,4610]],
    labels:['未逾期','逾期一年内'],pool23:[8111,2409,3063],
    roll23:[14438,5826,1607,18657],write24:1484,flow23:-18212,
    gross23:57349,profit24:20613,tax:4543,pbt:25453,
    prior:'https://www.chinaunicom.com.hk/en/ir/reports/ar2024.pdf#page=184',
    matrix24:182
  }
};
function creditStudy(d){
  const e=creditEvidence[d.ticker],r=d.ar;
  const sum=row=>row.reduce((a,b)=>a+b,0);
  const pools=[e.pool23,r.book.map(x=>x[0]),r.book.map(x=>x[2])];
  const carry=pools.slice(1).map((p,i)=>100*(p[1]+p[2])/sum(pools[i]));
  const gross24=r.net[0]+r.movement[0],gross25=r.net[2]+r.movement[3];
  const buckets=[...e.short,...r.book].map(([a,b,c,f],i)=>({
    name:[...e.labels,'1–2 年','2–3 年','3 年以上'][i],
    oldRate:b/a,newRate:f/c,gross:c,actual:f,delta:c*b/a-f
  }));
  return {...e,buckets,carry,gross24,gross25,pools,totals:pools.map(sum),
    taxRate:e.tax/e.pbt,
    write:[e.roll23[2],e.write24,r.movement[2]],
    charge:[e.roll23[1],r.priorCharge,r.movement[1]],
    occupied:[e.flow23,d.history.y24[1],d.history.y25[1]]};
}
function creditCase(d,longOnly,zeroTax){
  const rows=d.study.buckets.slice(longOnly?2:0);
  const sum=k=>rows.reduce((s,b)=>s+b[k],0)/100;
  const actual=sum('actual'),extra=sum('delta'),tax=zeroTax?0:d.study.taxRate;
  const impact=extra*(1-tax),profit=d.profit25-impact;
  const pay=d.payout[2025]/100;
  return {actual,extra,tax,impact,profit,divChange:impact*pay,
    adjustedDiv:profit*pay,keepRate:d.profit25*pay/profit*100,
    newCharge:d.ar.movement[1]/100+extra};
}
function initProvisions(data,matrix){
  data.forEach(d=>d.study=creditStudy(d));
  const fixed=x=>Math.abs(x)<.005?'≈ 0.00':money(x);
  const years=['2023','2024','2025'];
  matrix('#cohorts',[
    ['客户组合',d=>d.ar.customer,String],
    ...years.map((y,i)=>[y+' 年末一年以上总额',d=>d.study.totals[i]/100]),
    ['2024 两年以上 / 2023 一年以上',d=>d.study.carry[0],pct],
    ['*2025 两年以上 / 2024 一年以上',d=>d.study.carry[1],pct],
    ['比例变化（百分点）',d=>d.study.carry[1]-d.study.carry[0],signed],
    ['2024 全部应收核销等 / 期初总额',d=>ratio(d.study.write[1],d.study.gross23),pct],
    ['2025 全部应收核销等 / 期初总额',d=>ratio(d.study.write[2],d.study.gross24),pct]
  ]);
  const mobile=data[0];
  const snapshots=[
    [2022,10153,4582,2112,42757+15587,4556,2401,3002],
    ...years.map((y,i)=>[y,-mobile.study.occupied[i],mobile.study.charge[i],mobile.study.write[i],
      [mobile.study.gross23,mobile.study.gross24,mobile.study.gross25][i],...mobile.study.pools[i]])
  ];
  $('#cmChecks').append(table([['移动 · 亿元',...snapshots.map(x=>x[0])],
    ...['应收增加占用现金','应收当年计提','实际核销','期末应收总额','政企 1–2 年','政企 2–3 年','政企 3 年以上']
      .map((s,i)=>[s,...snapshots.map(x=>money(x[i+1]/100))]),
    ['核销 / 期初应收总额','—',...snapshots.slice(1).map((x,i)=>pct(ratio(x[3],snapshots[i][4])))],
    ['两年以上 / 上年一年以上','—',...snapshots.slice(1).map((x,i)=>pct(ratio(x[6]+x[7],snapshots[i].slice(5).reduce((a,b)=>a+b))))]]));
  matrix('#creditFlows',years.flatMap((y,i)=>[
    [y+' 年应收占用',d=>-d.study.occupied[i]/100],
    [y+' 年计提',d=>d.study.charge[i]/100],
    ['*'+y+' 年核销等',d=>d.study.write[i]/100]
  ]));
  for(const d of data){
    const s=d.study,links=el('p',d.c.name+'　');
    for(const [label,url] of [['2024 准备变动',s.prior],['2024 矩阵',s.prior.split('#')[0]+'#page='+s.matrix24],
      ['2025 矩阵',d.ar.credit],['2025 现金流',d.annual]])links.append(link(label+' ↗',url),'　');
    $('#creditSources').append(links);
  }
  let scope=0,tax=0,company=0;
  function render(){
    tabs($('#scopeCredit'),['重点客户全部档','仅一年以上'],scope,i=>{scope=i;render()});
    tabs($('#taxCredit'),['年报有效税率','不计税收抵减'],tax,i=>{tax=i;render()});
    tabs($('#companyCredit'),['移动政企','电信企业','联通主要集团'],company,i=>{company=i;render()});
    data.forEach(d=>d.adjusted=creditCase(d,scope,tax));
    matrix('#creditImpact',[
      ['2025 所选组合实际准备',d=>d.adjusted.actual],
      ['按旧比例重算准备',d=>d.adjusted.actual+d.adjusted.extra],
      ['*准备差额 / 税前利润减少',d=>d.adjusted.extra,fixed],
      ['全部应收重算当年计提',d=>d.adjusted.newCharge],
      ['假设税收抵减比例',d=>100*d.adjusted.tax,pct],
      ['原归属利润',d=>d.profit25],
      ['*归属利润减少',d=>d.adjusted.impact,fixed],
      ['重算归属利润',d=>d.adjusted.profit],
      ['原归属利润同比',d=>ratio(d.profit25*100-d.study.profit24,d.study.profit24),pct],
      ['重算归属利润同比',d=>ratio(d.adjusted.profit*100-d.study.profit24,d.study.profit24),pct],
      ['相对原利润降幅',d=>ratio(d.adjusted.impact,d.profit25),v=>Math.abs(v)<.005?'≈ 0.00%':pct(v)],
      ['2025 披露派息率',d=>d.payout[2025],pct],
      ['原利润 × 派息率',d=>d.profit25*d.payout[2025]/100],
      ['重算利润 × 原派息率',d=>d.adjusted.adjustedDiv],
      ['*固定派息率时分红减少',d=>d.adjusted.divChange,fixed],
      ['维持原理论分红所需派息率',d=>d.adjusted.keepRate,pct]
    ]);
    const d=data[company],rows=d.study.buckets.slice(scope?2:0);
    $('#rateDetail').replaceChildren(table([['分档 · 亿元','2025 总额','2024 比例','2025 比例','实际准备','旧比例准备','差额'],
      ...rows.map(b=>[b.name,money(b.gross/100),pct(100*b.oldRate),pct(100*b.newRate),
        money(b.actual/100),money((b.actual+b.delta)/100),signed(b.delta/100)])]));
    const a=mobile.adjusted;
    $('#creditRead').textContent='移动按旧比例需多提 '+money(a.extra)+' 亿元，归属利润估计减少 '+money(a.impact)+' 亿元。若保持 75% 派息率，理论分红减少 '+money(a.divChange)+' 亿元。若保持原理论分红，派息率需升至 '+pct(a.keepRate)+'。';
  }
  render();
}
