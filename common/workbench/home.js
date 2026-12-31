const $ = selector => document.querySelector(selector);
const {companies: stocks, topics} = window.researchCatalog;
const topicFilter = $('#resetTopic');
let selectedTopic;
$('#topicCount').textContent = topics.length + ' 个专题';
for (const topic of topics) {
  const card = document.createElement('div');
  const [accent, tint] = topic.colors || ['#345c85','#e5eff8'];
  card.style.setProperty('--c',accent);
  card.style.setProperty('--bg',tint);
  const link = document.createElement(topic.branches ? 'div' : 'a');
  link.className = 'topicFace';
  const description = document.createElement('span');
  if (topic.branches) {
    link.setAttribute('role','group');
    link.setAttribute('aria-label',topic.name);
    description.className = 'branchLinks';
    for (const entry of topic.branches) {
      const shortcut = document.createElement('a');
      shortcut.href = entry.path;
      shortcut.textContent = entry.label;
      shortcut.setAttribute('aria-label',entry.name);
      description.append(shortcut);
    }
  } else {
    link.href = topic.path;
    description.textContent = topic.description;
  }
  const art = document.getElementById('art-'+topic.id) || $('#art-default');
  link.append(topic.name,description,art.content.cloneNode(true));
  card.append(link);
  const count = stocks.filter(stock => stock.topics[topic.id]).length;
  const filter = document.createElement(count ? 'button' : 'small');
  filter.textContent = count ? '关联公司 '+count+' ›' : '独立专题';
  if (count) {
    filter.setAttribute('aria-label',topic.name+'关联公司 '+count);
    filter.onclick = () => {
      selectedTopic = topic;
      topicFilter.hidden = false;
      topicFilter.textContent = topic.name+' · 取消筛选 ×';
      search.value = industry.value = '';
      tabs[0].click();
      topicFilter.focus({preventScroll:true});
      $('#companies').scrollIntoView({block:'start'});
    };
  }
  card.append(filter);
  $('.topics').append(card);
}
topicFilter.onclick = () => {
  selectedTopic = null;
  topicFilter.hidden = true;
  render();
};
const allReports = stocks.flatMap(stock => stock.reports);
const years = [...new Set(allReports.map(r => r.label.split(' ')[0]))].sort().reverse();
const year = $('#year');
years.forEach(value => year.add(new Option(value+' 年',value)));
year.hidden = years.length < 2;
const periodOrder = ['年度','三季度','半年度','一季度'];
function periodName(label) {
  return label.split(' ')[1].replace('业绩分析','');
}
let periods;
function updatePeriods() {
  periods = [...new Set(allReports.map(r => r.label).filter(label => label.startsWith(year.value+' ')))]
    .sort((a,b) => periodOrder.indexOf(periodName(a)) - periodOrder.indexOf(periodName(b)));
  $('table').style.setProperty('--periods',periods.length);
  renderHeader();
  render();
}
const tabs = [...document.querySelectorAll('.tabs button')];
const search = $('.search input'), industry = $('#industry');
const date = new Date();
$('time').textContent = date.toLocaleDateString('zh-CN', {year:'numeric',month:'long',day:'numeric',weekday:'long'});
for (const label of new Set(stocks.map(stock => stock.categoryLabel))) {
  industry.add(new Option(label,label));
}
const documentIcon = '<svg class="line" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2H11L16 7V18H4ZM11 2V7H16M7 10H13M7 14H12"/></svg>';
const chartIcon = '<svg class="line" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3V17H18M6 13V10M10 13V5M14 13V8"/></svg>';
function renderHeader() {
  $('thead').innerHTML = '<tr><th>公司档案 / 股票代码</th><th>行业</th>' +
  periods.map(label => '<th>'+label.replace('业绩分析','')+'</th>').join('')+'<th>追踪看板</th></tr>';
}
function stockRow(stock) {
  const row = document.createElement('tr');
  const dash = stock.dashboard;
  const company = document.createElement('th');
  company.scope = 'row';
  const code = document.createElement('code');
  code.textContent = stock.codes.join(' / ');
  const archive = document.createElement('a');
  archive.href='company.html?code='+encodeURIComponent(stock.codes[0]);
  archive.className='companyLink';
  archive.title=stock.name+'研究档案';
  archive.textContent=stock.name;
  company.append(archive,code);
  for (const topic of topics) {
    const relation = stock.topics[topic.id];
    if (!relation) continue;
    for (const entry of topic.branches || [topic]) {
      const link = document.createElement('a');
      link.className = 'related';
      link.href = entry.path;
      link.textContent = (selectedTopic === topic ? entry.label || relation : entry.name)+' ↗';
      link.title = entry.name+' · '+relation;
      company.append(link);
    }
  }
  const industryCell = document.createElement('td');
  const badge = document.createElement('span');
  badge.className = 'industry '+stock.category;
  badge.textContent = stock.categoryLabel;
  industryCell.append(badge);
  row.innerHTML =
    periods.map(label => {
      const report = stock.reports.find(r => r.label === label);
      const period = periodName(label).replace('度','');
      return report ? `<td><a href="${report.href}">${documentIcon}${period}报</a></td>` : '<td class="missing">—</td>';
    }).join('') +
    (dash ? `<td><a class="dashboard">${chartIcon}看板 ↗</a></td>` : '<td class="missing">—</td>');
  row.prepend(company,industryCell);
  if (dash) row.querySelector('.dashboard').href = dash;
  row.querySelectorAll('td a').forEach(a => a.setAttribute('aria-label',stock.name+' '+(a.classList.contains('dashboard') ? '追踪看板' : year.value+a.textContent)));
  return row;
}
function render() {
  const term = search.value.trim().toUpperCase();
  const matches = stocks.filter(s => (!industry.value || s.categoryLabel === industry.value) &&
    (!selectedTopic || s.topics[selectedTopic.id]) &&
    [s.name,...s.codes,...(s.aliases || [])].some(value => value.toUpperCase().includes(term)));
  const dashboards = matches.filter(s => s.dashboard);
  const visible = tabs[1].getAttribute('aria-pressed') === 'true' ? dashboards : matches;
  tabs[0].querySelector('b').textContent = matches.length;
  tabs[1].querySelector('b').textContent = dashboards.length;
  $('#count').textContent = year.value+' 年 · '+visible.length+' 家公司 · '+visible.reduce((sum,s) => sum+s.reports.filter(r => periods.includes(r.label)).length,0)+' 份财报';
  $('tbody').replaceChildren(...visible.map(stockRow));
  $('#empty').hidden = !!visible.length;
}
tabs.forEach(tab => tab.onclick = () => {
  tabs.forEach(item => item.setAttribute('aria-pressed',item === tab));
  render();
});
$('#empty button').onclick = () => {
  topicFilter.click();
  search.value = industry.value = '';
  tabs[0].click();
};
search.oninput = industry.onchange = render;
year.onchange = updatePeriods;
const focusCode = new URLSearchParams(location.search).get('company');
if (focusCode) search.value = focusCode;
updatePeriods();
if (focusCode) $('#companies').scrollIntoView();
