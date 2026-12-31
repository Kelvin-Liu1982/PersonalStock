(() => {
  const {companies,monitor} = window.researchCatalog;
  const byId = new Map(monitor.items.map(i => [i.id,i]));
  const paths = new Map(monitor.items.map(i => [i.path,i]));
  const names = new Map();
  const companyKeys = new Map();
  for (const c of companies) {
    const key = 'company:'+c.codes[0];
    const profile = 'company.html?code='+encodeURIComponent(c.codes[0]);
    names.set(profile,c.name);
    names.set('title:'+profile,c.name+' · 公司档案');
    const terms = [c.name,...c.codes,...(c.aliases || [])].join(' ');
    for (const path of [c.dashboard,...c.reports.map(r => r.href)].filter(Boolean)) {
      companyKeys.set(path,key);
      names.set(path,terms);
    }
    for (const r of c.reports) names.set('title:'+r.href,c.name+' · '+r.label.slice(0,-4));
  }
  const starKey = item => companyKeys.get(item.path) || 'topic:'+item.topic;
  const center = $('#dataCenter');
  function node(tag,text,cls) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function button(text,fn,cls) {
    const e = node('button',text,cls);
    e.onclick = fn;
    return e;
  }
  function read(key) {
    try { return JSON.parse(localStorage.getItem('research:'+key)) || []; }
    catch { return []; }
  }
  function save(key,list) {
    try { localStorage.setItem('research:'+key,JSON.stringify(list)); }
    catch { $('#monitorSummary').textContent = '浏览器未允许本地保存'; }
  }
  const priority = ['更新失败','来源冲突','部分缺失','未收录','数据过期','待核对','已到期','今日复核','尚未披露','正常'];
  const day = () => new Date(Date.now()+28800000).toISOString().slice(0,10);
  const timeLabel = t => t ? t.replace('T',' ').slice(0,16) : '未记录';
  const isPending = status => priority.indexOf(status) < priority.indexOf('尚未披露');
  let reviewed,starred,rows,pending,events,recent;
  let mode = '待处理', expanded = false;
  function evaluate(item) {
    const reasons = item.issues.slice();
    const today = day();
    const due = item.due?.slice(0,10);
    const missed = (item.checks || []).filter(([d]) => d < today);
    const dueNow = item.due?.includes('T') && Date.parse(item.due) < Date.now();
    if (missed.length) reasons.push(['已到期',missed.length+' 项已过复核日 · '+missed.map(([d,name])=>name+'（'+d+'）').join('、')]);
    if (due && !reasons.some(([kind])=>kind==='尚未披露')) {
      const hint = item.estimated ? '预计复核日' : '计划检查时间';
      if (due < today || dueNow) reasons.push(['已到期',hint+' '+timeLabel(item.due)+' 已过，请核对是否有新数据']);
      else if (due === today) reasons.push(['今日复核',hint+' '+timeLabel(item.due)]);
    }
    reasons.sort((a,b)=>priority.indexOf(a[0])-priority.indexOf(b[0]));
    const status = reasons[0]?.[0] || '正常';
    const version = JSON.stringify([item.digest,item.period,item.due,item.checked,reasons]);
    const done = reviewed.some(r=>r.id===item.id && r.version===version);
    return {...item,status,reasons,version,done,star:starred.has(starKey(item))};
  }
  function badge(status) {
    return node('span',status,'flag '+(status==='正常'?'ok':status==='尚未披露'?'neutral':priority.indexOf(status)<3?'danger':'warn'));
  }
  function star(item) {
    const key = starKey(item);
    const b = button(starred.has(key)?'★':'☆',()=>{
      if (starred.has(key)) starred.delete(key); else starred.add(key);
      save('stars',[...starred]);
      refresh();
    },'star');
    b.title = (starred.has(key)?'取消关注':'关注')+' · '+item.name;
    b.setAttribute('aria-label',b.title);
    b.setAttribute('aria-pressed',starred.has(key));
    return b;
  }
  function visit(path,label,resume=false) {
    const link = node('a',label,'goStudy');
    link.href = path+(resume?(path.includes('?')?'&':'?')+'resume=1':'');
    return link;
  }
  function openCenter(id) {
    $('#findData').value = $('#dataGroup').value = $('#dataStatus').value = '';
    $('#onlyStars').checked = false;
    showCenter(id);
    center.showModal();
    if (id) center.scrollTop = $('#monitorRows details[open]').parentElement.offsetTop - $('.centerHead').offsetHeight;
    else center.scrollTop=0;
  }
  function showCenter(openId) {
    const term = $('#findData').value.trim().toLowerCase();
    const group = $('#dataGroup').value;
    const state = $('#dataStatus').value;
    const selected = rows.filter(r => (!group || r.group===group) &&
      (!state || (state==='待处理' ? isPending(r.status) && !r.done : state==='已核对' ? r.done : r.status===state || r.reasons.some(([k])=>k===state))) &&
      (!$('#onlyStars').checked || r.star) &&
      [r.name,names.get(r.path),r.scope,r.period,...r.reasons.flat()].join(' ').toLowerCase().includes(term));
    $('#resultCount').textContent = selected.length+' / '+rows.length+' 项';
    const list = $('#monitorRows');
    list.replaceChildren();
    if (!selected.length) list.append(node('p','没有符合条件的记录。请调整搜索或筛选条件。','quiet'));
    for (const item of selected) {
      const wrap = node('div',null,'monitorLine');
      const detail = node('details');
      detail.open = openId===item.id;
      const summary = node('summary');
      summary.append(node('strong',item.name+(item.done?' · 已核对':'')),node('small',item.group),node('span',item.period||'期次未知','period'),badge(item.status));
      detail.append(summary);
      const info = node('div',null,'facts');
      info.append(node('p',item.scope || '尚未登记数据口径'));
      for (const [kind,text] of item.reasons) info.append(node('p',kind+' · '+text));
      const dates = node('dl');
      for (const [key,title] of Object.entries({published:'源数据发布',fetched:'数据获取',success:'最近成功',checked:'最近核验',built:'页面 / 底稿生成',due:item.estimated?'预计复核':'下次检查'})) {
        const block = node('div');
        block.append(node('dt',title),node('dd',timeLabel(item[key])));
        dates.append(block);
      }
      info.append(dates);
      if(item.result) info.append(node('p','来源运行结果 · '+item.result));
      if (item.checks?.length) {
        const calendar = node('details');
        calendar.append(node('summary','分项复核日 · '+item.checks.length+' 项'));
        for(const [d,name] of [...item.checks].sort()) calendar.append(node('p',d+'　'+name));
        info.append(calendar);
      }
      if (isPending(item.status)) {
        const mark = button(item.done ? '撤销本期核对' : '标记本期已核对',()=>{
          const next = reviewed.filter(r=>r.id!==item.id);
          if (!item.done) next.push({id:item.id,version:item.version});
          save('reviews',next);
          refresh(item.id);
        },'reviewButton');
        mark.title = '仅调整当前浏览器的待处理清单，保留原始状态';
        info.append(mark);
      }
      detail.append(info);
      wrap.append(star(item),detail,visit(item.path,'打开 ↗'));
      list.append(wrap);
    }
  }
  function showFeed() {
    const tabs = $('#feedTabs'), feed = $('#feed');
    tabs.replaceChildren(); feed.replaceChildren();
    const groups = {'待处理':pending,'最近变化':events,'重点关注':rows.filter(r=>r.star),'最近阅读':recent};
    for (const [name,list] of Object.entries(groups)) {
      const tab = button(name+' '+list.length,()=>{mode=name;expanded=false;showFeed()});
      tab.setAttribute('aria-pressed',mode===name);
      tabs.append(tab);
    }
    const list = groups[mode];
    if (!list.length) {
      feed.append(node('p',{'待处理':'暂无待处理事项。可在数据中心查看各模块的监测口径。','最近变化':'已建立基线。刷新目录后，这里会记录新增报告、期次变化和修订。','重点关注':'在数据中心点 ☆ 关注公司或专题，相关记录会集中显示在这里。','最近阅读':'从首页打开研究页后，可在这里继续阅读。'}[mode],'quiet'));
    }
    for (const entry of list.slice(0,expanded?list.length:3)) {
      const row = node('div',null,'feedLine');
      if (mode==='最近阅读') {
        const item = paths.get(entry.path);
        row.append(node('small',timeLabel(entry.at)),visit(entry.path,names.get('title:'+entry.path)||item?.name+' · '+item?.group,true),visit(entry.path,'继续阅读 ↗',true));
      } else {
        const isEvent = mode==='最近变化';
        const r = isEvent ? byId.get(entry.id) : entry;
        const details = isEvent ? entry.change : r.reasons[0]?.[1] || r.scope;
        const desc = button(details || '查看详情',()=>openCenter(r.id),'reason');
        desc.title=details||'查看详情';
        row.append(star(r),isEvent?node('small',entry.at.slice(0,10)):badge(r.status),
          visit(entry.path||r.path,r.name+' · '+r.group),desc,button('详情 ›',()=>openCenter(r.id),'more'));
      }
      feed.append(row);
    }
    if(list.length>3) tabs.append(button(expanded?'收起 ↑':'查看全部 '+list.length+' ↓',()=>{expanded=!expanded;showFeed()},'expandFeed'));
  }
  function refresh(openId) {
    reviewed = read("reviews");
    starred = new Set(read('stars'));
    rows = monitor.items.map(evaluate).sort((a,b)=>priority.indexOf(a.status)-priority.indexOf(b.status)||Number(b.star)-Number(a.star)||(a.due||'').localeCompare(b.due||''));
    pending = rows.filter(r=>isPending(r.status) && !r.done);
    events = monitor.events.filter(e=>byId.has(e.id) && (!e.path || names.has(e.path)));
    recent = read('recent').filter(r=>paths.has(r.path)||names.has(r.path));
    $('#monitorSummary').textContent = '监测 '+rows.length+' 项';
    showFeed();
    if (center.open) showCenter(typeof openId==="string"?openId:null);
  }
  for (const name of ['待处理','已核对',...priority]) $('#dataStatus').add(new Option(name,name));
  for (const id of ['findData','dataGroup','dataStatus','onlyStars']) $('#'+id).oninput = ()=>showCenter();
  $('#openCenter').onclick = ()=>openCenter();
  $('#closeCenter').onclick = ()=>center.close();
  document.addEventListener('click',e=>{
    const a = e.target.closest('a[href]');
    if(!a) return;
    const url = new URL(a.href);
    let path = decodeURIComponent(url.pathname.slice(new URL('.',location.href).pathname.length));
    if(path==='company.html') path+='?code='+encodeURIComponent(url.searchParams.get('code'));
    if (paths.has(path)||names.has(path)) {
      const at = new Date(Date.now()+28800000).toISOString().slice(0,19);
      save('recent',[{path,at},...read('recent').filter(r=>r.path!==path)].slice(0,12));
    }
  },true);
  window.addEventListener('pageshow',refresh);
  window.addEventListener('focus',()=>{if (!center.open) refresh()});
  setInterval(()=>{ if (!center.open && !document.hidden) refresh(); },60000);
  refresh();
})();
