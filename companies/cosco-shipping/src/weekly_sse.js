const {index:idx,routes:fl,meta}=__SSE_DATA__;
const $=s=>document.querySelector(s), last=a=>a.at(-1);
const fmt=(v,n=2)=>v==null?'—':v.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n});
const pct=v=>v==null?'—':(v>0?'+':'')+fmt(v)+'%';
const cls=v=>v>0?'up':v<0?'down':'';
const change=(a,b)=>a&&b!=null?100*(b/a-1):null;
const date=d=>Date.parse(d), day=86400000;
const current=last(idx), route=last(fl);
const routes=['eu','med','pw','usw','use'].map(k=>meta.find(m=>m.key===k));
const yearRows=a=>a.filter(r=>r.d.slice(0,4)===last(a).d.slice(0,4));
const values=(a,k)=>a.map(r=>r[k]).filter(v=>v!=null);
const annual=(a,k)=>change(yearRows(a)[0][k],last(a)[k]);
const weekly=(a,k)=>change(a.at(-2)?.[k],last(a)[k]);
const red='#ce354c',blue='#326bbb',amber='#c58419',teal='#106570';
function streak(a,k){
  const sign=Math.sign(weekly(a,k));
  if(!sign)return '';
  let n=0;
  for(let i=a.length-1;i>0&&Math.sign(change(a[i-1][k],a[i][k]))===sign;i--)n++;
  return n>1?'连'+(sign>0?'涨':'跌')+n+'期':'';
}
function overview(id,a,title,body){
  $(id+' time').innerHTML='数据截止 <b>'+last(a).d+'</b><br>上海航运交易所 · 每周五';
  $(id+' summary').innerHTML='<b>本期要点</b>'+title;
  $(id+' details p').innerHTML=body;
}
function card(label,v,unit,color,delta,sub,series,precision=2,extra=''){
  const a=series.slice(-52),min=Math.min(...a),max=Math.max(...a);
  const points=a.map((v,i)=>[2+i*116/(a.length-1),34-30*(v-min)/(max-min||1)].join(',')).join(' ');
  const spark=a.length>1?`<svg viewBox="0 0 120 38"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2"/></svg>`:'';
  return `<article><div class="label" style="--color:${color}">${label}</div><div class="value">${fmt(v,precision)}<small>${unit}</small></div>
    <div class="delta"><div><b class="${cls(delta)}">${delta==null?'周环比 —':'周环比 '+pct(delta)}</b><br><small>${sub}</small></div>${extra||spark}</div></article>`;
}
const peak=idx.reduce((a,b)=>b.scfi>a.scfi?b:a);
const ratioRange=values(yearRows(idx),'ratio');
const {scfi_wow:sw,ccfi_wow:cw}=current;
const high= Math.max(...values(yearRows(idx),'scfi'));
overview('#sseidx',idx,`SCFI ${pct(sw)} ${streak(idx,'scfi')}${current.scfi===high?'，处于年内最高点':''}，CCFI ${cw==null?'本期环比缺失':pct(cw)}${sw*cw<0?'，两项指数走势分化':''}`,
  `SCFI 年内最高 ${fmt(high)} 点，最低 ${fmt(Math.min(...values(yearRows(idx),'scfi')))} 点。年内变化以当年首期为基准。<br>
  指数比值按同日 SCFI ÷ CCFI 计算，不能直接换算成即期与长协的运价差。CCFI 从 2021 年起展示，缺失时保留空值。周环比使用源表数据。`);
$('#sseidx .cards').innerHTML=[['scfi',red],['ccfi',blue]].map(([k,c])=>card(k.toUpperCase()+' 综合指数',current[k],'点',c,current[k+'_wow'],'年内 '+pct(annual(idx,k)),values(idx,k))).join('')+
  card('SCFI / CCFI 指数比值',current.ratio,'',amber,weekly(idx,'ratio'),ratioRange.length?'年内 '+fmt(Math.min(...ratioRange))+' – '+fmt(Math.max(...ratioRange)):'年内 —',values(idx,'ratio'))+
  `<article><div class="label" style="--color:${teal}">SCFI 距样本峰值</div><div class="value">${pct(change(peak.scfi,current.scfi))}</div><div class="delta"><div>峰值 ${fmt(peak.scfi)} 点<br><small>${peak.d}</small></div><div class="meter"><div style="width:${100*current.scfi/peak.scfi}%"></div></div></div></article>`;
function ranked(base){
  return routes.map(m=>({...m,v:change(base?.[m.key],route[m.key])})).sort((a,b)=>(b.v??-Infinity)-(a.v??-Infinity));
}
const week=ranked(fl.at(-2)),year=ranked(yearRows(fl)[0]);
const leader=a=>a[0].v==null?'暂无数据':a[0].name+' '+pct(a[0].v);
const tally=a=>[a.filter(v=>v>0).length+' 涨',a.filter(v=>v<0).length+' 跌',a.filter(v=>v===0).length+' 平'].join(' / ');
overview('#sseroute',fl,`本周 ${tally(values(week,'v'))}，周度第一 ${leader(week)}，年内第一 ${leader(year)}`,
  `欧洲、地中海、波斯湾按 USD/TEU 报价，美西、美东按 USD/FEU 报价。跨组仅比较涨跌幅。<br>年内变化以 ${yearRows(fl)[0].d} 为基准，周环比与上一期比较。舱位供需紧张度依据官方周报定性整理，缺少官方数据时留空，不沿用上期分档。`);
$('#sseroute .cards').innerHTML=routes.map(({key:k,name,color,unit})=>card(name+'航线',route[k],unit,color,weekly(fl,k),'年内 '+pct(annual(fl,k)),values(fl,k),0)).join('');
function historyTable(a,group){
  const lines=group==='routes', cols=lines?routes:[{key:'scfi',name:'SCFI'},{key:'ccfi',name:'CCFI'}];
  const headings=cols.map(m=>lines?m.name+' · '+m.unit.slice(4):m.name+'</th><th>周环比').join('</th><th>');
  const rows=a.slice(-9).reverse().map((r,i)=>{
    const cells=cols.map(({key:k})=>{
      const v=lines?change(a[a.length-2-i]?.[k],r[k]):r[k+'_wow'];
      return `<td title="${streak(a.slice(0,a.length-i),k)}">${fmt(r[k],lines?0:2)}${lines?' ':'</td><td>'}<span class="${cls(v)}">${pct(v)}</span></td>`;
    }).join('');
    return `<tr><td>${r.d}</td>${cells}<td>${lines?r.util||'':fmt(r.ratio)}</td></tr>`;
  }).join('');
  return `<div class="head"><h3>最近 9 期${lines?'分航线运价':'综合指数'}</h3><small>${lines?'美元 / 箱 · 右侧百分比为周环比':'点'}</small></div>
  <table><thead><tr><th>日期</th><th>${headings}</th><th>${lines?'舱位供需紧张度（定性）':'指数比值'}</th></tr></thead><tbody>${rows}</tbody></table>`;
}
$('#history').innerHTML=historyTable(fl,'routes');
$('footer').textContent=`数据来源　上海航运交易所　·　综合指数 ${idx[0].d} 起共 ${idx.length} 期　·　分航线 ${fl[0].d} 起共 ${fl.length} 期　·　按实际发布日期绘制，节假日间隔可能超过一周。`;
function append(parent,html){
  const el=document.createElement('article');
  $(parent).append(el);
  el.innerHTML=html;
  return el;
}
const charts=[];
function chart(parent,title,unit,group,series){
  const el=append(parent,`<div class="head"><h3>${title}</h3><small>${unit}</small><button class="zoom" title="放大图表" aria-label="放大${title}">⛶</button></div>
   <div class="legend"></div><div class="plot"></div><div class="note"></div>`);
  const plot=el.querySelector('.plot'),legend=el.querySelector('.legend'),zoom=el.querySelector('.zoom');
  const c={el,plot,group,series,rows:[],note:el.querySelector('.note')};
  charts.push(c);
  bindLegend(c,legend,s=>s.name,'点击显示或隐藏');
  bindZoom(c,el,zoom);
  plot.onmousemove=e=>{
    if(!c.x)return;
    const px=e.clientX-plot.getBoundingClientRect().left;
    const row=c.rows.reduce((a,b)=>Math.abs(c.x(a)-px)<Math.abs(c.x(b)-px)?a:b);
    for(const target of charts)if(target.group===group&&(!dialog.open||target===c))hover(target,row);
  };
  return c;
}
function display(c,v){return c.bar?pct(v):fmt(v,c.group==='route'?0:2)}
function hover(c,r){
  c.plot.querySelectorAll('.tip,.cursor').forEach(el=>el.remove());
  if(!c.x)return;
  const px=c.x(r);
  const lines=c.series.filter(s=>!s.hidden).map(s=>s.name+'　'+display(c,r[s.key])).join('<br>');
  c.plot.insertAdjacentHTML('beforeend',`<div class="cursor" style="left:${px}px"></div><div class="tip">${r.d}<br>${lines}</div>`);
  const tip=c.plot.lastChild;
  tip.style.left=(px+tip.offsetWidth+12>c.plot.clientWidth?px-tip.offsetWidth-9:px+9)+'px';
}
function draw(c){
  const {plot,rows,bar,group}=c,series=c.series.filter(s=>!s.hidden);
  const vals=series.flatMap(s=>values(rows,s.key));
  const w=plot.clientWidth,h=plot.clientHeight,left=57,right=w-16,bottom=h-28;
  if(!vals.length){plot.textContent='所选区间暂无数据';c.x=null;return}
  const lo=Math.min(...vals),hi=Math.max(...vals);
  const pad=(hi-lo||Math.abs(hi)||1)*.09;
  const min=bar?Math.min(0,lo-pad):Math.max(0,lo-pad),max=bar?Math.max(0,hi+pad):hi+pad;
  const x=r=>left+(right-left)*(r.t-rows[0].t)/(last(rows).t-rows[0].t||1);
  const y=v=>bottom-(bottom-11)*(v-min)/(max-min);
  c.x=x;
  let svg=`<svg width="${w}" height="${h}" role="img" aria-label="${c.el.querySelector('h3').textContent}">`;
  function tick(v){
    const label=bar?fmt(v,1)+'%':fmt(v,hi<10?2:0);
    svg+=`<path d="M${left} ${y(v)}H${right}" stroke="${v===0?'#acbcca':'#e7edf2'}"/><text x="${left-9}" y="${y(v)+4}" text-anchor="end">${label}</text>`;
  }
  const step=(max-min)/4,base=10**Math.floor(Math.log10(step));
  const gap=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*base>=step*.85)*base;
  for(let i=Math.ceil(min/gap);i<=Math.floor(max/gap);i++)tick(i*gap);
  const count=Math.min(rows.length-1,Math.floor((right-left)/86));
  for(let i=0;i<=count;i++){
    const r=rows[Math.round(i*(rows.length-1)/(count||1))];
    const label=group==='season'?r.d:rows.length>60?r.d.slice(0,7):r.d.slice(5);
    svg+=`<text x="${x(r)}" y="${h-5}" text-anchor="${i===count?'end':i?'middle':'start'}">${label}</text>`;
  }
  for(const s of series){
    let path='',prev=false,end;
    for(const r of rows){
      const v=r[s.key];
      if(v==null){prev=false;continue}
      if(bar){
        const bw=(right-left)/rows.length*.68;
        svg+=`<rect x="${x(r)-bw/2}" y="${Math.min(y(0),y(v))}" width="${bw}" height="${Math.abs(y(0)-y(v))}" fill="${v>0?red:'#23966c'}"/>`;
      }else{
        path+=(prev?'L':'M')+x(r)+' '+y(v);
        prev=true;end=r;
      }
    }
    if(!end)continue;
    svg+=`<path d="${path}" stroke="${s.color}" stroke-width="${s.past?1.6:2.5}" fill="none" stroke-linejoin="round"/>`;
    if(group==='index'&&hi>lo){
      for(const v of [lo,hi]){
        const extreme=rows.find(r=>r[s.key]===v);
        if(extreme!==end)svg+=`<circle cx="${x(extreme)}" cy="${y(v)}" r="3.3" fill="white" stroke="${s.color}" stroke-width="2"/>`;
      }
    }
    if(!s.past)svg+=`<circle cx="${x(end)}" cy="${y(end[s.key])}" r="4.5" fill="${s.color}" stroke="white" stroke-width="1.6"/>`;
  }
  plot.innerHTML=svg+'</svg>';
}
const single=(key,name,color)=>chart('#indices',name,key==='ratio'?'':key==='scfi_wow'?'%':'点','index',[{key,name,color}]);
const sc=single('scfi','SCFI 综合指数',red),cc=single('ccfi','CCFI 综合指数',blue);
const bars=single('scfi_wow','SCFI 周环比',red),ratio=single('ratio','SCFI / CCFI 指数比值',amber);
bars.bar=true;
bars.el.querySelector('.legend').innerHTML=barLegend;
for(const r of [...idx,...fl])r.t=date(r.d);
function monthsBefore(d,n){
  const t=new Date(d);
  const target=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()-n,1));
  const end=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0));
  target.setUTCDate(Math.min(t.getUTCDate(),end.getUTCDate()));
  return +target;
}
selectBar($('#ranges'),['年内','近 1 年','近 3 年','全部'],1,i=>{
  const rows=i===0 ? yearRows(idx) : i===3 ? idx : idx.filter(r=>r.t>=monthsBefore(current.d,i===1?12:36));
  $('#interval').textContent=rows[0].d+' 至 '+current.d+'　·　悬停联动读数，双击放大';
  for(const c of [sc,cc,bars,ratio]){
    c.rows=rows;
    const k=c.series[0].key,a=values(rows,k);
    if(c!==bars){
      const name=c.series[0].name;
      const run=k==='ratio'?'':streak(rows,k);
      c.el.querySelector('.key').textContent=name+'　'+fmt(current[k])+(run?'　·　'+run:'');
    }
    c.note.textContent=!a.length?'':bars===c?`共 ${a.length} 期　${tally(a)}　·　最高 ${pct(Math.max(...a))}，最低 ${pct(Math.min(...a))}`:
      `有效 ${a.length} 期　·　区间低点 ${fmt(Math.min(...a))}　高点 ${fmt(Math.max(...a))}${c===ratio?'　·　仅反映指数相对变化':''}`;
    draw(c);
  }
});
const years=[...new Set(idx.map(r=>r.d.slice(0,4)))].slice(-6);
const seasonal=chart('#indices','SCFI 历年同期对比','点','season',years.map((key,i)=>({
  key,name:key,color:key===last(years)?red:['#9cacc0','#7497bf','#ae8b60','#907aac','#429e99'][i],past:key!==last(years)
})));
const weeks=Array.from({length:54},(_,i)=>({t:i,d:'第'+(i+1)+'周'}));
for(const r of idx){
  const year=r.d.slice(0,4),start=date(year+'-01-01');
  // 含元旦的一周记为第 1 周，周一换周。同一周按日期保留最后一期。
  const week=Math.floor(((r.t-start)/day+(new Date(start).getUTCDay()+6)%7)/7);
  if(weeks[week])weeks[week][year]=r.scfi;
}
seasonal.rows=Object.keys(last(weeks)).length>2?weeks:weeks.slice(0,53);
seasonal.note.textContent='元旦所在周为第 1 周，周一换周，同周取末期，缺报周留空。点击年份筛选。';
draw(seasonal);
append('#indices',historyTable(idx,'index'));
for(const unit of ['USD/TEU','USD/FEU']){
  const series=routes.filter(m=>m.unit===unit);
  const c=chart('#lines',unit==='USD/TEU'?'欧洲、地中海及波斯湾':'美西及美东',unit,'route',series);
  c.rows=fl;
  c.note.textContent=fl[0].d+' 至 '+route.d+'　·　点击图例筛选航线';
  draw(c);
}
const rank=append('#lines','<div class="head"><h3>航线涨跌幅排名</h3><div class="choices"></div></div><div class="list"></div><div class="note"></div>');
selectBar(rank.querySelector('.choices'),['周环比','近 1 月','年内'],0,i=>{
  const base=[fl.at(-2),fl.findLast(r=>r.t<=monthsBefore(route.d,1)),yearRows(fl)[0]][i];
  const a=ranked(base),v=values(a,'v'),lo=Math.min(0,...v),hi=Math.max(0,...v);
  const scale=100/(hi-lo||1);
  rank.querySelector('.list').innerHTML=a.map(({name,v})=>`<div class="rank"><b>${name}</b>
    <div class="track"><i class="${cls(v)}" style="left:${(Math.min(0,v)-lo)*scale}%;width:${Math.abs(v)*scale}%"></i></div><strong class="${cls(v)}">${pct(v)}</strong></div>`).join('');
  rank.querySelector('.note').textContent=base?'对比基准　'+base.d+'　·　按涨跌幅从高到低排列':'暂无可比基期';
});
const colors={'紧张':'#ce5867','平衡':'#4687af','宽松':'#46a88a','暂无数据':'#cdd8e1'};
const status=r=>Object.hasOwn(colors,r.util)?r.util:'暂无数据';
const band=fl.map(r=>`<i style="background:${r.util?colors[status(r)]:'transparent'}" title="${r.d}　${status(r)}"></i>`).join('');
const counts=Object.entries(colors).map(([k,color])=>`<div class="key" style="--color:${color}">${k}<strong>${fl.filter(r=>status(r)===k).length} <small>期</small></strong></div>`).join('');
append('#lines',`<div class="head"><h3>舱位供需紧张度（定性）</h3><small>${route.util?'本期 · '+status(route):''}</small></div><div class="band">${band}</div><div class="row note"><span>${fl[0].d}</span><span>${route.d}</span></div><div class="counts">${counts}</div><div class="note">每格代表一期，共 ${fl.length} 期。空白表示缺少官方数据。悬停查看日期和分档。</div>`);
window.addEventListener('resize',()=>charts.forEach(draw));
