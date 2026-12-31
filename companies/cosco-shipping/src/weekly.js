const dialog=document.querySelector('dialog');
const sections=[...document.querySelectorAll('main section')];
const nav=[...document.querySelectorAll('nav a[href^="#"]')];
function highlight(){
  const i=sections.findLastIndex(s=>s.getBoundingClientRect().top<=90);
  nav.forEach((a,j)=>a.classList.toggle('active',j===Math.max(i,0)));
}
function clearTips(){
  document.querySelectorAll('.tip,.cursor').forEach(el=>el.remove());
}
window.addEventListener('scroll',highlight,{passive:true});

// 时间范围和排名控件共用单选状态，具体统计由各周报回调。
function selectBar(el,options,initial,callback){
  options.forEach((label,i)=>{
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=()=>{
      for(const other of el.children){
        other.classList.toggle('on',other===button);
        other.setAttribute('aria-pressed',String(other===button));
      }
      callback(i);
    };
    el.append(button);
  });
  el.children[initial].click();
}

const barLegend='<span class="key" style="--color:#ce354c">上涨</span><span class="key" style="--color:#23966c">下跌</span>';

function bindLegend(c,legend,label,hint=""){
  for(const s of c.series){
    const key=document.createElement('button');
    key.className='key';
    key.style.setProperty('--color',s.color);
    key.textContent=label(s);
    key.disabled=c.series.length===1;
    key.setAttribute('aria-pressed','true');
    if(!key.disabled && hint)key.title=hint;
    key.onclick=()=>{
      if(!s.hidden && c.series.every(item=>item===s||item.hidden))return;
      s.hidden=!s.hidden;
      key.setAttribute('aria-pressed',String(!s.hidden));
      draw(c);
    };
    legend.append(key);
  }
}

// 移动原图卡，关闭时放回原处，保留已选区间和图例。
function bindZoom(c,card,zoom,{restoreFocus=false}={}){
  const {plot}=c;
  plot.onmouseleave=clearTips;
  const anchor=document.createComment(plot.id);
  zoom.onclick=plot.ondblclick=()=>{
    if(dialog.open){dialog.close();return}
    clearTips();
    const label=zoom.getAttribute('aria-label');
    card.replaceWith(anchor);
    dialog.append(card);
    zoom.textContent='×';
    zoom.title='关闭';
    zoom.setAttribute('aria-label','关闭');
    dialog.onclose=()=>{
      clearTips();
      anchor.replaceWith(card);
      zoom.textContent='⛶';
      zoom.title='放大图表';
      zoom.setAttribute('aria-label',label);
      draw(c);
      if(restoreFocus)zoom.focus({preventScroll:true});
    };
    dialog.showModal();
    draw(c);
  };
}
