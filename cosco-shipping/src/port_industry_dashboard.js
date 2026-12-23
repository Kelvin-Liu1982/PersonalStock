// 公司码头经营与全国行业数据保持独立，只有相同时间序列共享悬停。
;(()=>{
 const {sources:src}=P;
 const rev=a=>a.slice().reverse();
 const pct=v=>Number.isFinite(v)?fmt(v)+'%':'—';
 const pp=v=>delta(v,' 个百分点');
 const indexed=a=>a.map((r,t)=>({...r,t}));
 const link=(url,title)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${title} ↗</a>`;
 const latest=(data,key)=>data.findLast(x=>Number.isFinite(x[key]));
 const portLine=(title,u,data,defs,foot)=>line('#portPlots','port',title,u,data,defs,foot);
 const portViews=[P.half,P.annual,P.quarters];
 function drawPort(i){
   reset('#portPlots');
   const data=indexed(report.scope(portViews[i])),r=last(data),old=data.at(i===2?-1-report.lag:-2);
   if(!r)return;
   $('#port h2 small').textContent=(i===2?'中远海运港口':'中远海控码头业务')+' · '+r.d;
   if(i===2){
     summary('#port',`总吞吐量${report.label} ${delta(change(r.thru,old?.thru))}，权益吞吐量${report.label} ${delta(change(r.equity,old?.equity))}，控股码头吞吐量${report.label} ${delta(change(r.controlled,old?.controlled))}。`,
     '控股吞吐量按控股码头的全部箱量统计，权益吞吐量按持股比例折算。两项存在重叠，不能相加。季度运营规模单独展示，不以吞吐量推算码头毛利润。');
     const q=data.map(x=>({...x,ratio:100*x.controlled/x.thru}));
     cards('#portCards',[['权益吞吐量','equity'],['总吞吐量','thru'],['控股码头吞吐量','controlled'],['控股码头占比','ratio']].map(([name,k])=>[name,k==='ratio'?'%':'万 TEU',q.map(x=>x[k]),k==='ratio']),report.lag,report.label);
     portLine('季度权益吞吐量','万 TEU',q,[['equity','权益吞吐量']]);
     portLine('总吞吐量与控股码头','万 TEU',q,[['thru','总量',1],['controlled','控股',2]]);
     table($('#portTable'),'季度吞吐量 · 万 TEU',['季度','总吞吐量',report.label,'权益吞吐量',report.label,'控股吞吐量',report.label,'控股占比'],
       rev(q.map((x,j)=>[x.d,...['thru','equity','controlled'].flatMap(k=>[fmt(x[k]),delta(change(x[k],q[j-report.lag]?.[k]))]),pct(x.ratio)])));
     $('#portNote').innerHTML='权益量取 '+link(src.q1,'一季度公告')+' 和 '+link(src.q3,'三季度公告')+'。二季度按前三季扣除一、三季度还原，2025 年四季度按全年减前三季估算。增速按表内对应期重算。';
     return;
   }
   summary('#port',`码头毛利润同比 ${delta(change(r.gp,old?.gp))}，毛利率变化 ${pp(r.gm-old?.gm)}，占集团毛利润比重变化 ${pp(r.gpShare-old?.gpShare)}。`,
     '码头毛利润为码头业务营业收入减营业成本。两项占比分别除以同期集团合并营收、合并毛利润。分部数据含内部交易，合并报表已抵销内部交易，占比用于衡量相对规模，不能解释为归母净利润贡献。');
   cards('#portCards',[['码头业务收入','rev'],['码头毛利润','gp'],['码头毛利率','gm'],['占集团毛利润比重','gpShare']].map(([name,k],j)=>[name,j>=2?'%':'亿元',data.map(x=>x[k]),j>=2]));
   portLine('码头收入与毛利润','亿元',data,[['rev','营业收入'],['gp','毛利润',1]]);
   portLine('毛利率与集团毛利占比','%',data,[['gm','码头毛利率',1],['gpShare','集团毛利占比',2]]);
   table($('#portTable'),'码头盈利明细 · 亿元',['报告期','营业收入','营业成本','毛利润','毛利率','集团毛利润','营收占比','毛利润占比','来源'],
     rev(data).map(x=>[x.d,fmt(x.rev),fmt(x.cost),fmt(x.gp),pct(x.gm),fmt(x.groupGP),pct(x.share),pct(x.gpShare),link(x.url,'财报')]));
   $('#portNote').textContent='分部与合并口径存在内部交易抵销差异。半年报仅比较各年上半年，年度取完整财年。季度吞吐量另列。';
 }
 let portMode=0,portPeriod=0;
 report.render(()=>{
   const available=portViews.map(data=>report.scope(data).length>0);
   const enabled=[available[0]||available[1],available[2]];
   const any=enabled.some(Boolean);
   for(const el of document.querySelectorAll('#port>details,#portCards,#portPlots,#portNote'))el.hidden=!any;
   const span=$('#portPeriod');
   if(!any){
     reset('#portPlots');span.hidden=true;
     for(const id of ['#portCards','#portTable','#portNote'])$(id).replaceChildren();
     $('#port h2 small').textContent=report.end+' · 暂无对应码头数据';
   }
   choices($('#portView'),['毛利贡献','吞吐量与结构'],enabled[portMode]?portMode:Math.max(0,enabled.indexOf(true)),i=>{
     if(!any)return;
     portMode=i;span.hidden=!!i;
     if(i){drawPort(2);return}
     choices(span,['半年报','年报'],available[portPeriod]?portPeriod:available.indexOf(true),j=>{portPeriod=j;drawPort(j)});
     [...span.children].forEach((b,j)=>b.disabled=!available[j]);
   });
   [...$('#portView').children].forEach((b,i)=>b.disabled=!enabled[i]);
 });
 const plots='#industryPlots', tab=$('#industryTable'),range=$('#industryRange'),note=$('#industryNote');
 const plot=(group,title,u,data,defs,foot)=>line(plots,group,title,u,data,defs,foot);
 function setup(label,caption,items){
   reset(plots);reset('#industryExtra');
   $('#industryMore').hidden=true;
   $('#industryCards').hidden=!items.length;
   $('#macro h2 small').textContent=label+' · '+report.marketDate;
   $('#industryTableFold').hidden=false;
   $('#industryCaption').textContent=caption;
   tab.classList.remove('events');
   $('#industryCards').innerHTML=items.map(([name,x,k,u,sub],j)=>
    `<article style="--c:${colors[j]}"><div class="label">${name}<small>${x?.d||'—'}</small></div><div class="value">${fmt(x?.[k])}<small>${u}</small></div><small>${sub}</small></article>`).join('');
 }
 let mode=0, demandRange=0;
 report.render(()=>{
 const end=report.marketDate;
 const dated=x=>x.d<=end;
 const available=(x,lag,day)=>!report.historical||new Date(Date.UTC(+x.d.slice(0,4),+x.d.slice(5,7)-1+lag,day)).toISOString().slice(0,10)<=end;
 const months=indexed(P.demand.filter(x=>available(x,1,15)).map(x=>{
   const row={...x};
   if(!available(x,x.d.endsWith('-01')?3:2,6))for(const k of ['thru','thru_y','rollThru','mot'])row[k]=null;
   if(report.historical&&x.d.endsWith('-01')&&!available(x,2,15))for(const k of ['exp','exp_y','rollExp','us_y','eu_y','asean_y'])row[k]=null;
   return row;
 }));
 const pmi=indexed(P.pmi.filter(x=>available(x,1,5)));
 function empty(){
   setup('历史复盘','截至 '+end+' 暂无对应历史快照',[]);
   tab.replaceChildren();$('#industryTableFold').hidden=true;
   note.textContent='该来源尚未覆盖所选时段，未使用后续数据补齐。';
 }

 const exp=latest(months,'exp'),thru=latest(months,'thru'),pm=last(pmi);
 function demand(i){
   if(!exp&&!thru&&!pm)return empty();
   const cut=a=>i?a:a.slice(-12);
   const data=cut(months),ports=cut(months.filter(x=>thru&&x.d<=thru.d));
   setup('需求端 · 月度','出口金额受价格和汇率影响，不能直接等同于集装箱货量',[
    ['全国港口吞吐量',thru,'thru','万 TEU','单月同比 '+delta(thru?.thru_y)],
    ['中国出口额',exp,'exp','亿美元','单月同比 '+delta(exp?.exp_y)],
    ['吞吐量滚动同比',latest(months,'rollThru'),'rollThru','%','近 3 个月合计对比去年同期'],
    ['出口额滚动同比',latest(months,'rollExp'),'rollExp','%','近 3 个月合计对比去年同期']]);
   function demandTrend(group,title,u,arr,key,label,roll,color){
     if(!arr.some(x=>Number.isFinite(x[key])))return;
     const c=plot(group,title,u,arr.map(x=>({...x,yoy:x[roll]})),[[key,label,color]],'右轴柱形为滚动 3 个月同比，缺少完整窗口时留空');
     c.volume=c.rows.some(x=>Number.isFinite(x.yoy));
     c.extra=x=>'滚动三月同比　'+delta(x.yoy)+'<br>单月同比　'+delta(x[key+'_y']);
     draw(c);
   }
   demandTrend('ports','全国港口集装箱吞吐量','万 TEU',ports,'thru','月吞吐量','rollThru',0);
   demandTrend('trade','中国海关出口额','亿美元',data,'exp','月出口额','rollExp',1);
   const regions=cut(months.filter(x=>x.d<=latest(months,'us_y')?.d));
   $('#industryMore').hidden=!regions.length&&!pm;
   $('#industryMore summary').textContent='分地区出口与欧美制造业 PMI';
   if(regions.length)line('#industryExtra','region','分地区出口同比','%',regions,[['asean_y','东盟'],['eu_y','欧盟',1],['us_y','美国',2]],'截至 '+last(regions).d+' · 1、2 月沿用源表合并口径');
   if(pm)line('#industryExtra','pmi','欧美制造业 PMI','指数',cut(pmi),[['us','美国'],['eu','欧元区',1]],'截至 '+pm.d+' · 50 为荣枯线，采用月度终值');
   table(tab,'需求月度明细',['月份','吞吐（万 TEU）','同比','滚动 3 月','出口（亿美元）','同比','滚动 3 月','美国 PMI','欧元区 PMI','港口来源'],
    rev(data).map(x=>{const m=pmi.find(y=>y.d===x.d);return [x.d,fmt(x.thru),delta(x.thru_y),delta(x.rollThru),fmt(x.exp),delta(x.exp_y),delta(x.rollExp),fmt(m?.us),fmt(m?.eu),x.mot?link(x.mot,"月报"):x.thru!=null?"工作簿":"—"]}),6);
   note.innerHTML=report.historical?'历史按可用时间近似筛选，出口取次月 15 日、吞吐量隔月 6 日、PMI 次月 5 日。未还原当期发布版本。':'全国吞吐量优先取交通运输部月报，缺少月报时沿用工作簿。滚动同比按表内近 3 个月合计与上年同期复算，可能与官方可比口径不同。港口窗口仅含 1、2 月之一时留空。来源包括港口工作簿、'+link(src.exp,'11 月出口')+'、'+link(src.pmi,'制造业 PMI 历史')+'、'+link(src.us,'美国终值')+'、'+link(src.eu,'欧元区终值')+'。';
 }
 const fleet=__COST__.fleet.filter(dated).map(x=>({...x,t:Date.parse(x.d)/86400000,size:x.fleet/10000}));
 const cst=indexed(P.cst.filter(dated)),rst=rows(S.rst_dates,{suez:S.rst_suez,cape:S.rst_cape,ae:S.macro_redsea_ae}).filter(dated);

 const percent=a=>a.map(v=>Number.isFinite(v)?v*100:null);
 const supplyQ=rows(S.su_dates,{growth:percent(S.fleet_y),order:percent(S.order),idle:percent(S.idle_r)}).filter(x=>!report.historical||x.d.replace(' ','')<=report.end);
 for(const x of supplyQ){
   const key=x.d.replace(' ','');
   x.orderBasis=/^2025Q[234]$/.test(key)?'插值':/^2026Q[123]$/.test(key)?'邻近时点估算':'源表值';
   x.orderEstimate=x.orderBasis!=='源表值';
 }
 const q=last(supplyQ),red=last(rst),blank=last(cst),ae=latest(rst,'ae');
 function supply(){
   if(!q&&!fleet.length&&!blank)return empty();
   setup('供给端','季度指标按季末，停航率按发布日',[
    ['全球运力同比',q,'growth','%',fleet.length?last(fleet).d+' · '+fmt(last(fleet).size)+' 万 TEU':'季末数据'],
    ['订单 / 总运力',q,'order','%',q?.orderBasis||'暂无快照'],
    ['闲置率',q,'idle','%','全球闲置运力占比'],
    ['计划停航率',blank,'blank','%',blank?blank.window+' · '+blank.cancel+' / '+blank.plan+' 航次':'暂无快照']]);
   if(q)plot('fleetQuarter','全球运力同比与闲置率','%',supplyQ,[['growth','同比增速'],['idle','闲置率',3]],'行业供需工作簿 · 季末参考值');
   const orders=q&&plot('fleetQuarter','全球手持订单占总运力','%',supplyQ,[['order','订单占比',1]],'圆点为源表值，空心菱形为插值，实心菱形为邻近时点估算');
   if(orders)orders.extra=x=>'口径　'+x.orderBasis;
   range.hidden=true;
   $('#industryTableFold').hidden=!blank;
   table(tab,'Drewry 停航计划',['发布日','覆盖周','计划航次','停航航次','停航率'],rev(cst).map(x=>[x.d,x.window,fmt(x.plan,0),fmt(x.cancel,0),pct(x.blank)]));
   note.innerHTML='全球订单使用总运力作分母，2025Q2–Q4 为插值，2026 年部分数据按邻近日期估算。各图按自身频率截取。'+link('alphaliner-weekly.html','Alphaliner')+'　'+link('drewry-weekly.html#cst','Drewry')+'　'+link('sse-weekly.html','SSE');
 }
 function policy(){
   range.replaceChildren();
   const region=latest(months,'us_y');
   if(report.historical&&!region&&!red&&!blank&&!ae)return empty();
   setup('政策与事件',report.historical?'按截点回看量化指标，未还原当时政策文本':'事件影响为条件分析，不直接计入利润预测',[]);
   tab.classList.add('events');
   const events=[
     ['红海与苏伊士',red?`${red.d}<br>苏伊士 ${red.suez} 艘 · 好望角 ${red.cape} 艘`:'暂无通航快照','复航可能释放有效运力','绕航减少可节省燃油与船期',ae?link('drewry-weekly.html#rst',ae.d+' 经苏伊士运力 '+pct(ae.ae)):'关注亚欧运力回流'],
     ['欧美贸易',region?region.d+' 出口同比<br>美国 '+delta(region.us_y)+'　欧盟 '+delta(region.eu_y):'暂无出口快照','关税变化可能引发抢运或需求回落','出货波动影响调船与空箱调配','<a href="#lanes">跨太平洋及亚欧货量 ↗</a>'],
     ['计划停航',blank?blank.d+' · '+pct(blank.blank)+'<br>'+blank.window+' · '+blank.cancel+' / '+blank.plan+' 航次':'暂无计划快照','撤班可能收紧短期供给','空班与改配影响单箱成本',link('drewry-weekly.html#cst','查看停航计划')+' · 重叠窗口不累加']
   ];
   if(!report.historical)events.push(
     ['欧盟碳市场',last(M.years)+' 年碳价约 '+fmt(last(M.ets))+' 欧元/吨','附加费可能转嫁部分成本','碳价与欧洲航程影响履约成本',link('https://climate.ec.europa.eu/areas-action/transport-decarbonisation/reducing-emissions-shipping-sector_en','EU ETS')+' · 碳价及附加费'],
     ['船舶碳强度','未接入公司单船评级','限速可能影响有效运力','航速与改造影响油耗和资本开支',link('https://www.imo.org/en/mediacentre/hottopics/pages/eexi-cii-faq.aspx','IMO')+' · CII 评级及节能改造']);
   table(tab,'事件跟踪',['事件','最新可用数据','运价影响','成本影响','重点观察'],events);
   $('#industryMore').hidden=!red;
   $('#industryMore summary').textContent='红海及好望角通航趋势';
   if(red)line('#industryExtra','rst','红海与好望角通航','艘 / 周',rst,[['suez','苏伊士'],['cape','好望角',3]],'通航艘数不能换算为运力占比');
   note.textContent='欧美出口金额受价格和汇率影响，不能单独识别贸易政策影响。亚欧运力经苏伊士比例按最近披露日列示。';
 }
 choices($('#industryTabs'),['需求端','供给端','政策与事件'],mode,i=>{
   mode=i;range.hidden=false;$('#industryMore').open=false;
   $('#industryTableFold').classList.toggle('plain',i===2);
   $('#industryTableFold').open=i===2;
   $('#industryTableFold summary').textContent=['需求月度明细','停航计划明细','政策与事件'][i];
   if(i===0)choices(range,['近 12 月','全部月份'],demandRange,j=>{demandRange=j;demand(j)});
   if(i===1)supply();
   if(i===2)policy();
 });
 });
})();
