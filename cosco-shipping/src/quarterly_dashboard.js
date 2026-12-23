// 公司经营数据以已披露季为准，指数按各自发布日汇总。
(()=>{
const {ops,base,rates}=__QUARTERLY__;
const history=[...base,...ops];
const quarterId=d=>Number(d.slice(0,4))*4+Number(d.at(-1))-1;
const byId=new Map(history.map(r=>[quarterId(r.d),r]));
const prior=(r,n)=>byId.get(quarterId(r.d)-n);
const company=new Map(ops.map((r,i)=>[r.d,{...r,foreign:__QUARTERLY__.overview.single[i].foreign}]));
const profit=new Map(F.q.map(r=>[r.period,r.np]));
const ranges=['近 8 季','近 12 季','全部季度'];
const cut=(rows,i)=>rows.slice(-[8,12,Infinity][i]);
const signed=v=>(v>0?'+':'')+fmt(v);
const percent=v=>Number.isFinite(v)?fmt(v)+'%':'—';
const rateKeys=[['scfi','SCFI 季均值','点'],['ccfi','CCFI 季均值','点'],['wci','WCI 季均值','美元 / FEU'],['ratio','SCFI / CCFI','倍']];
let rateRange=1;
function rateHistory(){
 reset('#ratePlots');
 if(!$('#rateTableFold').open)return;
 const target=__QUARTERLY__.outlooks[report.end];
 const samples=cut([...rates.filter(x=>x.t<target.t),target],rateRange);
 const data=samples.map(r=>({d:r.d,t:r.t,sc:r.scfi?.value,cc:r.ccfi?.value}));
 line('#ratePlots','rates','SCFI 与 CCFI 季均值','点',data,[['sc','SCFI'],['cc','CCFI',1]],target.d+' 仅含截至 '+report.cutoff+' 的期次。');
 table($('#rateTable'),'季度运价与经营结果',['季度','SCFI','CCFI','WCI（美元/FEU）','SCFI / CCFI','外贸单箱收入（美元）','单箱 EBIT（美元）','归母净利润（亿元）'],
 samples.reverse().map(r=>{
   const o=r!==target?company.get(r.d):null;
   return [r.d+(r===target?'<span class="tag">前瞻</span>':''),...rateKeys.map(([key])=>r[key]?`<span title="${r[key].count} 期 · 截至 ${r[key].end}">${fmt(r[key].value,key==='ratio'?3:2)}</span>`:'—'),fmt(o?.foreign),fmt(o?.unit),fmt(o?profit.get(r.d):null)]
 }));
}
choices($('#ratePeriod'),ranges,1,i=>{rateRange=i;rateHistory()});
$('#rateTableFold').ontoggle=rateHistory;
report.render(()=>{
 const r=__QUARTERLY__.outlooks[report.end];
 $('#outlook h2 small').textContent=r.d+' · '+(report.historical?'历史截点 ':'截至 ')+report.cutoff;
 const growth=(k,b)=>delta(change(r[k]?.value,r[k]?.[b]));
 summary('#outlook',`较上季全季均值，SCFI ${growth('scfi','prev')}，CCFI ${growth('ccfi','prev')}，WCI ${growth('wci','prev')}。`,
 '前瞻与预测使用相同的目标季度和自然日截点。全季比较取上季所有有效报价，同期数取比较季前 N 期，少于 N 期留空。停发日不补值，SCFI / CCFI 按同日比值取平均。历史报告期复盘不代表当时财报均已披露。');
 $('#rates').innerHTML=rateKeys.map(([k,name,u],j)=>{
   const x=r[k],digits=k==='ratio'?3:2;
   const row=(b,text)=>`<div title="比较均值 ${fmt(x?.[b],digits)}">${text}<b>${growth(k,b)}</b></div>`;
   return `<article style="--c:${colors[j]}"><div class="label">${name}<small>${x?.count||0} 期</small></div>
   <div class="value">${fmt(x?.value,digits)}<small>${u}</small></div>
   <div class="compare">${row('prev','较上季全季')}${row('prevMatched',x?'较上季前 '+x.count+' 期':'较上季同期数')}${row('yearMatched',x?'较去年同季前 '+x.count+' 期':'较去年同期数')}</div>
   <div class="note">${x?'最新报价 '+x.end:'本季暂无可用报价'}</div></article>`
 }).join('');
 rateHistory();
});

// 对称分解将货量与单位指标同时变化的交互项各分一半，万 TEU × 元/TEU ÷ 10000 = 亿元。
function contributions(cur,old,field){
 const volume=(cur.vol-old.vol)*(cur[field]+old[field])/20000;
 const unit=(cur[field]-old[field])*(cur.vol+old.vol)/20000;
 return {volume,unit,total:volume+unit}
}
function waterfall(title,u,steps,labels,foot){
 const c=chart('#bridgeGrid',title,u,'bridge',[]);
 c.note.innerHTML=foot;
 c.custom=()=>{
   const w=c.plot.clientWidth,h=c.plot.clientHeight;
   if(!w)return;
   const hi=Math.max(...steps),lo=Math.min(...steps);
   const y=v=>30+(hi-v)/(hi-lo||1)*(h-82);
   const step=w/4,bw=step*.56;
   let svg=`<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" role="img" aria-label="${title}"><path d="M8 ${y(0)}H${w-8}" stroke="#cfdbe4"/>`;
   labels.forEach((label,j)=>{
     const direct=j===0||j===3,from=direct?0:steps[j],to=steps[j===3?3:j+1];
     const amount=to-from,x=step*(j+.5),top=Math.min(y(from),y(to));
     const fill=direct?(j?'#106570':'#6589a6'):amount>0?'#cc3046':'#148259';
     const text=direct?fmt(amount):signed(amount);
     if(j<3)svg+=`<path d="M${x+bw/2} ${y(to)}h${step-bw}" stroke="#94a8b9" stroke-dasharray="4 3"/>`;
     svg+=`<rect x="${x-bw/2}" y="${top}" width="${bw}" height="${Math.max(1,Math.abs(y(to)-y(from)))}" rx="3" fill="${fill}"><title>${label}　${text} ${u}</title></rect>
      <text x="${x}" y="${top-8}" text-anchor="middle" style="fill:${fill};font-weight:650">${text}</text>
      <text x="${x}" y="${h-15}" text-anchor="middle">${label}</text>`
   });
   c.plot.innerHTML=svg+'</svg>'
 };
 c.custom()
}
function attribution(){
 reset('#bridgeGrid');
 const r=report.row,old=prior(r,report.lag),name=report.label;
 const {volume,unit,total}=contributions(r,old,'unit');
 const revenue=r.business-old.business,net=r.unit-old.unit,other=net-revenue;
 summary('#bridge',`航运 EBIT ${name} ${delta(change(r.ebit,old.ebit))}，货量贡献 ${delta(volume,' 亿美元')}，单箱盈利贡献 ${delta(unit,' 亿美元')}。`,
 '货量变化乘以平均单箱 EBIT，单箱 EBIT 变化乘以平均货量，两者之和为航运 EBIT 变动。右图按单箱收入变化及其他损益变化分解，分项四舍五入可能产生尾差。');
 waterfall('航运 EBIT '+name+'变动','亿美元',[0,old.ebit,old.ebit+volume,r.ebit],[old.d,'货量变化','单箱盈利变化',r.d],
    `合计 ${delta(total,' 亿美元')} · 货量 ${delta(volume,' 亿')} · 单箱盈利 ${delta(unit,' 亿')}`);
 if(!Number.isFinite(r.business)||!Number.isFinite(old.business)){
   append('#bridgeGrid','<h3>单箱 EBIT 变动</h3><p>缺少可比单箱收入。</p>');return;
 }
 waterfall('单箱 EBIT '+name+'变动','美元 / TEU',[0,old.unit,old.unit+revenue,r.unit],[old.d,'单箱收入','成本及其他损益',r.d],
    `合计 ${delta(net,' 美元')} · 收入 ${delta(revenue,' 美元')} · 其余 ${delta(other,' 美元')}`);
}
let shipRange=1;
function shipping(){
 reset('#shipPlots');
 const r=report.row,old=prior(r,report.lag);
 const abroad=x=>x.routes.reduce((sum,v,j)=>sum+(j===3?0:v.usd*v.vol),0)/(x.vol-x.routes[3].vol);
 const series=cut(report.scope(ops),shipRange).map(x=>({...x,foreign:abroad(x),dom:x.routes[3].cny,spread:x.business==null?null:x.business-x.unit,yoy:change(x.vol,prior(x,report.lag)?.vol)}));
 summary('#unit',`货量${report.label} ${delta(change(r.vol,old.vol))}，外贸单箱收入 ${delta(change(abroad(r),abroad(old)))}，内贸单箱收入 ${delta(change(r.routes[3].cny,old.routes[3].cny))}。`,
 '外贸按四条国际航线的美元收入合计除以相应货量，内贸按中国大陆航线人民币收入除以该航线货量。单箱收入与 EBIT 的差额不同于财报单箱营业成本。');
 const plot=(name,u,defs)=>line('#shipPlots','ship',name,u,series,defs);
 const c=plot('单季货运量','万 TEU',[['vol','集团货量']]);
 c.volume=true;
 c.extra=x=>'货量'+report.label+'　'+percent(x.yoy);
 c.el.querySelector('.legend').insertAdjacentHTML('beforeend',`<span>右轴${report.label}　<span class="up">■ 增长</span>　<span class="down">■ 下降</span></span>`);
 draw(c);
 plot('外贸单箱收入','美元 / TEU',[['foreign','外贸']]);
 plot('单箱收入与盈利','美元 / TEU',[['business','收入'],['spread','成本及其他',1],['unit','EBIT',2]]);
 plot('航运 EBIT 利润率','%',[['margin','利润率',3]]).extra=x=>'单箱 EBIT　'+fmt(x.unit)+' 美元';
 table($('#unitTable'),'单箱指标 · 美元 / TEU，内贸为元 / TEU',['季度','货量（万 TEU）','外贸','内贸','航运业务','全航线','成本及其他','单箱 EBIT','EBIT（亿美元）','利润率'],
 series.slice().reverse().map(x=>[x.d,...['vol','foreign','dom','business','freight','spread','unit','ebit'].map(k=>fmt(x[k])),percent(x.margin)]));
}
let shipTab=0;
function operating(){
 const tab=$('#shipView').children[2];
 tab.disabled=!report.scope(__COST__.half).length;
 if(shipTab===2&&tab.disabled){$('#shipView button').click();return}
 $('#shipping h2 small').textContent=report.end+' · '+report.label;
 $('#bridge').hidden=shipTab!==0;
 $('#unit').hidden=shipTab!==1;
 $('#cost').hidden=shipTab<2;
 if(!shipTab)attribution();
 else if(shipTab===1)shipping();
 else showCosts(shipTab===2);
}
choices($('#shipPeriod'),ranges,1,i=>{shipRange=i;if(shipTab===1)shipping()});
choices($('#shipView'),['业绩归因','量价与盈利','成本结构','成本驱动'],0,i=>{shipTab=i;operating()});
report.on(operating);

const names=['跨太平洋','亚欧','亚洲区域内','中国大陆','其他国际'];
let selected=last(ops),offset=4,range=1;
function routeTrends(){
 reset('#lanePlots');
 if(!$('#laneHistory').open)return;
 const data=cut(ops.slice(0,selected.t+1),range).map(r=>({
    d:r.d,t:r.t,...Object.fromEntries(r.routes.map((x,j)=>['r'+j,j===3?x.cny:x.usd]))
 }));
 line('#lanePlots','lanes','国际航线单箱收入','美元 / TEU',data,[0,1,2,4].map(j=>['r'+j,names[j],j]));
 line('#lanePlots','lanes','中国大陆单箱收入','元 / TEU',data,[['r3','内贸',3]]);
}
function routeAnalysis(){
 const cur=selected,base=prior(cur,offset);
 const mode=offset===4?'同比':'环比';
 table($('#routeDetail'),cur.d+' 航线经营明细',['航线','货量（万 TEU）',mode,'收入（亿元）',mode,'单箱收入',mode,'收入贡献（亿元）'],
 cur.routes.map((row,j)=>{
   function block(k,unit=''){
     return [fmt(row[k])+unit,delta(change(row[k],base?.routes[j][k]))]
   }
   return [names[j],...block('vol'),...block('rev'),...(j===3?block('cny',' 元'):block('usd',' 美元')),delta(row.rev-base.routes[j].rev,'')]
 }));
 const recent=ops.slice(0,cur.t+1).slice(-6);
 stack($('#split'),'季度货量结构 · 最近 '+recent.length+' 季',recent.map(r=>r.d),names,names.map((_,j)=>recent.map(r=>r.routes[j].vol/r.vol*100)));
 const el=$('#effects');
 if(!base){el.textContent='缺少比较期数据';return}
 const values=cur.routes.map((r,j)=>contributions(r,base.routes[j],'cny'));
 const max=Math.max(.001,...values.map(v=>Math.abs(v.total)));
 const sum=values.reduce((a,v)=>a+v.total,0);
 el.innerHTML=`<div class="head"><h3>航线收入${mode}贡献</h3><small>${base.d} → ${cur.d} · 亿元</small></div>
 <div class="legend"><span>五条航线合计变动　${delta(sum,' 亿元')}</span></div>
 <table><thead><tr><th>航线</th><th>货量贡献</th><th>单箱收入贡献</th><th>合计</th><th>增减额</th></tr></thead>
 <tbody>${values.map((v,j)=>{
   const wide=50*Math.abs(v.total)/max;
   return `<tr><td>${names[j]}</td><td>${delta(v.volume,'')}</td><td>${delta(v.unit,'')}</td><td>${delta(v.total,'')}</td>
   <td><div class="track"><i style="left:${v.total<0?50-wide:50}%;width:${wide}%;background:var(--${v.total<0?'green':'red'})"></i></div></td></tr>`
 }).join('')}</tbody></table>`
}
$('#laneHistory').addEventListener('toggle',routeTrends);
choices($('#laneRange'),ranges,1,i=>{range=i;routeTrends()});
report.render(()=>{
 selected=report.row;offset=report.lag;
 $('#laneContext').textContent=selected.d+' · '+report.label+'贡献';
 routeAnalysis();routeTrends();
 const years=R.years.filter(y=>y+'Q4'<=report.end),n=years.length-1;
 if(n<0){
   $('#routes').textContent='所选季度前暂无完整年报';
   $('#routeTable').replaceChildren();return
 }
 stack($('#routes'),'年度航线货量结构',years,R.routes,R.routes.map(name=>R.vol_share[name].slice(0,n+1)));
 table($('#routeTable'),'航线结构对照',['航线',years[n]+' 货量占比',years[n]+' 收入占比',selected.d+' 货量占比'],
 R.routes.map((name,j)=>[name,pct1(R.vol_share[name][n]),pct1(R.rev_share[name][n]),pct1(selected.routes[j].vol*100/selected.vol)]));
 function pct1(v){return fmt(v,1)+'%'}
});
})();
