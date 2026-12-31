// 保留旧章节锚点，展开对应的分析明细。
(() => {
  const nav = document.querySelector('.jumpRow');
  const links = Array.from(nav.querySelectorAll('a'));
  const targets = links.map(link => document.querySelector(link.hash));
  function reveal(hash) {
    const target=document.getElementById(hash.slice(1));
    if(!target)return;
    for(let parent=target.parentElement;parent;parent=parent.parentElement){
      if(parent.tagName==='DETAILS')parent.open=true;
    }
  }
  document.addEventListener('click',event=>{
    const a=event.target.closest('a[href^="#"]');
    if(a)reveal(a.hash);
  });
  reveal(location.hash);
  window.addEventListener('hashchange',()=>reveal(location.hash));
  let active;
  function update() {
    const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    let index = targets.findLastIndex(target => target.getBoundingClientRect().top <= nav.offsetHeight + 20);
    if (atEnd) {
      const requested = links.findIndex(link => link.hash === location.hash);
      index = requested >= 0 && targets[requested].getBoundingClientRect().top >= nav.offsetHeight - 1
        ? requested : links.length - 1;
    }
    const current = links[Math.max(0, index)];
    if (current === active) return;
    active?.removeAttribute('aria-current');
    active = current;
    active.setAttribute('aria-current', 'location');
    const left = active.offsetLeft;
    if (left < nav.scrollLeft || left + active.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = left - (nav.clientWidth - active.offsetWidth) / 2;
    }
  }
  window.addEventListener('scroll', update, {passive:true});
  window.addEventListener('hashchange', update);
  window.addEventListener('resize', update);
  update();
})();

// file:// 下无法读取报告目录，监听器负责生成索引，页面只检查三家港股的数据。
(()=>{
  const registry=window.companyResearch;
  const snapshot=JSON.stringify(registry.carriers);
  let edited=false,loading=false,pending=false;
  document.addEventListener('input',()=>{edited=true});
  document.addEventListener('click',e=>{
    if(e.target.closest('section button'))edited=true;
  });
  function poll(){
    if(document.hidden||pending||loading)return;
    loading=true;
    const script=document.createElement('script');
    script.src='../../registry/profiles.js?check='+Date.now();
    script.onload=()=>{
      const changed=JSON.stringify(window.companyResearch.carriers)!==snapshot;
      window.companyResearch=registry;
      script.remove();
      loading=false;
      if(!changed)return;
      if(!edited)return location.reload();
      pending=true;
      const refresh=el('button','港股数据已更新，点击载入并重置参数');
      refresh.onclick=()=>location.reload();
      $('#hkStatus').before(refresh);
    };
    script.onerror=()=>{loading=false;script.remove()};
    document.head.append(script);
  }
  document.addEventListener('visibilitychange',poll);
  window.addEventListener('focus',poll);
  setInterval(poll,30000);
})();
