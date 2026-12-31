// 各项目继续使用自己的样式和脚本。共享导航只在展开时生成链接。
(() => {
  const script = document.currentScript;
  const page = script.dataset.page;
  const base = new URL('../', script.src);
  const {companies, topics} = window.researchCatalog;
  const topic = topics.find(t => t.path === page || Object.values(t.pages || {}).includes(page));
  const company = companies.find(s => s.dashboard === page || s.reports.some(r => r.href === page));
  if ((!topic && !company) || document.getElementById('research-links')) return;
  // 位置留在本浏览器。仅点击「继续阅读」时恢复，普通入口保持原有行为。
  const positionKey = 'research:scroll:'+page;
  const resume = new URLSearchParams(location.search).get('resume') === '1';
  try {
    if (location.protocol !== 'file:') {
      const recent = JSON.parse(localStorage.getItem('research:recent') || '[]');
      const at = new Date(Date.now()+28800000).toISOString().slice(0,19);
      localStorage.setItem('research:recent', JSON.stringify([{path:page,at},...recent.filter(r=>r.path!==page)].slice(0,12)));
    }
    const y = Number(localStorage.getItem(positionKey));
    if (resume && y > 0) {
      window.addEventListener('load',()=>requestAnimationFrame(()=>window.scrollTo(0,y)),{once:true});
    }
    const remember = () => {
      try { localStorage.setItem(positionKey,String(window.scrollY)); } catch {}
    };
    window.addEventListener('pagehide',remember);
    document.addEventListener('visibilitychange',()=>{ if(document.hidden) remember(); });
  } catch {}
  const host = document.createElement('div');
  host.id = 'research-links';
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = `<style>
    :host{all:initial;font:14px/1.6 system-ui,"PingFang SC",sans-serif;color:#1b324a}
    *{box-sizing:border-box}
    button{font:inherit;cursor:pointer;border:none;color:inherit;background:none}
    #toggle{position:fixed;bottom:20px;right:18px;z-index:10000;background:white;border:1px solid #d4dfec;border-radius:20px;box-shadow:0 3px 16px #1029481a;color:#16559a;padding:7px 14px;font-size:13px;font-weight:600}
    dialog{margin:auto 16px 16px auto;padding:0;width:min(390px,calc(100vw - 32px));max-height:80vh;color:inherit;background:white;border:1px solid #dce4ed;border-radius:16px;box-shadow:0 12px 60px #1234;overscroll-behavior:contain}
    dialog::backdrop{background:#142d4626}
    header{position:sticky;top:0;background:white;display:flex;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:1px solid #e2e9f1}
    header button{font-size:20px;padding:0 6px}
    main{padding:4px 18px 18px}
    h2{font-size:17px;margin:14px 0 8px}
    p{font-size:12px;color:#5d6d81;margin:16px 0 4px}
    a{color:#16559a;text-decoration:none;display:inline-block;padding:5px 0}
    a:hover{text-decoration:underline}
    section{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:5px 0;border-bottom:1px solid #eef2f6}
    section strong{margin-right:auto;font-weight:600}
    section a{font-size:13px}
    @media print{#toggle,dialog{display:none}}
  </style>
  <button id="toggle" aria-haspopup="dialog">☰　研究导航</button>
  <dialog aria-label="研究导航"><header><button aria-label="关闭">×</button></header><main></main></dialog>`;
  const dialog = root.querySelector('dialog');
  const main = root.querySelector('main');
  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  function link(label, path) {
    const a = element('a',label);
    a.href = new URL(path,base);
    return a;
  }
  function row(label, links) {
    const line = element('section','');
    line.append(element('strong',label),...links);
    main.append(line);
  }
  root.querySelector('header').prepend(link('← 投研工作台','index.html'));
  function showTopic() {
    main.append(element('h2',topic.name));
    const extras = topic.branches?.map(b=>[b.name,b.path]) ?? Object.entries({[topic.name]:topic.path,...topic.pages});
    for (const [label,path] of extras) {
      if (path !== page) row(label,[link('打开 ↗',path)]);
    }
    const related = companies.filter(s => s.topics[topic.id]);
    if (!related.length) main.append(element('p','独立专题，暂无关联公司。'));
    for (const role of Object.keys(topic.relations)) {
      main.append(element('p',role));
      for (const s of related.filter(s => s.topics[topic.id] === role)) {
        const links = [link('公司档案','company.html?code='+encodeURIComponent(s.codes[0]))];
        if (s.dashboard) links.push(link('看板',s.dashboard));
        if (s.reports.length) links.push(link('最新财报',s.reports[s.reports.length-1].href));
        row(s.name,links);
      }
    }
  }
  function showCompany() {
    main.append(element('h2',company.name));
    const archive='company.html?code='+encodeURIComponent(company.codes[0]);
    row('公司研究',[link('档案 ↗',archive),link('跨期验证 ↗',archive+'#verify')]);
    if (company.dashboard && company.dashboard !== page) row('经营追踪',[link('打开看板 ↗',company.dashboard)]);
    const related = topics.filter(t => company.topics[t.id]);
    if (related.length) main.append(element('p','关联专题'));
    for (const t of related) {
      row(company.topics[t.id],(t.branches || [t]).map(b=>link(b.name+' ↗',b.path)));
    }
    if (company.reports.length) main.append(element('p','历期财报'));
    for (const r of [...company.reports].reverse()) {
      row(r.label,[r.href === page ? element('span','当前') : link('查看 ↗',r.href)]);
    }
  }
  root.querySelector('#toggle').onclick = () => {
    main.replaceChildren();
    if (topic) showTopic(); else showCompany();
    dialog.showModal();
  };
  root.querySelector('header button').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  document.body.append(host);
})();
