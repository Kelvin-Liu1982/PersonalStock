// 船队为运营商快照。财报成本和单箱 EBIT 分别使用人民币和美元。
const showCosts=(()=>{
const {fleet,half,fx}=__COST__;
const pct=n=>Number.isFinite(n)?fmt(n)+'%':'—';
const diff=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:null;
const reverse=a=>a.slice().reverse();
const chartCost=(name,u,data,defs,foot='',group='cost')=>line('#costPlots',group,name,u,data,defs,foot);
function highlights(id,items){
 $(id).innerHTML=items.map(([name,value,unit,foot,digits=2],i)=>
  `<article style="--c:${colors[i]}"><div class="label">${name}</div><div class="value">${fmt(value,digits)}<small>${unit}</small></div><small>${foot}</small></article>`).join('');
}
const tenK=n=>Number.isFinite(n)?n/1e4:null;
choices($('#fleetRange'),['近 8 期','近 16 期','全部快照'],2,i=>{
 reset('#fleetPlots');reset('#fleetMore');
 const rows=fleet.filter(r=>r.d<=report.marketDate).slice(-[8,16,Infinity][i]);
 $('#fleetTableFold').hidden=!rows.length;
 if(!rows.length){
   $('#fleet h2 small').textContent='截至 '+report.marketDate;
   summary('#fleet','暂无历史船队快照。','Alphaliner 快照不向前填充。');
   $('#fleetCards').replaceChildren();$('#fleetTable').replaceChildren();return;
 }
 const start=rows.find(r=>r.cosco&&r.fleet);
 const data=rows.map(r=>({...r,t:Date.parse(r.d)/86400000,
  growth:start?change(r.cosco,start.cosco):null,world:start?change(r.fleet,start.fleet):null,
  own:tenK(r.owned),hire:tenK(r.charter),orders:tenK(r.order),size:tenK(r.cosco)}));
 const r=last(data);
 $('#fleet h2 small').textContent='COSCO Group · '+r.d;
 summary('#fleet',`较 ${start?.d||'—'}，集团运力 ${delta(r.growth)}，全球运力 ${delta(r.world)}，份额变化 ${delta(diff(r.share,start?.share),' 个百分点')}。`,
 '累计增速以所选区间首个公司和全球均有数据的快照为基期。全球份额按同日集团运力除以全球在运营运力计算。运营商与上市公司合并范围尚未核齐，未用快照推算上市公司周转效率或租赁负债。');
 highlights('#fleetCards',[
  ['集团总运力',r.size,'万 TEU',fmt(r.cosco_ships,0)+' 艘 · 全球第 '+fmt(r.rank,0)+' 位'],
  ['全球运力份额',r.share,'%','全球 '+fmt(tenK(r.fleet))+' 万 TEU'],
  ['自有运力占比',r.ownPct,'%','租入 '+fmt(r.hire)+' 万 TEU'],
  ['订单 / 现有运力',r.orderPct,'%',fmt(r.order_ships,0)+' 艘 · '+fmt(r.orders)+' 万 TEU']]);
 const plot=(name,u,defs,foot,target='#fleetPlots')=>line(target,'fleet',name,u,data,defs,foot);
 plot('区间累计运力增速','%',[['growth','集团'],['world','全球']],'基期为所选区间首个共同快照');
 plot('全球运力份额','%',[['share','集团份额',1]],'分母为全球在运营运力','#fleetMore');
 plot('运力构成','万 TEU',[['own','自有'],['hire','租入',3]],'按运力拆分，缺失或不一致的快照断线');
 const order=plot('手持订单','万 TEU',[['orders','订单',2],['size','现有运力',0]],'订单为待交付运力，不代表未来净增量','#fleetMore');
 const mode=document.createElement('div');
 mode.className='choices';
 order.el.querySelector('.zoom').before(mode);
 const unit=order.el.querySelector('.head small');
 const keys=order.el.querySelectorAll('.key');
 choices(mode,['规模','订单占比'],0,j=>{
   order.unit=unit.textContent=j?'%':'万 TEU';
   order.series[0].key=j?'orderPct':'orders';
   order.series[0].name=j?'订单 / 现有运力':'订单';
   order.series.forEach((s,k)=>{
     s.hide=!!(j&&k);
     keys[k].hidden=s.hide;
     keys[k].disabled=!!j;
     keys[k].classList.remove('off');
     keys[k].innerHTML=s.name+'<b>'+display(order,r[s.key])+'</b>';
   });
   order.extra=x=>j?'订单　'+fmt(x.orders)+' 万 TEU':'订单 / 现有运力　'+pct(x.orderPct);
   draw(order);
 });
 table($('#fleetTable'),'船队快照 · 万 TEU',['日期','全球','集团','全球份额','自有','租入','自有占比','手持订单','订单占比'],
 reverse(data).map(x=>[x.d+(x.mismatch?' *':''),fmt(tenK(x.fleet)),fmt(x.size),pct(x.share),fmt(x.own),fmt(x.hire),pct(x.ownPct),fmt(x.orders),pct(x.orderPct)]));
});

report.on(()=>$('#fleetRange .on').click());
const control=$('#costControl'),note=$('#costNote'),range=$('#costRange');
const title=text=>$('#shipping h2 small').textContent=text;
const parts=['equip','voyage','vessel','other'];
const names=['设备及货运','航程','船舶','其他业务'];
function structure(i){
 reset('#costPlots');
 const data=report.scope(i?C:half).map((r,t)=>({...r,d:r.period,t,per:r.total*1e4/r.vol}));
 const selector=document.createElement('select');
 selector.setAttribute('aria-label','成本分项报告期');
 control.replaceChildren(selector);
 for(const x of reverse(data))selector.add(new Option(x.d,x.d));
 selector.onchange=()=>{
   const r=data.find(x=>x.d===selector.value);
   const old=data.find(x=>x.d===(Number(r.d.slice(0,4))-1)+r.d.slice(4));
   const inc=k=>diff(r[k],old?.[k]);
   const unit=k=>r[k]*1e4/r.vol;
   const share=(x,k)=>x?x[k]/x.total*100:null;
   title(r.d+' · '+(i?'全年':'上半年'));
   summary('#cost',old?`航运成本同比 ${delta(change(r.total,old.total))}，货量 ${delta(change(r.vol,old.vol))}，单箱营业成本 ${delta(change(r.per,old.per))}。`:'当前为首个报告期，缺少同期比较数据。',
   '各项成本按集团航运业务总成本计算占比，按同期集团货量分摊至每 TEU。同比增减额相加等于总成本变动。按各期原报表列示，后续追溯调整可能使披露增速与这里的复算结果不同。');
   highlights('#costCards',[
    ['航运营业成本',r.total,'亿元','同比 '+delta(change(r.total,old?.total))],
    ['集团货量',r.vol,'万 TEU','同比 '+delta(change(r.vol,old?.vol))],
    ['单箱营业成本',r.per,'元 / TEU','同比 '+delta(change(r.per,old?.per))],
    ['成本同比增减额',inc('total'),'亿元','比较期 '+(old?.d||'—')]]);
   table($('#costTable'),r.d+' 成本构成与变动',['分项','金额（亿元）','同比','占比','占比变化（百分点）','单箱（元）','增减贡献（亿元）'],
    ['total',...parts].map((k,j)=>[j?names[j-1]:'合计',fmt(r[k]),delta(change(r[k],old?.[k])),pct(share(r,k)),delta(diff(share(r,k),share(old,k)),''),fmt(unit(k)),delta(inc(k),'')]));
   note.innerHTML=(r.report?`<a href="${r.report}" target="_blank" rel="noopener noreferrer">查看 ${r.d} 半年报 ↗</a>　`:'')+
     '燃油含在航程成本中，租船含在船舶成本中。未按固定比例拆算。单箱营业成本按财报人民币金额计算，含其他业务成本。';
 };
 selector.onchange();
 chartCost('历期单箱营业成本','元 / TEU',data,[['per','单箱成本']],'图例为最新一期，报告期选择联动指标卡与下表');
 stack(append('#costPlots',''),'历期航运成本结构',data.map(x=>x.d),names,parts.map(k=>data.map(x=>100*x[k]/x.total)));
}
function drivers(i){
 reset('#costPlots');
 const end=report.marketDate;
 const {fuel,source}=__QUARTERLY__.model.effective;
 const period=d=>d.slice(0,4)+'Q'+Math.ceil(Number(d.slice(5,7))/3);
 const groups=new Map();
 for(const x of fuel.filter(x=>x.d<=end)){
   const k=period(x.d);
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(x);
 }
 const full=[...groups].map(([d,weeks],t)=>{
   const start=Date.UTC(+d.slice(0,4),(+d.at(-1)-1)*3,1);
   const stop=Math.min(Date.UTC(+d.slice(0,4),+d.at(-1)*3,0),Date.parse(end));
   const complete=Date.parse(weeks[0].d)-start<7*86400000 && stop-Date.parse(last(weeks).d)<8*86400000 &&
     weeks.every((x,j)=>!j||Date.parse(x.d)-Date.parse(weeks[j-1].d)===604800000);
   return {d,t,n:weeks.length,end:last(weeks).d,value:complete?weeks.reduce((sum,x)=>sum+x.value,0)/weeks.length:null};
 });
 const quarters=full.slice(-[4,8,Infinity][i]);
 const rates=fx.filter(x=>!report.historical||new Date(Date.UTC(+x.d.slice(0,4),+x.d.slice(5,7),15)).toISOString().slice(0,10)<=end).slice(-[12,24,Infinity][i]).map((x,t)=>({...x,t}));
 const annual=rows(M.years,{charter:M.charter,ets:M.ets}).filter(x=>!report.historical||(+x.d+1)+'-03-31'<=end);
 const a=last(annual),f=last(rates),q=last(full),prior=full.at(-2);
 const current=q?.d===period(end)?q:null;
 const deltaFuel=change(current?.value,prior?.value);
 title('市场截至 '+end);
 control.textContent='周价按自然季度等权平均';
 summary('#cost',current?.value?`${q.d} 新加坡 VLSFO 均价 ${fmt(q.value)} 美元/吨，较上季全季 ${delta(deltaFuel)}，共 ${q.n} 周。`:'本季缺少连续船燃周价，均值留空。',
 '与业绩预测共用同一周价。此处按自然季度，预测按所选滞后窗口。月均汇率在历史复盘中从次月 15 日起计入。租船与碳价为年度近似值，历史按次年一季度末起展示。');
 highlights('#costCards',[
  ['VLSFO 季均价',current?.value,'美元 / 吨',current?'周价至 '+q.end:'暂无历史数据'],
  ['美元兑人民币',f?.rate,'元 / 美元',f?f.d+' 月均值':'暂无数据',4],
  ['Harpex 租船费率',a?.charter,'点',a?a.d+' 年度近似值':'暂无数据'],
  ['EU ETS 碳价',a?.ets,'欧元 / 吨',a?a.d+' 年度近似值':'暂无数据']]);
 if(quarters.some(x=>x.value))chartCost('新加坡 VLSFO 季均价','美元 / 吨',quarters,[['value','自然季度']],'首季或中间缺周留空，进行中季度仅取已归档周','costFuel');
 if(rates.length)chartCost('美元兑人民币月均汇率','元 / 美元',rates,[['rate','月均',3]],'来源为美联储 G.5，经 FRED 发布','costFX');
 table($('#costTable'),'低频成本参考 · 年度近似值',['年度','Harpex（点）','同比','EU ETS（欧元 / 吨）','同比'],
 reverse(annual).map(x=>[x.d,...['charter','ets'].flatMap(k=>[fmt(x[k]),delta(change(x[k],annual[x.t-1]?.[k]))])]));
 $('#costTableFold').hidden=!annual.length;
 note.innerHTML=`<a href="${source}" target="_blank" rel="noopener">新加坡 VLSFO ↗</a> · <a href="https://fred.stlouisfed.org/series/EXCHUS" target="_blank" rel="noopener">FRED 汇率 ↗</a> · 市场报价不等于实际采购成本。周价及油耗敏感性见业绩预测。`;
}
let annualMode=0,driverRange=1;
return structureMode=>{
 control.replaceChildren();
 $('#costTableFold').hidden=false;
 $('#costTableFold summary').textContent=structureMode?'财报成本构成与变动':'租船及碳价年度明细';
 if(structureMode){
   const hasYear=report.scope(C).length>0;
   choices(range,['半年报','年报'],hasYear?annualMode:0,i=>{annualMode=i;structure(i)});
   range.lastElementChild.disabled=!hasYear;
 }else choices(range,['近 1 年','近 2 年','全部历史'],driverRange,i=>{driverRange=i;drivers(i)});
};
})();
