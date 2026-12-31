;(() => {
  const panel = document.getElementById('updates');
  const grid = panel.querySelector('.updateGrid');
  const cards = Array.from(grid.children);
  const labels = ['超过周期','等待下期','已更新'];
  let active = 'all';
  const buttons = panel.querySelectorAll('button[data-filter]');
  function filter() {
    for(const button of buttons) button.setAttribute('aria-pressed',button.dataset.filter===active);
    for(const card of cards) card.hidden = active==='note' ? !card.dataset.note :
        active!=='all' && card.dataset.level!==active;
    panel.querySelector('.updateEmpty').hidden = cards.some(card=>!card.hidden);
  }
  buttons.forEach(button=>button.addEventListener('click',()=>{
    active=button.dataset.filter;
    filter();
  }));
  function check() {
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
    const counts = [0,0,0], review = [], notes = [];
    for (const card of cards) {
      const {start,due,note} = card.dataset;
      const level = !due || today>due ? 0 : today>=start ? 1 : 2;
      counts[level]++;
      card.dataset.level = level;
      card.querySelector('b').textContent = labels[level];
      const title = card.querySelector('strong').textContent;
      if (level===0) review.push(title);
      if (note) notes.push(title);
    }
    grid.append(...cards.slice().sort((a,b)=>a.dataset.level-b.dataset.level));
    panel.querySelector('time').textContent = today;
    panel.querySelector('.updateCounts').innerHTML = [2,1,0].map(n =>
      '<b data-level="'+n+'">'+labels[n]+' '+counts[n]+'</b>').join('');
    const alert = panel.querySelector('.updateAlert');
    alert.textContent = [review.length ? '超期 · '+review.slice(0,2).join('、')+(review.length>2?' 等':'') : '', notes.length?'待核 · '+notes.join('、'):''].filter(Boolean).join('　');
    alert.title = review.join('、');
    filter();
  }
  check();
  panel.addEventListener('toggle',check);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) check()});
  window.addEventListener('pageshow',check);
})();
