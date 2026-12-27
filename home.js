const $ = selector => document.querySelector(selector);
const stocks = JSON.parse($('[data-cards]').dataset.cards).map(stock => ({
  ...stock,
  reports: stock.links.flatMap(link => link.reports || []),
  dashboard: stock.links.find(link => !link.menu)
}));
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
const search = $('input'), industry = $('#industry');
const date = new Date();
$('time').textContent = date.toLocaleDateString('zh-CN', {year:'numeric',month:'long',day:'numeric',weekday:'long'});
for (const label of new Set(stocks.map(stock => stock.categoryLabel))) {
  industry.add(new Option(label,label));
}
const documentIcon = '<svg class="line" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2H11L16 7V18H4ZM11 2V7H16M7 10H13M7 14H12"/></svg>';
const chartIcon = '<svg class="line" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3V17H18M6 13V10M10 13V5M14 13V8"/></svg>';
function renderHeader() {
  $('thead').innerHTML = '<tr><th>公司 / 股票代码</th><th>行业</th>' +
  periods.map(label => '<th>'+label.replace('业绩分析','')+'</th>').join('')+'<th>追踪看板</th></tr>';
}
function stockRow(stock) {
  const row = document.createElement('tr');
  const dash = stock.dashboard;
  row.innerHTML = `<th scope="row">${stock.name}<code>${stock.code}</code></th>
    <td><span class="industry ${stock.category}">${stock.categoryLabel}</span></td>` +
    periods.map(label => {
      const report = stock.reports.find(r => r.label === label);
      const period = periodName(label).replace('度','');
      return report ? `<td><a href="${report.href}" aria-label="${stock.name} ${label}">${documentIcon}${period}报</a></td>` : '<td class="missing">—</td>';
    }).join('') +
    (dash ? `<td><a class="dashboard" aria-label="${stock.name}追踪看板" href="${dash.href}">${chartIcon}看板 ↗</a></td>` : '<td class="missing">—</td>');
  return row;
}
function render() {
  const term = search.value.trim().toUpperCase();
  const matches = stocks.filter(s => (!industry.value || s.categoryLabel === industry.value) &&
    (s.name.includes(term) || s.code.includes(term)));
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
  search.value = industry.value = '';
  tabs[0].click();
};
search.oninput = industry.onchange = render;
year.onchange = updatePeriods;
updatePeriods();
