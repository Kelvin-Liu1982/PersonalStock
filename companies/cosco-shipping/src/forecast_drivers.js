 const eff=__QUARTERLY__.model.effective;
 const methods=['环比回归','水平回归','滚动 GAP','固定 GAP'];
 const windowName=i=>i?'滞后 '+eff.lags[i]+' 周':'自然季度';
 const spec=i=>windowName(Math.floor(i/4))+' · '+methods[i%4];
 const range=w=>w.start+' 至 '+w.end+'（'+w.n+' 期）';
 const assumptions=new Map();
 const standard=e=>({method:e.pick%4,lag:Math.floor(e.pick/4),fuel:2,oil:0,burn:.34,recovery:50,route:1,detour:0,hire:0});
 function scenario(r,p){
   const e=r.effective, w=e.fuels[p.fuel], rate=e.predicted[4*p.lag+p.method];
   if(!w||!(rate>0))return null;
   const price=w.now.value+p.oil;
   if(price<=0)return null;
   const b=precision(r.inputs);
   const gross=(price-w.prev.value)*p.burn;
   const net=gross*(1-p.recovery/100);
   const sail=price*p.burn*p.detour/100;
   const nonfuel=b.spread-w.prev.value*p.burn;
   const extra=nonfuel*(p.route-1);
   const spread=b.spread+net+sail+extra+p.hire;
   if(nonfuel<0||spread<0)return null;
   const foreign=100*(rate/r.anchor.foreign-1);
   const rateOnly=earningsCase(r,{...b,foreign});
   const result=earningsCase(r,{...b,foreign,spread});
   return {...result,rateOnly,price,net,gross,sail,extra,spread};
 }
 const inputDefs=[
   ['oil','油价调整 · 美元/吨',-1000,2000],['burn','综合油耗 · 吨/TEU',0,1],
   ['recovery','额外回收比例 %',0,100],['route','非油成本系数',0.5,2],
   ['detour','绕航增量油耗 %',-50,100],['hire','租船增量 · 美元/TEU',-500,500]
 ];
 function drivers(r){
   heading.textContent=r.base+' → '+r.d+' · '+(r.actual!=null?'历史模拟':'条件测算');
   const e=r.effective;
   const research=`<details class="fold"><summary>运价传导、历史 GAP 与 20 组运价测算对照</summary><div id="research"></div></details>`;
   if(!e){
     summary('#forecast',r.cutoff+' · '+(r.reason||'有效运价样本不足')+'。','沿用基准模型的公告日与汇率检查。');
     $(root).innerHTML=note('当前无法测算。可展开查看已披露季度的历史传导。')+research;
     effectiveView();return;
   }
   const init=standard(e),p={...(assumptions.get(r.d)||init)},inputs=precision(r.inputs);
   const base={...earningsCase(r,inputs),spread:inputs.spread};
   const options=(k,label,labels)=>`<label>${label}<select name="${k}">${labels.map((s,i)=>`<option value="${i}" ${i===p[k]?'selected':''}>${s}</option>`).join('')}</select></label>`;
   const recent=eff.fuel.filter(x=>x.d<=r.cutoff).slice(-52).map((x,t)=>({...x,t}));
   summary('#forecast',`${r.d} 默认采用${spec(e.pick)}，燃油窗口滞后 4 周。截点 ${r.cutoff}。`,
   `此前有 ${e.prior} 期可比较全部 20 组运价测算。满 4 期后选历史外贸单箱收入平均绝对误差最低的组合，样本不足时优先沿用自然季环比回归。油耗 0.34、额外回收 50% 和滞后 4 周为情景假设。${textLink(eff.source,'新加坡 VLSFO')} 按周五归周，日价取算术平均，周均等权。`);
   $(root).innerHTML=`<div id="driverCharts" class="grid"></div>
     <div id="driverBridge" aria-live="polite"></div>
     <div class="note">运价成本模型沿用基准模型的默认货量、内贸、汇率及税费假设。两个模型的手动调整相互独立，历史回测仅用默认值。</div>
     <details class="fold"><summary>调整运价和成本假设</summary>
       <div id="eParams">${options('lag','CCFI 窗口',eff.lags.map((_,i)=>windowName(i)))}${options('method','收入模型',methods)}${options('fuel','燃油窗口',eff.lags.map((_,i)=>windowName(i)))}
       ${inputDefs.map(([k,l,min,max])=>`<label>${l}<input type="number" step="any" required name="${k}" min="${min}" max="${max}" value="${p[k]}" title="${min} 至 ${max}"></label>`).join('')}</div>
       <button class="more" id="resetE">恢复默认</button><div id="eWindow" class="fxbar"></div>
       <div class="driver" id="eResult"></div>
       <div class="note">上季单箱收入与 EBIT 差额扣除估计燃油成本后作为非油成本。系数只调整非油部分，租船增量另加。绕航只模拟额外耗油。<br>
       净油价影响 =（有效油价 + 手动调整 − 上季有效油价）× 油耗 ×（1 − 额外回收比例）。若预测运价已包含附加费，额外回收设为 0。新加坡价格与实际采购成本可能不同。全年沿用基准模型的外推方法。</div>
     </details>${research}`;
   const prices=changes.filter(x=>x.d<=report.end);
   const freight=line('#driverCharts','freightGrowth','CCFI 与外贸单箱收入环比','%',prices,[['ccfi','自然季 CCFI'],['foreign','外贸单箱收入',1]]);
   const oil=recent.length?line('#driverCharts','fuelPrice','新加坡 VLSFO · 近 52 周','美元/吨',recent,[['value','周均价',1]]):null;
   const controls=[...document.querySelectorAll('#eParams [name]')];
   function updateE(){
     const bad=controls.find(el=>!el.validity.valid);
     for(const c of controls){p[c.name]=Number(c.value);c.classList.toggle('changed',p[c.name]!==init[c.name])}
     const w=e.windows[p.lag],f=e.fuels[p.fuel],x=bad?null:scenario(r,p);
     const shock=x&&scenario(r,{...p,oil:p.oil+100});
     freight.note.innerHTML=`${r.d} 自然季 CCFI ${fmt(e.windows[0]?.value)} 点 · 滞后 2 周 ${fmt(e.windows[1]?.value)} 点<br>${spec(p.lag*4+p.method)} · 外贸单箱收入 ${fmt(x?.foreign)} 美元`;
     if(oil)oil.note.innerHTML=f?`${windowName(p.fuel)}有效油价 ${fmt(f.now.value)} 美元/吨 · 环比 ${delta(100*(f.now.value/f.prev.value-1))}<br>油价再涨 100 美元/吨，季度归母 ${signed(shock?shock.parent-x.parent:null)} 亿元`:'缺完整燃油窗口';
     $('#eWindow').innerHTML=(w?`CCFI ${fmt(w.value)} 点 · ${range(w)}`:'CCFI 窗口缺失')+'<br>'+(f?`上季油价 ${fmt(f.prev.value)} · ${range(f.prev)}　本季油价 ${fmt(f.now.value)} · ${range(f.now)}`:'缺完整燃油窗口')+
       (x?`<br>情景油价 ${fmt(x.price)} 美元/吨 · 单箱油价影响 ${signed(x.gross)} 美元 · 回收后 ${signed(x.net)} · 绕航 ${signed(x.sail)} · 非油调整 ${signed(x.extra+p.hire)}`:'');
     if(!x){
       $('#driverBridge').innerHTML=note(bad?bad.parentElement.textContent+' 请输入 '+bad.min+' 至 '+bad.max+' 的数值。':'请检查运价样本、燃油窗口、调整后油价及成本是否有效。');
       $('#eResult').replaceChildren();return;
     }
     assumptions.set(r.d,{...p});
     $('#driverBridge').innerHTML=stats([
       ['基准模型 · 季度归母',base.parent,'亿元','默认假设'],
       ['运价调整',signed(x.rateOnly.parent-base.parent),'亿元','外贸单箱收入 '+signed(x.foreign-base.foreign)+' 美元'],
       ['成本调整',signed(x.parent-x.rateOnly.parent),'亿元','单箱成本及其他损益 '+signed(x.spread-base.spread)+' 美元'],
       ['运价成本模型 · 季度归母',x.parent,'亿元','较基准 '+signed(x.parent-base.parent)+' 亿元']
     ]);

     const rows=[['外贸单箱收入','foreign'],['综合单箱收入','business'],['单箱成本及其他损益','spread'],['单箱 EBIT','unit'],['航运 EBIT · 亿美元','ebit'],['季度归母 · 亿元','parent'],['全年归母 · 亿元','annual']];


     $('#eResult').innerHTML=`<table><thead><tr><th>指标</th><th>基准模型</th><th>运价成本模型</th><th>变化</th></tr></thead><tbody>${rows.map(([name,k])=>`<tr><td>${name}</td><td>${fmt(base[k])}</td><td>${fmt(x[k])}</td><td>${signed(x[k]-base[k])}</td></tr>`).join('')}</tbody></table>
     <div class="note">单箱指标单位为美元/TEU，金额按表内标注币种展示。</div>`;
   }
   for(const c of controls)c.oninput=updateE;
   $('#resetE').onclick=()=>{for(const c of controls)c.value=init[c.name];updateE()};
   updateE();
   effectiveView();
 }
 let chosenLag=0;
 function effectiveView(){

   const folds=forecasts.filter(x=>x.d<=report.end&&x.effective?.realized!=null&&x.effective.predicted.every(Number.isFinite));
   const loss=i=>folds.length?avg(folds.map(x=>Math.abs(x.effective.realized-x.effective.predicted[i]))):null;
   const losses=Array.from({length:20},(_,i)=>loss(i));
   const best=losses.indexOf(Math.min(...losses));
   const intro=folds.length?`${folds.length} 期共同样本中，${spec(best)} 的外贸单箱收入误差最低，平均 ${fmt(losses[best])} 美元/TEU。`:'尚无覆盖全部窗口与算法的共同样本。';
   const methodNote='统计区间按周整体前移，停发不填。环比回归无截距，水平回归带截距，滚动 GAP 取前 4 个有效季度平均差，固定 GAP 为 200。两种 GAP 法假设每个指数点对应 1 美元/TEU，仅供检验。各季只用模拟截点前可得数据，至少 8 组环比。此处按已实现收入评价，与归母误差分开统计。';
   const pairs=changes.filter(x=>x.d<=report.end);
   function correlation(key,lag){
     const pts=pairs.flatMap((r,i)=>pairs[i-lag]?.t===r.t-lag?[[pairs[i-lag][key],r.foreign]]:[]);
     if(pts.length<3)return null;
     const mx=avg(pts.map(x=>x[0])),my=avg(pts.map(x=>x[1]));
     const xy=avg(pts.map(([x,y])=>(x-mx)*(y-my)));
     const scale=Math.sqrt(avg(pts.map(([x])=>(x-mx)**2))*avg(pts.map(([,y])=>(y-my)**2)));
     return scale?xy/scale:null;
   }
   $('#research').innerHTML=`${note(intro+' '+methodNote)}
    ${note('外贸单箱收入环比相关系数　CCFI 同期 '+fmt(correlation('ccfi',0))+'　CCFI 滞后一季 '+fmt(correlation('ccfi',1))+'　SCFI 同期 '+fmt(correlation('scfi',0)))}
    <article class="table" id="lagScores"></article>
    <div class="row toolbar"><h3>完整季度传导与 GAP</h3><div id="lagButtons" class="choices"></div></div><div id="lagDetails"></div>`;
   table($('#lagScores'),'单箱收入平均绝对误差 · 美元/TEU（越低越好）',['窗口',...methods],eff.lags.map((_,j)=>[windowName(j),...methods.map((_,k)=>{
     const i=j*4+k;return i===best?'<b class="eBest">'+fmt(losses[i])+'</b>':fmt(losses[i])
   })]));
   choices($('#lagButtons'),eff.lags.map((_,j)=>windowName(j)),chosenLag,j=>{
     chosenLag=j;
     const data=eff.history[j].filter(x=>x.d<=report.end);
     const moves=data.slice(1).flatMap((b,i)=>{
       const a=data[i];return b.t!==a.t+1?[]:[{...b,ccfi:100*(b.index/a.index-1),inc:100*(b.foreign/a.foreign-1)}]
     });
     reset('#lagDetails');
     if(!moves.length){$('#lagDetails').innerHTML=note('尚无连续可比窗口。');return}
     const group=up=>{
       const v=moves.filter(x=>up?x.ccfi>0:x.ccfi<0);
       return (up?'上涨':'下跌')+' '+v.length+' 季'+(v.length?' · 指数平均 '+delta(avg(v.map(x=>x.ccfi)))+'，外贸单箱平均 '+delta(avg(v.map(x=>x.inc))):'')
     };
     $('#lagDetails').innerHTML=note(group(true)+'　｜　'+group(false))+'<div class="grid" id="modelPlots"></div>'+fold('有效运价与单箱收入明细');
     plot('egap','有效 CCFI 与外贸单箱收入环比','%',moves,[['ccfi','指数'],['inc','收入',1]],windowName(j)+' · 两个季度均用同一窗口');
     plot('egap','历史 GAP 与固定假设','数值差',moves.map(x=>({...x,fixed:200})),[['gap','实际差额'],['fixed','固定',3]],'CCFI 点数减外贸单箱美元数，仅作数值对照');
     table($('#modelTable'),'季度明细',['季度','CCFI 点','外贸美元/TEU','GAP','指数环比','收入环比'],rev(moves).map(x=>[x.d,fmt(x.index),fmt(x.foreign),fmt(x.gap),delta(x.ccfi),delta(x.inc)]));
   });
 }
