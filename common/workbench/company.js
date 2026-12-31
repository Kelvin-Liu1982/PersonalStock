const query=new URLSearchParams(location.search);
const company=catalog.companies.find(c=>c.codes.includes(query.get('code')))||catalog.companies[0];
const key=company.codes[0];
const reports=profiles[key];
for(const c of catalog.companies) $('#company').add(new Option(c.name,c.codes[0]));
$('#company').value=key;
$('#company').onchange=e=>location.href=archive(e.target.value);
document.title=company.name+' · 公司研究档案';
$('#name').textContent=company.name;
$('#codes').textContent=company.codes.join(' / ');
$('#business').textContent=company.business||company.categoryLabel;
$('#focus').textContent=company.focus||'研究重点待补充';
for(const t of catalog.topics.filter(t=>company.topics[t.id])) {
  for(const entry of t.branches || [t]) $('#related').append(link(entry.name+' ↗',entry.path));
}
if(company.dashboard) $('#related').append(link('经营看板 ↗',company.dashboard));
const positionKey='research:archive:'+key;
if (query.has('resume')) {
  try {
    const previous=JSON.parse(localStorage.getItem(positionKey));
    if(previous) window.addEventListener('load',()=>{
      const i=reports.findIndex(r=>r.period===previous.period);
      if(i>=0) showPair(i);
      const j=reports.findIndex(r=>r.period===previous.report);
      if(j>=0) showReport(j);
      document.querySelectorAll('.check').forEach((card,index)=>{card.open=previous.open.includes(index)});
      scrollTo(0,previous.y);
    });
  } catch {}
}
let activeReport;
window.addEventListener('pagehide',()=>{
  try {
    const open=Array.from(document.querySelectorAll('.check'),(card,i)=>card.open?i:-1).filter(i=>i>=0);
    localStorage.setItem(positionKey,JSON.stringify({period:reports[selected]?.period,report:activeReport,open,y:scrollY}));
  } catch {}
});
const labels={Q1:'一季报',H1:'半年报',Q3:'三季报',FY:'年报'};
const label=r=>r.period.slice(0,4)+' '+labels[r.period.slice(4)];
function showReport(i){
  const r=reports[i], root=$('#report');
  tabs($('#periods'),reports.map(label),i,showReport);
  activeReport=r.period;
  const bar=el('div',null,'links');
  bar.append(link('阅读分析 ↗',r.path));
  if(r.pdf) bar.append(link('本地公告 PDF ↗',r.pdf));
  const head=el('div',null,'line');
  head.append(el('strong',label(r)+' · 报告摘要'),bar);
  root.replaceChildren(head);
  if(r.summary){
    root.append(el('p',r.summary.length>165?r.summary.slice(0,165)+'…':r.summary));
  }
  if(r.metrics.length){
    const more=el('details');
    more.open=true;
    more.append(el('summary','关键指标 · 原报告首表节选，沿用表内期间和单位'),table(r.metrics));
    root.append(more);
  }
  const view=el('button','查看本期提出的 '+r.questions.length+' 项跟踪事项 ↓','jump');
  view.onclick=()=>{showPair(i);$('#verify').scrollIntoView()};
  root.append(view);
}
const statuses=['待核对','支持','部分支持','不支持','证据不足','尚未到期'];
statuses.forEach(s=>$('#filter').add(new Option(s)));
const storage='research:verifications:v1';
function load(){
  try{return JSON.parse(localStorage.getItem(storage))||{}}catch{return {}}
}
function persist(records){
  try{localStorage.setItem(storage,JSON.stringify(records));return true}
  catch{alert('本地保存失败，请检查浏览器存储权限和剩余空间。');return false}
}
function pairKey(q,after){return q.key+':'+(after?.version||'waiting')}
let selected;
function showPair(i,reset=true){
  selected=i;
  if(reset) $('#filter').selectedIndex=0;
  const r=reports[i], after=reports[i+1], records=load();
  tabs($('#pairs'),reports.map((r,j)=>r.period+' → '+(reports[j+1]?.period||'后续待收录')),i,showPair);
  const root=$('#checks');
  root.replaceChildren();
  if(r.gap) root.append(el('p','中间报告期缺失，当前为跨期参考，请先核对时间范围。','alert'));
  const filter=$('#filter').value;
  let shown=0;
  function update(){
    const checked=r.questions.filter(q=>['支持','部分支持','不支持','证据不足'].includes(records[pairKey(q,after)]?.status)).length;
    $('#progress').textContent=after?'已核对 '+checked+' / '+r.questions.length+' 项':'本期提出 '+r.questions.length+' 项 · 暂无后续报告';
  }
  update();
  for(const [num,q] of r.questions.entries()){
    const id=pairKey(q,after);
    const saved=records[id];
    const state=saved?.status||'待核对';
    if(filter!=='全部事项' && state!==filter) continue;
    const card=el('details',null,'check');
    card.open=shown++===0;
    const heading=el('summary');
    const status=el('span',state,'pill');
    heading.append(el('strong',String(num+1).padStart(2,'0')+'　'+q.title),status);
    const body=el('div',null,'pair');
    const left=el('div'),right=el('div');
    left.append(link(r.period+' · 原跟踪事项 ↗',r.path),el('p',q.body));
    if(after){
      right.append(link(after.period+' · 后续报告 ↗',after.path));
      if(q.note) right.append(el('p',q.note,'finding'));
      if(q.evidence?.length){
        const evidence=el('details');
        evidence.open=!q.note;
        evidence.append(el('summary','候选原文 · 需复核'));
        for(const t of q.evidence) evidence.append(el('p',t));
        right.append(evidence);
      } else if(!q.note) right.append(el('p','未找到可靠匹配，请查阅原报告。'));
    }else right.append(el('strong','后续报告尚未收录'),el('p','可先记录核查条件。收录新报告后将自动建立验证对。'));
    const earlier=records[pairKey(q,null)];
    if(after&&earlier?.memo) left.append(el('p','原核查条件 · '+earlier.memo,'note'));
    body.append(left,right);
    const actions=el('div',null,'actions');
    const select=el('select');
    select.setAttribute('aria-label',q.title+' 验证结论');
    for(const s of after?statuses:['待核对','尚未到期']) select.add(new Option(s));
    select.value=state;
    const memo=el('textarea');
    memo.rows=2;
    memo.placeholder=after?'写下依据、出处、反证或仍待补充的信息':'记录需要取得的材料与核验条件';
    memo.setAttribute('aria-label',q.title+' 核对依据');
    memo.value=saved?.memo||'';
    const save=el('button','保存','primary');
    const message=el('small',saved?'已保存 '+saved.date.slice(0,10):'');
    message.setAttribute('role','status');
    save.onclick=()=>{
      if(['支持','部分支持','不支持','证据不足'].includes(select.value)&&!memo.value.trim()){
        message.textContent='请先填写核对依据';memo.focus();return;
      }
      const record={company:company.name,issue:q.title,from:r.period,to:after?.period||'',status:select.value,memo:memo.value.trim(),date:new Date().toISOString()};
      if(!persist({...load(),[id]:record})) return;
      records[id]=record;
      status.textContent=select.value;
      message.textContent='已保存';
      update();
      if(filter!=='全部事项'&&filter!==select.value) showPair(i,false);
    };
    actions.append(select,memo,save,message);
    card.append(heading,body,actions);
    root.append(card);
  }
  if(!shown)root.append(el('p',r.questions.length?'当前筛选下没有事项。':'本期未识别到跟踪列表，请查看原报告。','note'));
}
$('#filter').onchange=()=>showPair(selected,false);
$('#backup').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(load(),null,2)],{type:'application/json'}));
  const a=link('下载',url);
  a.download='公司跨期验证记录.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
};
$('#restore').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{
  try{
    const imported=JSON.parse(await e.target.files[0].text());
    const all=load();
    let n=0;
    for(const [id,v] of Object.entries(imported)){
      if(!/^[a-f0-9]{20}:(waiting|[a-f0-9]{16})$/.test(id)||!statuses.includes(v.status)||typeof v.memo!=='string'||typeof v.date!=='string')throw Error();
      if(!all[id]){all[id]=v;n++}
    }
    if(persist(all)){showPair(selected);alert('已导入 '+n+' 条新记录，已有记录保持不变。')}
  }catch{alert('请选择导出的核对记录 JSON 文件。')}
  e.target.value='';
};
if(reports.length){
  showReport(reports.length-1);
  showPair(Math.max(0,reports.length-2));
}else{
  $('#report').textContent='暂未收录财报';
  $('#verify').hidden=true;
  $('#verify').nextElementSibling.hidden=true;
}
