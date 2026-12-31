// 港股合并现金流量表，单位为百万元，流出为负。利息等只计经营活动列报项目。
// 顺序：营运资金变动前、应收、主要应付、经营产生现金、所得税、利息及投资收付净额、净额。
const operatingHistory={
  '00941.HK':{
    y23:303780,
    y24:[354393,-34224,47942+11282,356850,-41109,0,315741],
    y25:[347767,-31412,-5302-17633,277398,-44479,0,232919],
    h25:[201172,-42525,-23254-16334,109891,-26059,0,83832],
    h26:[186973,-33756,-5499+28,138628,-23774,0,114854],
    m25:[286544,-54116,-15865,197727,-36680,0,161047],
    m26:[267536,-38581,-11773,216527,-31237,0,185290]
  },
  '00728.HK':{
    y23:137508,
    y24:[146539,-15027,18194,146987,-3379,1661-2358+2138,145049],
    y25:[151476,-16312,-9126,129267,-5483,735-1898+2448,125069],
    h25:[86969,-32571,-8592,49733,-3339,641-1007+1279,47307],
    h26:[81048,-24917,4686,64639,-4513,631-777+1395,61375],
    m25:[123988,-34758,-5930,91659,-5095,747-1456+1566,87421],
    m26:[116431,-27019,6817,103073,-5873,979-1287+1544,98436]
  },
  '00762.HK':{
    y23:102391,
    // 年报调整表中经营产生现金减全部营运资金行。2024 用 2025 年报重列数。
    y24:[94435+13944,-30133,24933,94435,-5217,1981-1797,89402],
    y25:[94295+9631,-14922,7791,94295,-4683,1771-1208,90175],
    h25:[null,null,null,32149,-3147,0,29002],
    h26:[null,null,null,34668,-1725,0,32943]
  }
};
function operatingRows(values){
  const [core,ar,ap,gross,tax,interest,ocf]=values;
  const other=core==null?null:gross-core-ar-ap;
  return {core,ar,ap,other,gross,tax,interest,ocf};
}
function drawOperating(data,matrix,signedPct){
  for(const d of data)d.history=operatingHistory[d.ticker];
  function draw(i){
    tabs($('#ocfTabs'),['2025 全年','2026 上半年'],i,draw);
    for(const d of data){
      const h=d.history;
      d.from=operatingRows(i?h.h25:h.y24);
      d.to=operatingRows(i?h.h26:h.y25);
    }
    const delta=k=>d=>d.to[k]==null?null:(d.to[k]-d.from[k])/100;
    const fields=[
      ['营运资金变动前','core'],['应收账款','ar'],['主要应付项目','ap'],['其他营运资金等','other'],
      ['经营产生现金','gross'],['已付所得税','tax'],['利息及投资收付净额','interest'],['经营现金流净额','ocf']];
    matrix('#cashDrivers',[
      ['上年同期经营现金流',d=>d.from.ocf/100],
      ...fields.map(([name,k])=>[(k==='ocf'?'*净额同比增减':k==='gross'?'小计 · 税息前变动':name),delta(k),signed]),
      ['*本期经营现金流',d=>d.to.ocf/100],
      ['剔除主要应付变动后的同比增减',d=>d.to.ap==null?null:delta('ocf')(d)-delta('ap')(d),signed]
    ]);
    matrix('#driverDetail',fields.map(([name,k])=>[name,d=>d.to[k]==null?'—':
      money(d.from[k]/100)+' → '+money(d.to[k]/100),String]));
    $('#driverReading').textContent=i?
      '移动和电信上半年营运资金变动前现金流分别减少 141.99 和 59.21 亿元。两家应付项目的改善分别贡献 341.17 和 132.78 亿元。联通只列经营产生现金与所得税，无法继续拆分。':
      '2025 年剔除主要应付项目的同比影响，移动仅少 6.63 亿元，电信多 73.40 亿元，联通多 179.15 亿元。这是控制单项后的算术比较，不能当作可持续现金流。';
  }
  draw(0);
}
function recoveryTable(data,matrix,signedPct){
  // 按港股期次处理，移动、电信使用前三季度，联通使用中报。
  matrix('#ocfRun',[
    ['2023 全年',d=>d.history.y23/100],
    ['2024 全年',d=>d.a.ocf],['2025 全年',d=>d.b.ocf],
    ['2026 上半年同比增减',d=>d.half[1].ocf-d.half[0].ocf,signed],
    ['*截至 6 月近 12 个月',d=>d.ttm.ocf],
    ['最新披露期同比增减',d=>d.latest[1].ocf-d.latest[0].ocf,signed],
    ['最新现金流截至',d=>d.ninePaid?'9 月':'6 月',String],
    ['已实现经营现金流',d=>d.latest[1].ocf],
    ['去年剩余期间现金流',d=>d.rest],
    ['*剩余期间同比持平的全年值',d=>d.latest[1].ocf+d.rest],
    ['恢复到 2024 年所需剩余现金流',d=>d.a.ocf-d.latest[1].ocf],
    ['所需剩余期间同比',d=>((d.a.ocf-d.latest[1].ocf)/d.rest-1)*100,signedPct],
    ['剩余期间同比下降 10% 的全年值',d=>d.latest[1].ocf+d.rest*0.9],
    ['剩余期间同比增长 10% 的全年值',d=>d.latest[1].ocf+d.rest*1.1],
    ['当前情景剩余期间同比',d=>Math.round(((d.ocf-d.latest[1].ocf)/d.rest-1)*100),signedPct],
    ['*当前情景全年经营现金流',d=>d.ocf],
    ['较 2025 年增减',d=>d.ocf-d.b.ocf,signed],
    ['较 2024 年增减',d=>d.ocf-d.a.ocf,signed],
    ['较 2023 年增减',d=>d.ocf-d.history.y23/100,signed],
    ['覆盖目标股息所需经营现金流',d=>d.goal+d.paid+d.lease],
    ['*覆盖股息后现金余缺',d=>d.net-d.goal,signed]
  ]);
}
function refreshOperating(data){
  const d=data[0],h=d.history;
  const lastH2=(h.y25[2]-h.h25[2])/100;
  const without=d.ttm.ocf-lastH2;
  const target=d.goal+d.paid+d.lease;
  $('#mobileTest').textContent='移动 2025 年下半年主要应付项目贡献 '+money(lastH2)+' 亿元。若 2026 年下半年这项贡献为零、其他项目同比持平，全年经营现金流为 '+money(without)+' 亿元。按当前资本开支、租赁和分红假设，覆盖目标需要 '+money(target)+' 亿元，余缺为 '+signed(without-target)+' 亿元。';
}
function operatingEvidence(data){
  const years=[
    ['2022',280750,344715,6357,3175],
    ['2023',303780,361933,28414,5843],
    ['2024',315741,354393,47942,11282],
    ['2025',232919,347767,-5302,-17633]
  ];
  function trend(id,series){
    const rows=[['移动 · 亿元',...series.map(r=>r[0])]];
    const metrics=[
      ['营运资金变动前',r=>r[2]],['应付账款及应计费用',r=>r[3]],['应付票据',r=>r[4]],
      ['两项应付贡献',r=>r[3]+r[4]],['经营现金流净额',r=>r[1]],['剔除两项后的净额',r=>r[1]-r[3]-r[4]]];
    for(const [name,fn] of metrics)rows.push([name,...series.map(r=>money(fn(r)/100))]);
    const wrap=table(rows);
    wrap.querySelectorAll('tr')[5].className='em';
    $(id).append(wrap);
  }
  trend('#mobileTrend',years);
  const h24=['24 上半年',131377,196781,15220,-7337],h25=['25 上半年',83832,201172,-23254,-16334];
  const rest=(year,h)=>year.map((v,i)=>i?v-h[i]:v.slice(2)+' 下半年');
  trend('#mobileHalves',[h24,rest(years[2],h24),h25,rest(years[3],h25),['26 上半年',114854,186973,-5499,28]]);
  const aging=[[75741,28818,9337],[99762,34077,16069],[122239,52185,18959]];
  $('#aging').append(table([['移动应收净额','2024 年末','2025 年末','2026 年中'],
    ['合计',...aging.map(r=>money(r[0]/100))],
    ['91 天至一年',...aging.map(r=>money(r[1]/100))],
    ['一年以上',...aging.map(r=>money(r[2]/100))],
    ['超过 90 天占比',...aging.map(([t,m,n])=>pct(ratio(m+n,t)))]]));
  const sources=[
    [['2023 年报 · 含 2022','https://www1.hkexnews.hk/listedco/listconews/sehk/2024/0415/2024041500630_c.pdf#page=99'],
     ['2024 年报','https://www.hkexnews.hk/listedco/listconews/sehk/2025/0411/2025041100489_c.pdf#page=99'],
     ['2025 中报','https://www1.hkexnews.hk/listedco/listconews/sehk/2025/0829/2025082901050_c.pdf#page=21'],
     ['2025 年报 · 应收附注',data[0].annual.replace('page=86','page=142')]],
    [['2024 年报','https://www.chinatelecom-h.com/en/ir/report/annual2024/annual2024_19.pdf#page=2']],
    [['2024 年报','https://ar2024.chinaunicom.com.hk/English/consolidated-statement-of-cash-flows.html'],
     ['2025 年报 · 调节表','https://ar2025.chinaunicom.com.hk/pdf/E/China%20Unicom%20AR25_full%20report.pdf#page=109']]
  ];
  data.forEach((d,i)=>{
    const p=el('p',d.c.name+' · ');
    for(const [label,url] of [...sources[i],['2025 年报',d.annual+(i===1?'#page=2':'')],['2026 中报',rootPath(d.c.records['2026H1'].path)]]){
      p.append(link(label+' ↗',url),'　');
    }
    if(d.ninePaid)p.append(link('2026 前三季度 ↗',d.c.records['2026Q3'].ifrs||rootPath(d.c.records['2026Q3'].path)));
    p.append(el('br'),['中报 PDF 第 18、31 页，前三季度 IFRS 公告第 8–10 页','中报 PDF 第 50 页，前三季度 PDF 第 10 页','中报 PDF 第 17 页'][i]);
    $('#ocfSources').append(p);
  });
}
