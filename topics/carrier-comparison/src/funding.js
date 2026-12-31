'use strict';
(()=>{
const mult=n=>n==null?'—':n.toFixed(2)+' ×';
const signedPct=n=>n==null?'—':signed(n)+'%';
const labels=['移动','电信','联通'];
function matrix(id, rows){
  const wrap=table([['人民币亿元',...labels],...rows.map(([key,fn,fmt=money])=>
    [key.replace(/^\*/,'') ,...data.map(d=>fmt(fn(d)))])]);
  wrap.querySelectorAll('tr').forEach((r,i)=>{
    if(i&&rows[i-1][0].startsWith('*'))r.classList.add('em');
    for(const td of r.querySelectorAll('td'))if(td.textContent.startsWith('-'))td.classList.add('negative');
  });
  $(id).replaceChildren(wrap);
}
function flow([ocf,paid,lease,div]){
  return {ocf,paid,lease,div,fcf:ocf-paid,net:ocf-paid-lease};
}
// 历史模型依赖三家的 2026 核对底稿。缺失时仍保留独立的季度对比。
if(!periods.length||!group.every(c=>{
  const h=c.records['2026H1']?.metrics,q=c.records['2026Q3']?.metrics;
  return h?.cash&&h.profit&&h.revenue&&q?.profit&&(!c.funding.ninePaid||q.cash);
})){
  $('#hkStatus summary').textContent='港股基准资料不完整，暂停估值与历史模型。请核对 2026 中报、三季报和底稿。';
  for(const id of ['overview','valuation','model','cashflow','quality','receivables'])$('#'+id).hidden=true;
  return;
}
const data=group.map(c=>{
  const d=c.funding;
  const h=c.records['2026H1'].metrics,q=c.records['2026Q3'].metrics;
  const a=flow(d.cash24), b=flow(d.cash25);
  const half=[0,1].map(i=>flow([h.cash[i?'now':'prior'],d.h1Paid[i],d.h1Lease[i]]));
  const latest=d.ninePaid?[0,1].map(i=>flow([q.cash[i?'now':'prior'],d.ninePaid[i],d.nineLease[i]])):half;
  const profit=q.profit||h.profit;
  const ttm=flow(['ocf','paid','lease'].map(k=>b[k]+half[1][k]-half[0][k]));
  return {...d,c,live:rolling.values(c),a,b,half,ttm,latest,profit,cut:d.capex[2025]-d.capex[2026]};
});
for(const d of data){
  const {c}=d;
  const block=el('p');
  block.append(link(c.name+' 2025 年报 ↗',d.annual),link('2026 中报分析 ↗',rootPath(c.records['2026H1'].path)));
  if(c.records['2026Q3'].path)block.append(link('前三季度 ↗',c.records['2026Q3'].ifrs||rootPath(c.records['2026Q3'].path)));
  block.append(el('br'),d.note);
  $('#fundSources').append(block);
}
const extra=el('p');
extra.append(link('移动资本开支计划 ↗',data[0].annual.replace('page=86','page=26')),
  link('电信年度业绩 ↗','https://ar2025.chinatelecom-h.com/English/index.html'),
  link('联通资本开支计划 ↗','https://www.chinaunicom.com.hk/en/ir/transcript/transcript_25ar.pdf#page=2'));
$('#fundSources').append(extra);
const cashTabs=['2025FY',...rolling.cashPeriods.filter(p=>periodNumber(p)>periodNumber('2025FY'))];
function history(i){
  const p=cashTabs[i];
  tabs($('#cashTabs'),cashTabs.map(t=>t.slice(0,4)+' '+({Q1:'一季度',H1:'上半年',Q3:'前三季度',FY:'全年'})[t.slice(4)]),i,history);
  for(const d of data){
    [d.before,d.now]=i?['prior','now'].map(side=>flow(rolling.keys.map(k=>rolling.pair(d.c,p,k)[side]))):[d.a,d.b];
    d.selectedNet=i?d.live.net(p):d.b.net;
    d.selectedDiv=periodNumber(p)>=periodNumber(rolling.div)?d.live.dividend:d.div25;
  }
  const divYear=periodNumber(p)>=periodNumber(rolling.div)?rolling.div:'2025FY';
  comparisons.cash(data,p,divYear);
  matrix('#bridge',[
    ...(!i?[['2024 资本开支',d=>d.capex[2024]],['2025 资本开支',d=>d.capex[2025]],
      ['资本开支减少额',d=>d.capex[2024]-d.capex[2025]]]:[]),
    ['上年同期购建付款',d=>d.before.paid],['本期购建付款',d=>d.now.paid],
    ['*付款减少释放现金',d=>d.before.paid-d.now.paid,signed],
    ['本期经营现金流',d=>d.now.ocf],['经营现金流同比增减',d=>d.now.ocf-d.before.ocf,signed],
    ['上年同期现金 FCF',d=>d.before.fcf],['本期现金 FCF',d=>d.now.fcf],
    ['*现金 FCF 同比增减',d=>d.now.fcf-d.before.fcf,signed]]);
  matrix('#cover',[
    ['本期租赁付款',d=>d.now.lease],['*扣租赁后 FCF',d=>d.now.net],
    ...(!i?[['2025 年内实付股息',d=>d.b.div],['实付后余额',d=>d.b.net-d.b.div,signed],
      ['2025 年度股息总额约',d=>d.div25],['年度股息覆盖',d=>d.b.net/d.div25,mult]]:
      p==='2026H1'?[['2026 中期宣派约',d=>d.interim],['中期股息覆盖',d=>d.interim?d.now.net/d.interim:null,mult]]:[]),
    ['截至 '+p+' 近 12 个月扣租赁后 FCF',d=>d.selectedNet],
    ['*近 12 个月对 '+divYear+' 股息覆盖',d=>d.selectedNet/d.selectedDiv,mult]]);
}
history(cashTabs.length-1);
showHK(data,rolling);
const options=[['兑现比例',-50,150,5],['剩余期间经营现金流同比',-40,40,1],['剩余期间归属利润同比',-40,40,1],['全年分红目标增幅',-30,30,1]];
const presets=[[0,-10,-10,0],[100,0,0,0],[100,10,10,5]];
const inputs=options.map(([name,min,max,step])=>{
  const node=el('label',name),input=el('input'),out=el('output');
  input.type='range'; Object.assign(input,{min,max,step});
  input.setAttribute('aria-label',name);
  input.oninput=()=>update(-1);
  node.append(out,input);$('#knobs').append(node);
  return input;
});
operatingEvidence(data);
drawOperating(data,matrix,signedPct);
const drawReceivables=initReceivables(data,matrix);
initProvisions(data,matrix);
initQuality(data,matrix,signedPct);
initNetwork(data,matrix,signedPct);
initValuation(data,matrix,signedPct);
const recovery=inputs[1].cloneNode();
recovery.id='recoveryRate';
const recoveryLabel=el('label','剩余期间经营现金流同比');
recoveryLabel.htmlFor=recovery.id;
recovery.oninput=()=>{inputs[1].value=recovery.value;update(-1)};
const reset=el('button','恢复持平');
reset.onclick=()=>{inputs[1].value=0;update(-1)};
$('#ocfControl').append(recoveryLabel,recovery,reset);
let longIndex=1;
function longTerm(i){
  longIndex=i;
  tabs($('#longTabs'),['持平','每年 +3%','每年 +5%'],i,longTerm);
  const dividend=d=>d.div25*(1+[0,0.03,0.05][i])**3;
  const requiredProfit=d=>dividend(d)*100/d.payout[2025];
  const requiredCash=d=>dividend(d)+d.paid+d.lease;
  matrix('#longTerm',[
    ['2028 目标股息',dividend],
    ['2028 所需归属利润',requiredProfit],
    ['*从 2026 情景起所需利润年增速',d=>(Math.sqrt(requiredProfit(d)/d.earnings)-1)*100,signedPct],
    ['2028 所需经营现金流',requiredCash],
    ['*从 2026 情景起所需经营现金流年增速',d=>(Math.sqrt(requiredCash(d)/d.ocf)-1)*100,signedPct]]);
}
function update(i){
  tabs($('#presets'),['承压','基准','改善'],i,update);
  const [pass,growth,earn,target]=inputs.map((input,j)=>{
    if(i>=0)input.value=presets[i][j];
    input.previousElementSibling.textContent=input.value+'%';
    return Number(input.value)/100;
  });
  for(const d of data){
    const [old,now]=d.latest;
    const rest=d.b.ocf-old.ocf;
    const ocf=now.ocf+rest*(1+growth);
    const paid=Math.max(now.paid,d.b.paid-d.cut*pass);
    const lease=now.lease+d.b.lease-old.lease;
    const earnings=d.profit.now+(d.profit25-d.profit.prior)*(1+earn);
    const goal=d.div25*(1+target),net=ocf-paid-lease;
    const atRate=earnings*d.payout[2025]/100;
    const supported=Math.max(0,Math.min(net,atRate));
    const breakEven=((goal+paid+lease-now.ocf)/rest-1)*100;
    Object.assign(d,{rest,ocf,paid,lease,earnings,goal,net,atRate,supported,breakEven});
  }
  comparisons.dividends(data,target);
  recovery.value=inputs[1].value;
  $('#ocfState').textContent='剩余期间 '+signedPct(growth*100);
  recoveryTable(data,matrix,signedPct);
  refreshOperating(data);
  drawReceivables();
  longTerm(longIndex);
  matrix('#forecast',[
    ['2026 资本开支计划或假设',d=>d.capex[2026]],
    ['*购建付款节省',d=>d.b.paid-d.paid,signed],
    ['预计现金 FCF',d=>d.ocf-d.paid],
    ['预计现金 FCF 同比增减',d=>d.ocf-d.paid-d.b.fcf,signed],
    ['2025 每股股息',d=>d.dps,String],['2026 中期每股',d=>d.interimDps,String],
    ['2025 年度股息约',d=>d.div25],['目标全年股息',d=>d.goal],
    ['扣除中期后还需宣派',d=>Math.max(0,d.goal-d.interim)],
    ['预计归属利润',d=>d.earnings],['上年派息率',d=>d.payout[2025],pct],
    ['目标所需派息率',d=>ratio(d.goal,d.earnings),pct],
    ['维持上年派息率可派',d=>d.atRate],
    ['*扣租赁后 FCF',d=>d.net],['现金覆盖倍数',d=>d.net/d.goal,mult],
    ['支付目标后余额',d=>d.net-d.goal,signed],
    ['*同时满足现金与上年派息率的参考分红',d=>d.supported],
    ['*相对上年增减空间',d=>ratio(d.supported-d.div25,d.div25),signedPct]]);
  const m=data[0],balance=m.net-m.goal;
  $('#leaseSensitivity').textContent='移动租赁付款的跨期口径存疑。若全年付款与 2025 年持平，分红后现金余缺为 '+signed(balance+m.lease-m.b.lease)+' 亿元。';
  matrix('#steps',[
    ['现金流实际截至',d=>d.ninePaid?'9 月':'6 月',String],
    ['利润实际截至',d=>d.c.records['2026Q3'].metrics.profit?'9 月':'6 月',String],
    ['2025 资本开支',d=>d.capex[2025]],['2026 计划或假设',d=>d.capex[2026]],
    ['名义降额',d=>d.cut],['*全年购建付款节省',d=>d.b.paid-d.paid,signed],
    ['已付购建款',d=>d.latest[1].paid],['后续购建付款',d=>d.paid-d.latest[1].paid],
    ['预计全年购建付款',d=>d.paid],['已实现经营现金流',d=>d.latest[1].ocf],
    ['去年剩余期间经营现金流',d=>d.rest],['预计全年经营现金流',d=>d.ocf],
    ['预计现金 FCF',d=>d.ocf-d.paid],['预计租赁付款',d=>d.lease],
    ['*现金恰好覆盖目标所需剩余经营现金流同比',d=>d.breakEven,signedPct],
    ['去年同期累计利润',d=>d.profit.prior],
    ['已实现归属利润',d=>d.profit.now],
    ['2025 全年归属利润',d=>d.profit25],
    ['维持上年派息率所需剩余利润同比',d=>((d.goal*100/d.payout[2025]-d.profit.now)/(d.profit25-d.profit.prior)-1)*100,signedPct],
    ['维持上年派息率所需全年利润',d=>d.goal*100/d.payout[2025]]]);
}
update(1);
})();
