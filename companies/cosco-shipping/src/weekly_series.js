const number=(v,n)=>v.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n});
const ms=d=>Date.parse(d);
function value(c,v){
  if(v==null)return '—';
  const decimals=c.unit==='%'||c.unit==='指数'?2:c.unit==='万TEU'?1:0;
  return (c.bar&&v>0?'+':'')+number(v,decimals)+(c.unit==='%'?'%':'');
}
function hover(c,d){
  const x=c.x(d),tip=document.createElement('div');
  tip.className='tip';
  tip.innerHTML='<b>'+d+'</b>'+c.series.filter(s=>!s.hidden).map(s=>
    '<div><span class="key" style="--color:'+s.color+'">'+s.name+'</span><b>'+value(c,s.points[d])+'</b></div>').join('');
  c.plot.insertAdjacentHTML('beforeend','<div class="cursor" style="left:'+x+'px"></div>');
  c.plot.append(tip);
  tip.style.left=(x+tip.offsetWidth+12>c.plot.clientWidth?x-tip.offsetWidth-9:x+9)+'px';
}
function draw(c){
  const {plot,bar,series,group}=c, dates=group.dates;
  const visible=series.filter(s=>!s.hidden);
  const vals=visible.flatMap(s=>dates.map(d=>s.points[d])).filter(Number.isFinite);
  const w=plot.clientWidth,h=plot.clientHeight,left=62,right=w-18,bottom=h-28;
  const start=ms(dates[0]),end=ms(dates.at(-1)),span=end-start;
  const bw=Math.min(24,(right-left)/dates.length*.65);
  const inset=bar?bw/2:0;
  const x=c.x=d=>span?left+inset+(ms(d)-start)/span*(right-left-2*inset):w/2;
  const caption=plot.parentElement.querySelector('.caption small');
  if(!vals.length){plot.textContent='所选区间暂无数据';caption.textContent='';return}
  const low=Math.min(...vals),high=Math.max(...vals);
  caption.textContent=bar
    ? `区间内 ${vals.filter(v=>v>0).length} 涨 / ${vals.filter(v=>v<0).length} 跌 / ${vals.filter(v=>v===0).length} 平　·　${value(c,low)} 至 ${value(c,high)}`
    : visible.length===1
      ? `有效 ${vals.length} 期　·　区间低点 ${value(c,low)}　高点 ${value(c,high)}`
      : c.caption;
  const pad=(high-low||Math.abs(high)*.05||1)*.09;
  const lo=bar?Math.min(0,low-pad):c.zero?0:Math.max(0,low-pad);
  const hi=bar?Math.max(0,high+pad):high+pad;
  const y=v=>bottom-(bottom-12)*(v-lo)/(hi-lo);
  const raw=(hi-lo)/5,base=10**Math.floor(Math.log10(raw));
  const gap=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*base>=raw)*base;
  const digits=Math.max(0,Math.min(5,Math.ceil(-Math.log10(gap))+(Number.isInteger(gap/base)?0:1)));
  let svg='<svg class="cv" width="'+w+'" height="'+h+'" role="img" aria-label="'+plot.getAttribute('aria-label')+'">';
  for(let i=Math.ceil(lo/gap);i<=Math.floor(hi/gap);i++){
    const v=i*gap;
    svg+=`<path d="M${left} ${y(v)}H${right}" stroke="${i?'#e6edf2':'#acbcca'}"/><text x="${left-9}" y="${y(v)+4}" text-anchor="end">${number(v,digits)}${c.unit==='%'?'%':''}</text>`;
  }
  // 快照间隔不一，按实际像素间距排除相邻刻度重叠。
  let previous=-Infinity;
  const spacing=Math.max(74,(right-left)/10);
  for(const d of dates){
    const last=d===dates.at(-1);
    if(!last&&(x(d)-previous<spacing||right-x(d)<spacing))continue;
    const label=span>365*86400000?d.slice(0,7):d.slice(5);
    svg+=`<text x="${x(d)}" y="${h-5}" text-anchor="${last?'end':'middle'}">${label}</text>`;
    previous=x(d);
  }
  for(const s of visible){
    let path='',point=null,connected=false;
    for(const [i,d] of dates.entries()){
      const v=s.points[d];
      if(v==null){connected=false;continue}
      if(bar){
        const top=Math.min(y(v),y(0));
        svg+=`<rect x="${x(d)-bw/2}" y="${top}" width="${bw}" height="${Math.abs(y(v)-y(0))}" fill="${v>=0?'#ce354c':'#23966c'}"/>`;
      }else{
        point=[x(d),y(v)];
        path+=(connected?'L':'M')+point.join(' ');
        if(!connected&&s.points[dates[i+1]]==null)svg+=`<circle cx="${x(d)}" cy="${y(v)}" r="3" fill="${s.color}"/>`;
        connected=true;
      }
    }
    if(!point)continue;
    svg+=`<path d="${path}" stroke="${s.color}" stroke-width="2.4" fill="none" stroke-linejoin="round"/><circle cx="${point[0]}" cy="${point[1]}" r="4.5" fill="${s.color}" stroke="white" stroke-width="1.6"/>`;
  }
  plot.innerHTML=svg+'</svg>';
}
function initChart(c,group){
  const {plot}=c;
  c.group=group;
  const card=plot.closest('.chart'),legend=card.querySelector('.legend'),zoom=card.querySelector('.zoom');
  c.caption=card.querySelector('.caption small').textContent;
  card.querySelector('.unit').textContent=c.unit;
  if(c.bar){
    legend.innerHTML=barLegend;
  }else{
    bindLegend(c,legend,s=>s.name+'  '+value(c,s.points[group.all.at(-1)]));
  }
  bindZoom(c,card,zoom,{restoreFocus:true});
  plot.onmousemove=e=>{
    const px=e.clientX-plot.getBoundingClientRect().left;
    const d=group.dates.reduce((a,b)=>Math.abs(c.x(a)-px)<Math.abs(c.x(b)-px)?a:b);
    clearTips();
    for(const target of dialog.open?[c]:group.charts)hover(target,d);
  };
  return c;
}
function initSection(section){
  const grid=section.querySelector('.chart-grid'),plots=[...grid.querySelectorAll('.plot')];
  const configs=plots.map(plot=>({...JSON.parse(plot.dataset.chart),plot}));
  const all=[...new Set(configs.flatMap(c=>c.series.flatMap(s=>
    Object.keys(s.points).filter(d=>s.points[d]!=null))))].sort();
  const group={all,dates:all};
  group.charts=configs.map(c=>initChart(c,group));
  const toolbar=document.createElement('div');
  toolbar.className='toolbar';
  toolbar.innerHTML='<h3>趋势对比</h3><small></small><div class="choices"></div>';
  grid.before(toolbar);
  const controls=toolbar.querySelector('.choices'),end=all.at(-1);
  const options=[['近 3 个月',3],['近半年',6],['年内',0],['全部',null]];
  selectBar(controls,options.map(([label])=>label),options.length-1,i=>{
    const months=options[i][1];
    clearTips();
    const date=new Date(end);
    const month=date.getUTCMonth()-months;
    const year=date.getUTCFullYear();
    const day=Math.min(date.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate());
    const start=months===null?0:months===0?Date.UTC(year,0,1):Date.UTC(year,month,day);
    group.dates=all.filter(d=>ms(d)>=start);
    toolbar.querySelector('small').textContent=group.dates[0]+' 至 '+end+' · '+group.dates.length+' 期　悬停联动读数，双击放大';
    group.charts.forEach(draw);
  });
  return group;
}
function rankRoutes(table){
  const header=table.rows[0].cells[3],btn=document.createElement('button');
  const rows=Array.from(table.rows).slice(table.closest('#wci')?2:1);
  const change=row=>Number(row.cells[3].dataset.change);
  const largest=Math.max(...rows.map(row=>Math.abs(change(row))))||1;
  for(const row of rows){
    row.cells[3].style.setProperty('--size',Math.abs(change(row))/largest*80+'%');
  }
  let mode=0;
  header.replaceChildren(btn);
  function update(){
    const sorted=rows.slice();
    if(mode)sorted.sort((a,b)=>{
      if(!a.cells[3].dataset.change)return 1;
      if(!b.cells[3].dataset.change)return -1;
      return (mode===1?-1:1)*(change(a)-change(b));
    });
    table.tBodies[0].append(...sorted);
    table.classList.toggle('sorted',mode!==0);
    header.setAttribute('aria-sort',['none','descending','ascending'][mode]);
    btn.title=['按涨幅降序','按涨幅升序','恢复原顺序'][mode];
    btn.textContent='周环比 '+['↕','↓','↑'][mode];
  }
  btn.onclick=()=>{mode=(mode+1)%3;update()};
  update();
}
document.querySelectorAll('.routes').forEach(rankRoutes);
const groups=sections.map(initSection);
window.addEventListener('resize',()=>{clearTips();groups.forEach(g=>g.charts.forEach(draw))});
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
