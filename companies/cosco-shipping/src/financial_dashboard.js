// 财务表现共用桌面图表、联动提示和表格控件。
;(()=>{
 const title=$('#finance h2 small'), range=$('#cashPeriod');
 const div=__DIV__, buy=__BUYBACK__;
 const reverse=a=>a.slice().reverse();
 const pct=x=>Number.isFinite(x)?fmt(x)+'%':'—';
 const source=r=>`<a href="${r.url}" target="_blank" rel="noopener noreferrer">查看披露 ↗</a>`;
 const plot=(name,unit,data,defs,foot='')=>line('#cashPlots','cash',name,unit,data,defs,foot);
 function prepare(rows,label,note){
   reset('#cashPlots');
   title.textContent=label;
   $('#cashNote').textContent=note;
   $('#cashFold').open=false;
   $('#cashCompare').hidden=true;
   $('#cashCompare').replaceChildren();
   return rows.map((r,t)=>({...r,t,d:r.period||r.date}));
 }
 function metrics(items){
   $('#cashCards').innerHTML=items.map(([name,value,unit,detail],i)=>
     `<article style="--c:${colors[i]}"><div class="label">${name}</div><div class="value">${fmt(value)}<small>${unit}</small></div><small>${detail}</small></article>`).join('');
 }
 function cashflow(i){
   const annual=i===3;
   const rows=annual?report.scope(F.cash.annual):report.scope(F.cash.q).slice(-[8,12,Infinity][i]);
   const data=prepare(rows,rows[0].period+' — '+last(rows).period+(annual?' · 年度':' · 单季'),
    '资本开支取购建固定资产、无形资产和其他长期资产支付的现金。自由现金流为经营现金流净额减资本开支，未扣除租赁本金偿还。净现比按经营现金流净额除以合并净利润（含少数股东损益）计算。');
   cards('#cashCards',[['经营现金流净额','亿元','ocf'],['资本开支','亿元','capex'],['自由现金流','亿元','fcf'],['净现比','%','conversion']].map(([n,u,k])=>[n,u,data.map(r=>r[k]),k==='conversion']),annual?1:report.lag,annual?'同比':report.label);
   plot('经营现金流与资本开支','亿元',data,[['ocf','经营净流入'],['capex','资本开支'],['fcf','自由现金流']]);
   plot('利润的现金含量','%',data,[['conversion','净现比',3]],'100% 表示经营现金流净额与合并净利润相等');
   table($('#cashTable'),(annual?'年度':'单季')+'现金流明细 · 亿元',['报告期','经营现金流净额','资本开支','自由现金流','合并净利润','净现比','资本开支 / 经营现金流'],
     reverse(data).map(r=>[r.period,fmt(r.ocf),fmt(r.capex),fmt(r.fcf),fmt(r.net),pct(r.conversion),r.ocf>0?pct(100*r.capex/r.ocf):'—']));
 }
 function balances(i){
   const est=i===1;
   const rows=est?report.scope(F.cash.q):report.scope(F.cash.q).filter(r=>r.leases!=null);
   const data=prepare(rows,'截至 '+last(rows).period+(est?' · 季度估算':' · 租赁明细已披露'),est?
    '季度估算统一用现金及现金等价物减短期借款、长期借款、应付债券、一年内到期的非流动负债全额及非流动租赁负债。一年内到期项可能包含其他负债，一季报、三季报缺少拆分时不推算租赁总额。':
    '净现金以期末现金及现金等价物为基础。借款及债券含一年内到期部分，扣除后得到不含租赁的净现金，再扣除全部租赁负债得到含租赁的净现金。仅展示可拆分的半年报和年报。');
   const r=last(data);
   const full=last(report.scope(F.cash.q).filter(x=>x.netIncl!=null)),current=last(report.scope(F.cash.q));
   $('#cashCompare').hidden=!full;
   if(full)$('#cashCompare').innerHTML=`含租赁净现金　<b>${full.period} 明细口径　${fmt(full.netIncl)} 亿元</b>　　　<b>${current.period} 季度估算　${fmt(current.approx)} 亿元</b>　<small>估算扣除全部一年内到期项，两个口径不直接比较增减。</small>`;
   metrics(est?[
    ['现金及现金等价物',r.cash,'亿元','货币资金 '+fmt(r.money)+' 亿元'],
    ['借款及债券',r.principal,'亿元','不含转入一年内到期的部分'],
    ['非流动租赁负债',r.leaseLong,'亿元','仅列一年后到期部分'],
    ['含租赁净现金 · 估算',r.approx,'亿元','已扣一年内到期项 '+fmt(r.due)+' 亿']
   ]:[
    ['现金及现金等价物',r.cash,'亿元','货币资金 '+fmt(r.money)+' 亿元'],
    ['净现金 · 不含租赁',r.netEx,'亿元','借款及债券 '+fmt(r.debt)+' 亿元'],
    ['租赁负债合计',r.leases,'亿元','一年内到期 '+fmt(r.leaseCurrent)+' 亿元'],
    ['净现金 · 含租赁',r.netIncl,'亿元','含租赁债务 '+fmt(r.debtAll)+' 亿元']
   ]);
   plot('期末净现金'+(est?'估算':''),'亿元',data,est?[['cash','现金及等价物'],['approx','含租赁估算',3]]:[['netEx','不含租赁'],['netIncl','含租赁',3]]);
   plot(est?'负债列报项目':'租赁负债期限结构','亿元',data,est?[['leaseLong','非流动租赁',2],['due','一年内到期项',1]]:[['leaseCurrent','一年内'],['leaseLong','一年后'],['leases','合计']]);
   const cols=est?['cash','principal','due','leaseLong','approx']:['cash','debt','leaseCurrent','leaseLong','leases','netEx','netIncl'];
   table($('#cashTable'),'期末余额 · 亿元',['报告期','货币资金','现金及等价物',...(est?['借款及债券（未转列）','一年内到期项','非流动租赁','净现金估算']:['借款及债券','流动租赁','非流动租赁','租赁合计','不含租赁净现金','含租赁净现金'])],
    reverse(data).map(r=>[r.period,fmt(r.money),...cols.map(k=>fmt(r[k]))]));
 }
 function shareholder(){
   const data=prepare(div.annual,'股东回报 · 独立更新至 '+last(buy.daily).date,
     '年度回报按利润所属年已实施分红，加同年合并现金流附注的人民币股票回购款，再除以当年归母净利润。此比例用于分析，分红实施日可能跨年。缺完整回购数据的年份留空。');
   const y=last(data),h=div.interim[0],period=h['报告期'];
   const paid=div.payments.find(r=>r.year===period.slice(0,4)&&r.stage==='中期');
   const recent=last(buy.daily), year=recent.date.slice(0,4);
   const batches=buy.batches.filter(x=>x.start.startsWith(year));
   const a=batches.filter(x=>x.market==='A股'),round=last(batches.filter(x=>x.market==='H股'));
   const sum=k=>a.reduce((v,x)=>v+x[k],0);
   metrics([
     [y.period+' 年度分红',y.actual,'亿元','利润所属年 · 每股 '+fmt(y.ps)+' 元'],
     [y.period+' 年回购付款',y.buyback,'亿元','合并现金流 · 人民币'],
     [y.period+' 年现金回报',y.combined,'亿元','分红与回购合计'],
     [y.period+' 年现金回报比例',y.combinedRatio,'%','实际派息率 '+pct(y.ratio)]]);
   const info=$('#cashCompare');
   info.hidden=false;
   info.innerHTML=(paid?`<b>${period} 分红</b>　每股 ${fmt(paid.ps)} 元 · 实施 ${fmt(paid.amount/1e8)} 亿元 · 派息率 ${pct(paid.amount/1e6/h['归母净利润(亿元)'])}<br>`:'')+
    `<b>${year} 年内回购</b>　A 股 ${fmt(sum('shares')/1e4)} 万股 · ${fmt(sum('amount')/1e8)} 亿元　｜　H 股 ${fmt(recent.cumulative)} 万股 · 约 ${fmt(recent.total/1e4)} 亿港元`;
   plot('年度每股分红','元 / 股',data,[['interim_ps','中期'],['annual_ps','末期'],['ps','全年']]);
   plot('派息与现金回报比例','%',data,[['ratio','实际派息率'],['combinedRatio','含回购',1]],'回购付款有可核实的年度数据时才计算合计');
   table($('#cashTable'),'年度股东回报 · 亿元',['利润年度','每股分红（元）','实施分红','回购付款','合计','归母','实际派息率','现金回报比例','年报'],
     reverse(data).map(r=>[r.period,...[r.ps,r.actual,r.buyback,r.combined,r.np].map(v=>fmt(v)),pct(r.ratio),pct(r.combinedRatio),r.url?source(r):'—']));
   table($('#paidTable'),'分红实施记录 · 按利润所属期',['所属期','每股（元）','实施总额（亿元）','A 股派发日','来源'],reverse(div.payments).map(r=>[r.year+r.stage,fmt(r.ps),fmt(r.amount/1e8),r.date,source(r)]));
   table($('#reportedTable'),'年报分红统计 · 亿元',['年度','方案分红','计入分红的回购','年报合计','年报比例','来源'],
      reverse(data.filter(r=>r.reportedTotal!=null)).map(r=>[r.period,fmt(r.reportedDividend),fmt(r.countedBuyback),fmt(r.reportedTotal),pct(r.reportedRatio),source(r)]));
   $('#reportedTable').insertAdjacentHTML('beforeend','<div class="note">年报表格按各年披露规则统计。2024、2025 年计入分红的回购仅含 A 股。方案与最终实施金额也可能因股数变化而不同。</div>');
   table($('#batchTable'),'回购及注销 · 已收录批次',['市场','首笔交易','末笔 / 截至','数量（万股）','金额（亿）','均价','币种','状态','注销日','来源'],
     reverse(buy.batches).map(r=>[r.market,r.start,r.end,fmt(r.shares/1e4),fmt(r.amount/1e8),fmt(r.avg),r.market==='A股'?'人民币':'港元',r.status,r.cancel,source(r)]));
   table($('#dailyTable'),year+' 年 H 股回购明细',['日期','数量（万股）','最低（港元）','最高（港元）','金额（万港元）','年内累计（万股）','累计（万港元）'],
     reverse(buy.daily).map(r=>[r.date,...[r.shares,r.low,r.high,r.amount,r.cumulative,r.total].map(v=>fmt(v))]));
   if(round)$('#batchTable').insertAdjacentHTML('beforeend',`<div class="note">本轮 H 股回购 ${fmt(round.shares/1e4)} 万股，授权使用率 ${pct(100*round.shares/buy.limit)}。批次记录未覆盖全部历史年度。按交易日期和原币列示，注销不重复计入。</div>`);
 }
 let tab=0;
 function available(update=true){
   if(tab!==1&&tab!==2)return;
   const option=tab===1?range.lastElementChild:range.firstElementChild;
   option.disabled=tab===1?!report.scope(F.cash.annual).length:!report.scope(F.cash.q).some(x=>x.netIncl!=null);
   const current=range.querySelector('.on');
   if(update)(current.disabled?range.children[1]:current).click();
 }
 choices($('#financeTabs'),['盈利表现','现金流与资本开支','净现金与租赁','股东回报'],0,i=>{
   tab=i;
   $('#incomePanel').hidden=$('#period').hidden=i!==0;
   $('#financialDetail').hidden=i===0;
   range.hidden=i!==1&&i!==2;
   if(i===0){title.textContent=$('#incomePanel').dataset.title;reset('#cashPlots')}
   if(i===1)choices(range,['近 8 季','近 12 季','全部季度','年度'],1,cashflow);
   if(i===2)choices(range,['半年报与年报','季度估算'],report.row.t<1?1:0,balances);
   if(i===1||i===2)available(false);
   $('#returnFold').hidden=$('#buyFold').hidden=i!==3;
   $('#cashFold summary').textContent=['','现金流明细','净现金与租赁明细','年度股东回报明细'][i];
   if(i===3)shareholder();
 });
 report.on(()=>{
   if(tab===0)title.textContent=$('#incomePanel').dataset.title;
   else available();
 });
})();

