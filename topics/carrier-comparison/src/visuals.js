// 只用各模块已选输入。所有金额单位为人民币亿元，百分数取 0–100。
const carrierVisuals=(()=>{
 const name=i=>['移动','电信','联通'][i];
 function exposure(prior,now,revPrior,revNow){
   return {rev:ratio(revNow-revPrior,revPrior),ar:ratio(now-prior,prior),gap:now-prior*revNow/revPrior,share:ratio(now,revNow)};
 }
 function aligned(parent,label,pos,cls){
   const t=add(parent,el('span',label,cls),{left:'clamp(46px,'+percent(pos)+',calc(100% - 46px))'});
   return t;
 }
 const tag=(t,content,cls)=>el(t,content,cls);
 const block=cls=>tag('div',null,cls);
 function add(parent,child,style={}){
   Object.assign(child.style,style);
   parent.append(child);
   return child;
 }
 const percent=n=>n+'%';
 const company=i=>tag('b',name(i),'cvName cv'+i);
 function panel(title,legend){
   const root=block('cv');
   const heading=add(root,block('cvHeading'));
   heading.append(el('h3',title),el('small',legend));
   return root;
 }
 function mount(id,plot){
   const cards=$('#'+id);
   const old=cards.parentElement.querySelector('.cv');
   if(old)old.replaceWith(plot);else cards.before(plot);
 }
 function note(plot,text){plot.append(el('p',text,'cvNote'))}
 function range(rail,a,b,cls){
   return add(rail,el('i',null,cls),{left:percent(Math.min(a,b)),width:percent(Math.abs(a-b))});
 }
 function mark(rail,pos,cls,title){
   const dot=add(rail,el('i',null,cls),{left:percent(pos)});
   dot.title=title;return dot;
 }
 function overview(data,target){
   const root=panel('回报与现金保障','右上绿色区域同时达到目标年化和 1 倍现金覆盖');
   const grid=add(root,block('cvMapGrid')),area=add(grid,block('cvMap'));
   const list=add(grid,block('cvList'));
   const xs=data.map(d=>d.live.cover),ys=data.map(d=>d.v.irr);
   const ymin=Math.min(0,...ys),ymax=Math.max(target,...ys,1);
   const pad=(ymax-ymin)*.16;
   const xmin=Math.min(0,...xs.map(n=>n*1.2));
   const x=v=>(v-xmin)/(Math.max(2.5,...xs.map(n=>n*1.2))-xmin)*100;
   const y=v=>100*(ymax+pad-v)/(ymax-ymin+2*pad);
   add(area,block('cvPass'),{left:percent(x(1)),height:percent(y(target))});
   add(area,el('span','目标 '+pct(target),'cvGoal'),{top:percent(y(target))});
   add(area,el('span','1 倍','cvOne'),{left:percent(x(1))});
   add(area,el('small','年化回报 ↑','cvY'));
   add(area,el('small','近一年现金覆盖 →','cvX'));
   if(Math.abs(y(0)-y(target))>10)add(area,el('span','0%','cvZero'),{top:percent(y(0))});
   data.forEach((d,i)=>{
     const pos=x(xs[i]),top=y(ys[i]);
     const marker=add(area,el('span',name(i),'cvPoint cv'+i),{left:percent(pos),top:percent(top)});
     const row=add(list,el('a',null,'cvMapRow cv'+i));
     row.href=ys[i]<target?'#valuation':xs[i]<1?'#cashflow':'#model';
     row.append(company(i),el('strong',pct(ys[i])+'  ·  '+money(xs[i])+' 倍'));
     const delta=ys[i]-target;
     row.append(el('small',(delta>=0?'超过目标 ':'距目标还差 ')+money(Math.abs(delta))+' 个百分点，'+(xs[i]>=1?'现金覆盖基准股息':'现金未覆盖基准股息')+' ↘'));
     marker.title=row.textContent;
   });
   const both=data.filter((d,i)=>xs[i]>=1&&d.v.limit>=d.v.price).map(d=>d.v.h.name);
   note(root,(both.length?both.join('、')+'同时达标。':'目前没有公司同时达标。')+'现金覆盖按截至 '+data[0].live.cash+' 的近一年扣租赁后自由现金流除以 '+data[0].live.div+' 股息。初始股价取 2026-12-28 收盘价。');
   return root;
 }
 function valuation(data,period,label,target){
   const root=panel('不同情景下，年化回报能否过线？','虚线为目标年化 · 实心点为所选情景 · 单位 %');
   const all=data.map(d=>returnCases.map((_,s)=>d.v.calc(s,period).irr));
   const low=Math.min(0,...all.flat()),high=Math.max(1,target,...all.flat());
   const scale=v=>4+92*(v-low)/(high-low);
   const spaced=all.every(a=>a.slice(1).every((v,i)=>scale(v)-scale(a[i])>14));
   const axis=add(root,block('cvScRow cvAxis'));
   axis.append(el('b','公司'),el('span','悲观 · 中性 · 乐观'),el('span','距目标'));
   data.forEach((d,i)=>{
     const row=add(root,block('cvScRow cv'+i)),values=all[i];
     row.append(company(i));
     const track=add(row,block('cvTrack'));
     range(track,scale(values[0]),scale(values[2]),'cvInterval');
     mark(track,scale(target),'cvTarget','目标 '+pct(target));
     values.forEach((v,s)=>{
       const selected=label===returnCases[s][0];
       const dot=mark(track,scale(v),'cvScenario'+(selected?' chosen':''),returnCases[s][0]+' '+pct(v));
       dot.style.zIndex=selected?3:2;
     });
     const labels=add(track,block('cvTicks'+(spaced?' cvAligned':'')));
     values.forEach((v,s)=>aligned(labels,returnCases[s][0]+' '+pct(v),scale(v),label===returnCases[s][0]?'chosen':''));
     const delta=d.v.irr-target;
     row.append(el('strong',signed(delta)+' 个百分点',delta<0?'cvLoss':'cvGain'));
   });
   const reaches=all.map(r=>r.findIndex(v=>v>=target));
   const required=reaches.every(s=>s===reaches[0])?
     ({0:'三家在悲观情景下也达标',1:'三家至少需要中性情景',2:'三家都只有乐观情景能达标'})[reaches[0]] ?? '三家即使在乐观情景下也未达标':
     reaches.map((s,i)=>name(i)+(s<0?'乐观仍不足':'至少需要'+returnCases[s][0]+'情景')).join('，');
   note(root,required+'。三点为情景测算，不代表发生概率。');
   mount('vCards',root);
 }
 function dividends(data,live=false){
   const root=panel('每计划派 100 元，现金与利润各能支持多少？','虚线为目标 100 元 · 两项中较低者决定分红空间');
   const vals=data.map(d=>[ratio(d.net,d.goal),ratio(d.atRate,d.goal)]);
   const lo=Math.min(0,...vals.flat()),hi=Math.max(110,...vals.flat());
   const x=v=>(v-lo)/(hi-lo)*100;
   const grid=add(root,block('cvGrid'));
   vals.forEach((pair,i)=>{
     const col=add(grid,block('cvBullet cv'+i));
     const min=Math.min(...pair),key=pair[0]<pair[1]?'现金':'利润';
     col.append(company(i),el('b',min>=100?'均已覆盖':key+'缺口 '+money(100-min)+' 元',min>=100?'cvGain':'cvLoss'));
     pair.forEach((v,j)=>{
       const row=add(col,block('cvPay'));
       row.append(el('span',j?'利润':'现金'));
       const rail=add(row,block('cvTrack'));
       range(rail,x(0),x(v),'cvFill'+(v<0?' down':''));
       if(v<100)range(rail,x(Math.max(0,v)),x(100),'cvHatch');
       mark(rail,x(100),'cvTarget','100 元');
       row.append(el('b',money(v)));
     });
   });
   note(root,live?'现金取近一年扣租赁后自由现金流，利润取近一年报表归属利润乘基准派息率。斜线表示低于年度股息的部分。':'现金按扣租赁后自由现金流计算，利润按预计归属利润乘上年派息率计算。斜线标出未覆盖部分。现金充足但利润不足时，维持目标需要增利或提高派息率。');
   mount(live?'liveDividend':'verdict',root);
 }
 function bridge(a,b){
   const parts=[b.ocf-a.ocf,a.paid-b.paid,a.lease-b.lease];
   const walk=[a.net];
   for(const v of parts)walk.push(walk.at(-1)+v);
   return {walk,parts};
 }
 function cash(data){
   const root=panel('自由现金流的变化来自哪里？','扣租赁后 · 亿元 · 绿色增加现金，橙色减少现金');
   const grid=add(root,block('cvGrid'));
   data.forEach((d,i)=>{
     const col=add(grid,block('cvFall cv'+i));
     const {walk,parts}=bridge(d.before,d.now);
     const min=Math.min(0,...walk),max=Math.max(0,...walk);
     const y=v=>24+111*(max-v)/(max-min||1);
     col.append(company(i),el('b','同比 '+signed(d.now.net-d.before.net)+' 亿'));
     const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
     svg.setAttribute('viewBox','0 0 350 176');svg.setAttribute('role','img');
     svg.setAttribute('aria-label',name(i)+'扣租赁后现金流变化');
     const shape=(t,attrs,content)=>{
       const n=document.createElementNS(svg.namespaceURI,t);
       for(const k in attrs)n.setAttribute(k,attrs[k]);
       if(content!=null)n.textContent=content;
       svg.append(n);
     };
     shape('line',{x1:0,x2:350,y1:y(0),y2:y(0),stroke:'#adbdc6'});
     [walk[0],...parts,walk[3]].forEach((v,j)=>{
       const edge=j===0||j===4;
       const a=edge?0:walk[j-1],b=edge?v:walk[j];
       const x=35+j*70;
       const top=Math.min(y(a),y(b)),bottom=Math.max(y(a),y(b));
       if(j<4)shape('line',{x1:x+19,x2:x+51,y1:y(b),y2:y(b),stroke:'#718598','stroke-dasharray':'3 2'});
       shape('rect',{x:x-19,y:top,width:38,height:Math.max(.7,bottom-top),rx:2,fill:edge?'var(--operator)':v<0?'#b95226':'#148071',opacity:j===0?.58:1});
       shape('text',{x,y:edge&&v<0?bottom+15:top-7,fill:edge?'var(--operator)':v<0?'#a44019':'#107266','font-weight':600},edge?money(v):signed(v));
       shape('text',{x,y:170,fill:'#41596c'},['去年同期','经营','购建','租赁','本期'][j]);
     });
     col.append(svg);
     const j=parts.map(Math.abs).indexOf(Math.max(...parts.map(Math.abs)));
     col.append(el('small','影响最大的是'+['经营现金流','购建付款','租赁付款'][j]+'，贡献 '+signed(parts[j])+' 亿元。'));
   });
   note(root,'购建和租赁少付款会增加现金。三图纵轴独立，跨公司请比较标注金额。');
   mount('cashCards',root);
 }
 function quality(data){
   const root=panel('每 100 元报表利润，调整后还能留下多少？','深色为股息占用 · 浅色为派息后余量 · 斜线为调整减少的利润');
   const vals=data.map(d=>[ratio(d.q.profit,d.q.reported),ratio(d.div25,d.q.reported)]);
   const max=Math.max(100,...vals.flat()),x=v=>v/max*100;
   vals.forEach(([adjusted,div],i)=>{
     const row=add(root,block('cvReserve cv'+i));
     row.append(company(i));
     const rail=add(row,block('cvTrack'));
     range(rail,0,x(Math.min(adjusted,div)),'cvFill');
     if(adjusted<100)range(rail,x(adjusted),x(100),'cvHatch');
     if(adjusted>div)range(rail,x(div),x(adjusted),'cvFree');
     else range(rail,x(adjusted),x(div),'cvDeficit');
     mark(rail,x(div),'cvTarget','股息 '+money(div)+' 元');
     const labels=add(rail,block('cvTicks'));
     labels.append(el('span','股息 '+money(div)),el('span','调整后 '+money(adjusted)));
     row.append(el('strong',(adjusted>=div?'余 ':'缺 ')+money(Math.abs(adjusted-div))+' 元',adjusted>=div?'cvGain':'cvLoss'));
   });
   note(root,'虚线为维持 2025 年股息的门槛。若调整后利润低于股息，红色表示缺口。这里衡量盈利缓冲，历史现金流不受会计调整影响。');
   mount('qualityCards',root);
 }
 function credit(data,i){
   const root=panel('应收增长有多少超出收入变化？','空心点为收入同比 · 实心点为应收净额同比 · 同一刻度');
   const values=data.map(d=>{
     const [a,b]=earningsHK[d.ticker];
     const revenue=i?d.c.records['2026H1'].metrics.revenue:{now:b.sales,prior:a.sales};
     const prior=d.ar.net[i]/100,now=d.ar.net[i+2]/100;
     return exposure(prior,now,revenue.prior,revenue.now);
   });
   const rates=values.flatMap(v=>[v.rev,v.ar]);
   const lo=Math.min(0,...rates),hi=Math.max(0,...rates);
   const x=v=>3+94*(v-lo)/(hi-lo||1);
   values.forEach(({rev,ar,gap},j)=>{
     const row=add(root,block('cvCredit cv'+j));row.append(company(j));
     const rail=add(row,block('cvTrack'));
     range(rail,x(rev),x(ar),'cvInterval');
     mark(rail,x(0),'cvTarget','同比持平');
     mark(rail,x(rev),'cvScenario','收入同比 '+pct(rev));
     mark(rail,x(ar),'cvScenario chosen','应收同比 '+pct(ar));
     const tick=add(rail,block('cvTicks cvAligned'));
     aligned(tick,'收入 '+pct(rev),x(rev));
     aligned(tick,'应收 '+pct(ar),x(ar));
     const result=add(row,block('cvExtra'));
     result.append(el('strong',(gap>=0?'多占用 ':'少占用 ')+money(Math.abs(gap))+' 亿',gap>0?'cvLoss':'cvGain'),el('small','增速差 '+signed(ar-rev)+' 个百分点'));
   });
   const maxIndex=f=>values.map(f).indexOf(Math.max(...values.map(f)));
   const speed=maxIndex(v=>v.ar-v.rev);
   note(root,name(speed)+'的增速差最大。额外占用以去年同期应收占收入比例为基准，不能直接视为坏账。');
   mount('creditCards',root);
 }
 return {overview,valuation,dividends,bridge,cash,quality,credit,exposure};
})();
