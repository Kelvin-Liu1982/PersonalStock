const tabs=[...document.querySelectorAll('#tabs button')];
function mark(){
  const nav=document.querySelector('.study.on .subnav');
  const links=[...nav.children];
  const threshold=nav.closest("#p06")?105:90;
  const active=links.filter(a=>document.querySelector(a.hash).getBoundingClientRect().top<=threshold).pop() || links[0];
  const current=scrollY+innerHeight>=document.documentElement.scrollHeight-2?links.at(-1):active;
  links.forEach(a=>a.classList.toggle('active',a===current));
  if(current.offsetLeft<nav.scrollLeft || current.offsetLeft+current.offsetWidth>nav.scrollLeft+nav.clientWidth)
    nav.scrollLeft=current.offsetLeft-10;
}
function route(){
  const match=location.hash.match(/^#(?:p?0|s)([0-7])/);
  const n=match?Number(match[1]):0;
  tabs.forEach((b,i)=>{
    b.classList.toggle('on',n===i);
    b.setAttribute('aria-pressed',n===i);
    document.getElementById('p0'+i).classList.toggle('on',i===n);
  });
  document.title='中国煤炭行业投资研究终端 · '+tabs[n].textContent;
  const el=document.getElementById(location.hash.slice(1));
  if(el && location.hash==='#updates'){el.open=true;el.scrollIntoView();}
  else if(el && location.hash.startsWith('#s'))el.scrollIntoView();
  else window.scrollTo(0,0);
  const matrix=document.querySelector('.matrix');
  if(!n && !matrix.dataset.ready){
    matrix.scrollLeft=matrix.scrollWidth;
    matrix.dataset.ready='1';
  }
  mark();
}
tabs.forEach((b,i)=>b.onclick=()=>{if(location.hash==='#0'+i)route();else location.hash='0'+i});
window.addEventListener('hashchange',route);
window.addEventListener('scroll',mark,{passive:true});
window.addEventListener('load',route);
route();

function mount(canvas){
  const cfg=JSON.parse(canvas.dataset.chart);
  const coords=cfg.lines.flatMap(l=>l.points);
  const dates=[...new Set(coords.map(p=>p[0]))].sort((a,b)=>a-b);
  const labels=new Map(coords.map(([d,l])=>[d,l]));
  const vals=coords.map(p=>p[2]);
  const lo=Math.floor(Math.min(...vals)/cfg.step)*cfg.step;
  const hi=Math.max(lo+cfg.step,Math.ceil(Math.max(...vals)/cfg.step)*cfg.step);
  const ctx=canvas.getContext('2d'), tip=canvas.nextElementSibling;
  let focus=-1,xx;
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight,scale=devicePixelRatio||1;
    if(!w)return;
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    ctx.scale(scale,scale);
    const left=52,right=w-25,bottom=h-30;
    xx=d=>left+(d-dates[0])/(dates.at(-1)-dates[0]||1)*(right-left);
    const yy=v=>bottom-(v-lo)/(hi-lo)*(bottom-25);
    const text=(str,x,y,align='center',col='#526b7c',bold=false)=>{
      ctx.fillStyle=col;ctx.textAlign=align;ctx.font=(bold?'600 ':'')+'12px system-ui';ctx.fillText(str,x,y);
    };
    const line=(a,b,x,y,color,width=1)=>{
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(x,y);ctx.stroke();
    };
    const format=v=>Number(v.toFixed(3)).toLocaleString('en-US');
    for(let v=lo;v<=hi+1e-7;v+=cfg.step){
      line(left,yy(v),right,yy(v),Math.abs(v)<1e-7?'#92a5b0':'#e1e9ed');
      text(format(v),left-9,yy(v)+4,'right');
    }
    let prev=-100;
    dates.forEach((d,i)=>{
      const x=xx(d),l=labels.get(d),gap=l.length>3?48:32;
      if(i===dates.length-1 || x-prev>=gap && right-x>=gap){
        text(l,x,h-7);prev=x;
      }
    });
    if(focus>=0)line(xx(dates[focus]),17,xx(dates[focus]),bottom,'#94aebb');
    const taken=[];
    cfg.lines.forEach(({points,color,title})=>{
      ctx.setLineDash(title.endsWith('情景')?[5,4]:[]);
      points.forEach(([d,l,v],i)=>{
        const p=points[i-1];
        if(p && (!cfg.gap||d-p[0]<=cfg.gap))line(xx(p[0]),yy(p[2]),xx(d),yy(v),color,2.4);
      });
      ctx.setLineDash([]);
      points.forEach(([d,l,v],i)=>{
        const x=xx(d),y=yy(v);
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,dates[focus]===d?5:3.6,0,Math.PI*2);ctx.fill();
        if(!cfg.all && i && i!==points.length-1)return;
        const label=format(v)+cfg.unit;
        const tx=Math.max(left+12,Math.min(x,w-24));
        const ty=title.startsWith('中石化')?y+21:y-11;
        if(taken.some(([a,b])=>Math.abs(tx-a)<46&&Math.abs(ty-b)<17))return;
        taken.push([tx,ty]);text(label,tx,ty,'center',color,true);
      });
    });
    tip.hidden=focus<0;
    if(focus>=0){
      const d=dates[focus];
      tip.textContent=[labels.get(d),...cfg.lines.flatMap(l=>l.points.filter(p=>p[0]===d).map(p=>l.title+' '+format(p[2])+cfg.unit))].join(' · ');
      tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,xx(d)-tip.offsetWidth/2))+'px';
    }
  }
  function select(e){
    const x=e.clientX-canvas.getBoundingClientRect().left;
    focus=dates.reduce((best,d,i)=>Math.abs(xx(d)-x)<Math.abs(xx(dates[best])-x)?i:best,0);
    draw();
  }
  canvas.onpointermove=canvas.onpointerdown=select;
  canvas.onblur=canvas.onpointerleave=()=>{focus=-1;draw()};
  canvas.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Escape'].includes(e.key))return;
    e.preventDefault();
    focus=e.key==='Escape'?-1:Math.min(dates.length-1,Math.max(0,focus+(e.key==='ArrowRight'?1:-1)));draw();
  };
  new ResizeObserver(draw).observe(canvas);
}
document.querySelectorAll('canvas').forEach(mount);
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('[data-filter]').forEach(a=>a.setAttribute('aria-pressed',a===b));
  document.querySelectorAll('.matrix tbody tr').forEach(row=>row.hidden=b.dataset.filter!=='全部'&&row.dataset.kind!==b.dataset.filter);
});

const period=document.getElementById('period');
function showPeriods(){
  document.querySelectorAll('.ledger').forEach(card=>{
    const month=period.value==='latest'?card.dataset.latest:period.value;
    card.querySelectorAll('[data-period]').forEach(view=>view.hidden=view.dataset.period!==month);
    card.querySelectorAll('[data-month]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.month===month));
  });
}
period.onchange=showPeriods;
document.querySelectorAll('.balancebars button').forEach(btn=>btn.onclick=()=>{
  period.value=btn.dataset.month;
  showPeriods();
});
showPeriods();
const demandPeriod=document.getElementById('demand-period');
function showDemand(){
  document.querySelectorAll('[data-demand]').forEach(el=>el.hidden=el.dataset.demand!==demandPeriod.value);
}
demandPeriod.onchange=showDemand;
showDemand();

document.querySelectorAll('[data-stock]').forEach(button=>button.onclick=()=>{
  document.querySelectorAll('[data-stock]').forEach(b=>b.setAttribute('aria-pressed',b===button));
  document.querySelectorAll('[data-stock-view]').forEach(view=>view.hidden=view.dataset.stockView!==button.dataset.stock);
});
const landed=document.getElementById('landed');
function updateLanded(){
  const fields=landed.elements;
  const term=fields.term.value;
  fields.sea.disabled=term!=='FOB';
  fields.insurance.disabled=term==='CIF';
  document.getElementById('term-note').textContent={
    FOB:'FOB 未含海运及保险，需分别补齐。',
    CFR:'CFR 已含海运，仅补保险。',
    CIF:'CIF 已含海运与保险，两项均不重复计费。'
  }[term];
  const amount=name=>fields[name].disabled?0:fields[name].valueAsNumber;
  const cost=(amount('quote')+amount('sea')+amount('insurance'))*amount('fx')
              +amount('tax')+amount('handling')+amount('inland');
  const valid=landed.checkValidity()&&amount('fx')>0&&amount('quote')>0&&Number.isFinite(cost);
  landed.querySelector('output').value=valid?cost.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})+' 元/吨':'待补';
}
landed.oninput=updateLanded;
landed.onreset=()=>queueMicrotask(updateLanded);
landed.onsubmit=e=>e.preventDefault();
updateLanded();

document.querySelectorAll('[data-report]').forEach(button=>button.onclick=()=>{
  document.querySelectorAll('[data-report]').forEach(b=>b.setAttribute('aria-pressed',b===button));
  document.querySelectorAll('[data-statement]').forEach(panel=>panel.hidden=panel.dataset.statement!==button.dataset.report);
});

function selectPeers(group){
  const section=[...document.querySelectorAll('#p06>.topic')].filter(s=>s.getBoundingClientRect().top<=105).pop();
  const top=section?.getBoundingClientRect().top;
  document.querySelectorAll('[data-peer]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.peer===group));
  document.querySelectorAll('#p06 [data-group]').forEach(panel=>panel.hidden=panel.dataset.group!==group);
  if(section&&top<0)window.scrollBy(0,section.getBoundingClientRect().top-top);
  mark();
}
document.querySelectorAll('[data-peer]').forEach(b=>b.onclick=()=>selectPeers(b.dataset.peer));
document.querySelectorAll('[data-peer-target]').forEach(b=>b.onclick=()=>selectPeers(b.dataset.peerTarget));

function stressPeers(form){
  function read(box,key){
    const el=box.querySelector('[name="'+key+'"]');
    return el.validity.valid?el.valueAsNumber:NaN;
  }
  const shock=read(form,'shock'),loss=read(form,'loss')/100,cost=read(form,'cost');
  const fmt=(x,u='')=>Number.isFinite(x)?x.toFixed(2)+u:'待补';
  for(const box of form.querySelectorAll('.peerCase')){
    const n=key=>read(box,key);
    const pass=shock===0?0:shock*n('pass')/100;
    const delta=(loss===1?0:(1-loss)*(pass-cost))-(loss===0?0:loss*n('margin'));
    const fx=box.querySelector('[name="fx"]')?n('fx'):1;
    const pre=delta===0||n('vol')===0?0:fx>0?delta*n('vol')*fx/10000:NaN;
    const net=pre===0?0:pre*(1-n('tax')/100);
    const profit=net===0?0:net*n('parent')/100;
    const cash=net===0?0:net*n('convert')/100;
    const annual=n('annual'),market=n('market');
    const pe=annual>0&&market>0?market/annual:NaN;
    const outputs=[['结算变化（元/吨）',fmt(pass)],['半年归母变化',fmt(profit)],['情景半年归母',fmt(+box.dataset.profit+profit)],['现金结余变化',fmt(cash)],['情景半年结余',fmt(+box.dataset.cash+cash)],['全年情景 PE',fmt(pe,'×')],['情景股息率',fmt(n('payout')/pe,'%')]];
    box.querySelector('output').innerHTML=outputs.map(([k,v])=>'<span>'+k+'<b>'+v+'</b></span>').join('');
  }
}
document.querySelectorAll('.peerSim').forEach(f=>{
  f.oninput=()=>stressPeers(f);
  f.onsubmit=e=>e.preventDefault();
  const label=f.querySelector('.demoLabel');
  f.onreset=()=>{ label.hidden=true; setTimeout(()=>stressPeers(f),0); };
  f.querySelectorAll('[data-demo]').forEach(button=>button.onclick=()=>{
    f.elements.shock.value=button.dataset.demo;
    f.elements.loss.value=f.elements.cost.value=0;
    for(const [key,val] of Object.entries({vol:100,pass:100,tax:25,parent:80,convert:90,fx:1.1})){
      f.querySelectorAll('[name="'+key+'"]').forEach(input=>input.value=val);
    }
    label.hidden=false;
    stressPeers(f);
  });
  stressPeers(f);
});

const yearButtons=document.querySelectorAll('#s08 [data-year]');
const yearPanels=document.querySelectorAll('#s08 [data-annual]');
yearButtons.forEach(button=>button.addEventListener('click',()=>{
  const year=button.dataset.year;
  yearButtons.forEach(item=>item.setAttribute('aria-pressed',String(item.dataset.year===year)));
  yearPanels.forEach(panel=>panel.hidden=panel.dataset.annual!==year);
}));
