/* Node DOM stub：实跑 output/index.html 的渲染 IIFE，校验标签切换 / 懒渲染 / 每维度图表数 / 多序列。
 * 用法：node tools/validate_tabs.js [html路径]
 * 常驻项目内（勿放 /tmp，会被清理）。 */
const fs = require("fs");

const DEFAULT = require("path").resolve(__dirname,"../output/index.html");
const file = process.argv[2] || DEFAULT;
const html = fs.readFileSync(file, "utf8");

/* ── 极简 DOM ───────────────────────────────────────── */
const byId = {};
const VOID = new Set(["br", "img", "input", "meta", "link", "hr", "circle", "line", "path", "rect", "use"]);

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = []; this.attrs = {}; this._html = ""; this._text = "";
    this.className = ""; this.id = ""; this.parentNode = null; this._h = {};
  }
  set innerHTML(v) { this._html = v; this.children = parse(String(v)); register(this.children); }
  get innerHTML() { return this._html; }
  set textContent(v) { this._text = String(v); this._html = String(v); this.children = []; }
  get textContent() { return this._text; }
  setAttribute(k, v) {
    if (k === "id") this.id = v; else if (k === "class") this.className = v; else this.attrs[k] = v;
  }
  getAttribute(k) {
    if (k === "id") return this.id;
    if (k === "class") return this.className;
    return k in this.attrs ? this.attrs[k] : null;
  }
  addEventListener(t, fn) { this._h[t] = fn; }
  /* 最小选择器支持：.class / tag / tag[attr] / tag[attr="v"]，供事件委托实跑 */
  matches(sel) {
    const m = /^([a-zA-Z0-9]+)?(?:\.([^\s\[]+))?(?:\[([^\]=]+)(?:=["']([^"']*)["'])?\])?$/.exec(sel);
    if (!m) return false;
    if (m[1] && this.tagName !== m[1].toUpperCase()) return false;
    if (m[2] && !(this.className || "").split(/\s+/).includes(m[2])) return false;
    if (m[3]) {
      const v = this.getAttribute(m[3]);
      if (v === null || (m[4] !== undefined && v !== m[4])) return false;
    }
    return true;
  }
  closest(sel) {
    let n = this;
    while (n && n.tagName !== "#FRAG") { if (n.matches(sel)) return n; n = n.parentNode; }
    return null;
  }
  querySelectorAll(sel) {
    return this.children.flatMap(c => [...(c.matches(sel) ? [c] : []), ...c.querySelectorAll(sel)]);
  }
  querySelector(sel) {
    let found = null;
    (function walk(n) {
      for (const c of n.children) { if (found) return; if (c.matches(sel)) { found = c; return; } walk(c); }
    })(this);
    return found;
  }
  getElementsByTagName(t) {
    const want = String(t).toUpperCase(); const out = [];
    (function walk(n) { n.children.forEach(c => { if (c.tagName === want) out.push(c); walk(c); }); })(this);
    return out;
  }
}

function parse(src) {
  const root = new El("#frag");
  const stack = [root];
  const re = /<(\/?)([a-zA-Z0-9]+)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>/g;
  let m, last = 0;
  while ((m = re.exec(src))) {
    const txt = src.slice(last, m.index);
    if (txt.trim()) stack[stack.length - 1]._text += txt;
    last = re.lastIndex;
    if (m[1] === "/") { if (stack.length > 1) stack.pop(); }
    else {
      const el = new El(m[2]);
      const ar = /([^\s=]+)(?:="([^"]*)")?/g; let a;
      while ((a = ar.exec(m[3] || ""))) {
        const k = a[1], v = a[2] === undefined ? "" : a[2];
        if (k === "id") el.id = v; else if (k === "class") el.className = v; else el.attrs[k] = v;
      }
      stack[stack.length - 1].children.push(el);
      el.parentNode = stack[stack.length - 1];
      const tag = m[2].toLowerCase();
      if (!m[4] && !VOID.has(tag)) stack.push(el);
    }
  }
  return root.children;
}

function register(nodes) { nodes.forEach(n => { if (n.id) byId[n.id] = n; register(n.children); }); }

["meta-line", "foot-src", "ticker", "tabs", "panels"]
  .forEach(id => { const e = new El("div"); e.id = id; byId[id] = e; });

global.window = global;
global.document = { getElementById: id => byId[id] || null, createElement: t => new El(t) };

/* ── 执行页内脚本 ───────────────────────────────────── */
const scripts = [];
const sre = /<script([^>]*)>([\s\S]*?)<\/script>/g;
let sm;
while ((sm = sre.exec(html))) { if (/\ssrc=/.test(sm[1])) continue; scripts.push(sm[2]); }
scripts.forEach((code, i) => {
  try { new Function(code)(); }
  catch (e) { console.log(`✗ 脚本 #${i + 1} 执行失败：${e.message}`); process.exit(1); }
});
console.log(`✓ 内联脚本执行通过（${scripts.length} 段）`);

/* ── 断言 ───────────────────────────────────────────── */
let fails = 0;
function ok(cond, msg) { console.log((cond ? "  ✓ " : "  ✗ ") + msg); if (!cond) fails++; }

const DIMS = global.window.ELEC_DATA.dims;
const EXPECT_CHARTS = { 1: 20, 2: 6, 3: 18, 4: 16, 5: 14 };

const tabsEl = byId["tabs"], panelsEl = byId["panels"];
const btns = tabsEl.getElementsByTagName("button");
ok(btns.length === DIMS.length + 2, `tabs 按钮数 = ${btns.length}（期望 ${DIMS.length + 2} = ${DIMS.length} 维度 + 总览 + 地图）`);

const panels = panelsEl.getElementsByTagName("div").filter(d => /panel/.test(d.className));
ok(panels.length === DIMS.length + 2, `panels 面板数 = ${panels.length}（期望 ${DIMS.length + 2}）`);

const rendered0 = panels.filter(p => (p._html || "").length > 0).map(p => p.id);
ok(rendered0.length === 1 && rendered0[0] === "p_d0",
  `懒渲染：初始化仅渲染 ${JSON.stringify(rendered0)}`);

for (const d of DIMS) {
  const b = btns.find(x => x.getAttribute("data-d") === String(d.n));
  tabsEl._h.click({ target: b });
  const p = byId["p_d" + d.n];
  const cards = p.querySelectorAll('.ccard').length + p.querySelectorAll('article').length;
  const on = panels.filter(x => /panel on/.test(x.className)).map(x => x.id);
  const gotCharts = d.n===2?p.querySelectorAll('.policy').length*2:d.n===3?(p.querySelectorAll('.transition').length+1)*2:d.n===4?p.querySelectorAll('.pricing').length*2:d.n===5?p.querySelectorAll('.finance').length*2:d.charts.length;
  ok(cards === EXPECT_CHARTS[d.n] && cards === gotCharts - (d.n === 1 ? 7 : 0) + (d.n === 1 ? 2 : 0),
    `dim ${d.n} 图卡 = ${cards}（期望 ${EXPECT_CHARTS[d.n]} / 数据 ${gotCharts}）`);
  ok(!/class="rows"/.test(p._html), `dim ${d.n} 已无底部指标行（.rows 区块已移除）`);
  ok(on.length === 1 && on[0] === "p_d" + d.n, `dim ${d.n} 切换后激活面板唯一 = ${JSON.stringify(on)}`);
  ok(p.querySelectorAll('svg').length === cards, `dim ${d.n} SVG 容器 = ${cards}`);
  ok(p.querySelectorAll('path').length + p.querySelectorAll('rect').length >= gotCharts,
    `dim ${d.n} SVG 已数据驱动渲染（path+rect）`);
}

/* 顶栏「全社会用电量·同比」绑定 01 月度 sheet 同比增速（最新值 + 累计同比） */
const TK = global.window.ELEC_DATA.ticker || [];
const yoyTk = TK.find(t => t.l === "全社会用电量·同比");
const socChart = DIMS[0].charts.find(c => c.name === "全社会用电量");
const yoyMo = socChart && socChart.monthly && socChart.monthly.series.find(s => s.name === "同比增速");
const yoyVals = yoyMo ? yoyMo.pts.filter(v => v !== null && !isNaN(v)) : [];
const yoyLatest = yoyVals[yoyVals.length - 1], yoyPrev = yoyVals[yoyVals.length - 2];
ok(!!yoyTk && yoyVals.length >= 2, "顶栏同比项存在且 01 月度同比增速 ≥2 期");
ok(!!yoyTk && Number(yoyTk.v) === yoyLatest,
  `顶栏同比 v=${yoyTk && yoyTk.v} = 月度最新 ${yoyLatest}`);
const homeData=global.window.ELEC_DATA;
const ytdHome=homeData.balance[2].at(-1);
ok(yoyTk.d.includes((100*ytdHome.useRate).toFixed(2)),'顶栏采用累计用电同比');
ok(TK.length===6&&TK[1].v===(100*homeData.balance[1].at(-1).growth).toFixed(2),'火电月度同比');
ok(TK[2].v===(100*(ytdHome.wind+ytdHome.solar)/ytdHome.gen).toFixed(2),'风光累计占比');
ok(homeData.overview.rules.length===6&&homeData.overview.firms.length===4,'首页六项判断与四家公司');
const utilTk=TK[3];
const utilChart=DIMS[0].charts.find(c=>c.name==='全国发电设备平均利用小时');
const utilHours=utilChart.monthly.series[0];
const fire=DIMS[0].charts.find(c=>c.name.includes('分电源发电设备')&&c.name.includes('季度')).series.find(x=>x.name==='火电');
ok(+utilTk.v===fire.pts.at(-1)&&utilTk.d.includes(String(fire.change.at(-1))),'火电小时和公布变化');
ok(+TK[4].v===DIMS[3].pricing.months.at(-1)[5],'广东月度交易价');
const policy=DIMS[1].policy, cumMarket=policy.电力交易累计,carbonMonth=policy.碳市场月度;
const prices04=DIMS[3].pricing,coalTk=TK.find(t=>t.l==='动力煤(秦皇岛5500)');
const [prior04,latest04]=prices04.months.slice(-2);
ok(Number(coalTk.v)===latest04[2]&&coalTk.period===latest04[1],'04 顶栏绑定最新采样价格与日期');
ok(parseFloat(coalTk.d)===latest04[2]-prior04[2],'04 顶栏煤价变化按同表上期计算');

/* dim1 专项：多序列改造 */
tabsEl._h.click({ target: btns[1] });
const h1 = byId["p_d1"]._html;
/* 卡片框架（2026-11-28 全局调整）：标题合并单位；移除大号主数值与底部口径/最新脚注 */
ok(!/class="ch-v"/.test(h1) && !/class="vv"/.test(h1), "卡片已移除大号主数值区块（.ch-v / .vv）");
ok((h1.match(/class="ch-f"/g) || []).length === 0 && !/口径 /.test(h1) && !/最新 /.test(h1),
  "图下不展示口径和均摊注释");
ok(h1.includes("分电源发电量分析"), "分电源模块已渲染");
ok(!/class="cu"/.test(h1), "标题右侧独立单位元素已移除（.cu）");
ok(!h1.includes('电气化') && h1.indexOf('id="peak-load"') < h1.indexOf('id="capacity"'), '最大负荷位于装机前，电气化已迁出');
ok(!h1.includes(">用电量同比增速<"), "dim1 已移除「用电量同比增速」");

const comparison = byId.generation;
const plots = comparison.querySelectorAll("svg");
const modes = comparison.querySelectorAll("button");
ok(plots.length === 2 && plots.every((svg,j) => svg.querySelectorAll("rect").length === [21,23][j] && svg.querySelectorAll("polyline").length === 2), "年度和月度均为双柱双线");
modes[1].onclick();
ok(plots.every(svg => !svg.querySelector("polyline")), "单独查看发电量");
modes[2].onclick();
ok(plots.every(svg => svg.querySelectorAll("rect").length === 1), "单独查看增速");
modes[0].onclick();
ok(comparison.querySelectorAll("tbody")[1].innerHTML.includes("625.37"), "月度差额按两组数据计算");

const demand=byId.demand, sectorsPanel=byId.sectors, emerging=byId.emerging;
const switchTo=(panel,key,i)=>panel.querySelector(key).querySelectorAll('button')[i].onclick();
{
  const f=DIMS[4].finance,root=byId.finance,blocks=byId.p_d5.querySelectorAll('.finCore');
  const val=(row,key)=>row[3+f.metrics.indexOf(key)];
  ok(f.companies.map(r=>r[0]).join()==='600900,601985,600795,600863'&&f.rows.length===316,'05 四家企业及年度、累计、单季、TTM 覆盖');
  ok(!TK.some(r=>r.l.includes('国债'))&&DIMS[4].charts.length===0,'05 旧指标和旧图已移除');
  const latest=f.rows.filter(r=>r[0]==='累计'&&r[2]==='2026Q3');
  ok(latest.length===4&&latest.every((r,i)=>Math.abs(val(r,'归母净利润')-[263.438285,60.660476,39.613342,19.950141][i])<.00001),'05 归母净利与四家 2026 年三季报相符');
  ok(f.rows.every(r=>Math.abs(val(r,'自由现金流')-val(r,'经营现金流')+val(r,'资本开支'))<.00001&&
    Math.abs(val(r,'合并ROE')-val(r,'净利率')*val(r,'资产周转')*val(r,'权益乘数'))<.002),'05 现金流、合并口径杜邦分解');
  ok(latest.every(r=>{
    const q=f.rows.filter(x=>x[0]==='单季'&&x[1]===r[1]&&x[2].startsWith('2026'));
    return ['归母净利润','营业收入','经营现金流'].every(k=>Math.abs(q.reduce((s,x)=>s+val(x,k),0)-val(r,k))<.00001)&&val(r,'总资产')===val(q.at(-1),'总资产');
  }),'05 单季流量还原累计、资产不差分');
  for(let i=0;i<4;i++){
    switchTo(root,'.freq',i);
    const select=root.querySelector('select');
    select.value=i?'2024Q2':'2024Q4';select.onchange();
    ok(blocks.every(p=>p.querySelector('.date').textContent===(i?'2024Q2':'2024')),'05 联动报告期 '+f.modes[i]);
  }
  switchTo(root,'.freq',1);switchTo(root,'.firms',2);
  ok(blocks.every(p=>p.querySelector('.matrix').innerHTML.includes('中国核电')&&!p.querySelector('.matrix').innerHTML.includes('长江电力')),'05 四模块公司联动');
  switchTo(root,'.firms',0);
  for(const block of blocks){
    ok(block.querySelector('.switch').querySelectorAll('button').every(btn=>{
      btn.onclick();
      return block.querySelectorAll('svg').every(svg=>svg.innerHTML&&!/NaN|Infinity|undefined/.test(svg.innerHTML));
    }),'05 图表切换 '+block.id);
    switchTo(block,'.switch',0);
  }
}
{
  const f=DIMS[4].finance,panels=byId.p_d5.querySelectorAll('.finMarket');
  ok(f.market.length===4&&f.market.every(x=>x.months.length===132&&x.annual.length===10),'05 分红与估值四家公司全期间覆盖');
  ok(f.market.every(x=>x.months.every(r=>!r[1]||Math.abs(r[2]*r[3]-r[4])<.00001&&Math.abs(r[5]*100/r[2]-r[6])<.00001)),'05 总市值与股息率逐月复算');
  ok(f.market.every(x=>x.months.every((r,i)=>[36,60,120].every((n,j)=>[6,7,8,10].every((col,k)=>{
    const history=x.months.slice(Math.max(0,i+1-n),i+1).map(t=>t[col]).filter(v=>v!=null);
    const p=r[11+j*4+k];
    if(i+1<n||history.length<n*.75||r[col]==null)return p==null;
    return Math.abs(p-100*history.filter(v=>v<=r[col]).length/history.length)<.0001;
  })))),'05 历史分位无未来月份，缺失样本剔除');
  ok(f.market.every((x,j)=>Math.abs(x.annual.at(-1)[1]-[1,.18,.241,.22][j])<.00001),'05 2025 年度每股派息含中期');
  for(const i of [0,2,1])switchTo(byId.market05,'.switch',i);
  const end=byId.market05.querySelector('select');
  end.value='2017-08';end.onchange();
  ok(panels.every(p=>p.querySelector('.date').textContent==='2017-08'),'05 估值日期联动与停牌月');
  end.value='2026-12';end.onchange();
  switchTo(byId.finance,'.firms',1);
  ok(panels.every(p=>p.querySelector('.matrix').innerHTML.includes('长江电力')&&!p.querySelector('.matrix').innerHTML.includes('中国核电')),'05 分红估值同步公司选择');
  switchTo(byId.finance,'.firms',0);
  for(const panel of panels){
    ok(panel.querySelector('.switch').querySelectorAll('button').every(b=>{
      b.onclick();return panel.querySelectorAll('svg').every(s=>s.innerHTML&&!/NaN|undefined|Infinity/.test(s.innerHTML));
    }),'05 模式切换 '+panel.id);
    switchTo(panel,'.switch',0);
  }
}
const balanceRoot=byId.balance;
const [years01A,months01A,ytd01A]=global.window.ELEC_DATA.balance;
const approx01A=(a,b)=>Math.abs(a-b)<1e-6;
ok(h1.indexOf('id="balance"')>=0&&h1.indexOf('id="balance"')<h1.indexOf('id="demand"'),'平衡分析位于 01 首位');
ok(years01A[0].dGen===null&&years01A.at(-1).space===-471.1&&years01A.at(-1).published===-232&&years01A.at(-1).dHours===-253,'年度基期与两种利用小时变化');
ok(months01A[0].use===16546&&months01A[0].prevUse===15564&&months01A[0].label.endsWith('01~02'),'合并 1–2 月及同期');
ok(ytd01A[1].hours===1003&&ytd01A[1].published===-33&&ytd01A.at(-1).hours===null,'仅季末累计列示公布值');
for(const [f,batch] of [years01A,months01A,ytd01A].entries()){
  const changes=batch.filter(r=>r.dGen!=null);
  ok(changes.every(r=>approx01A(r.dUse+r.dAdjust,r.dGen)&&approx01A(r.dHydro+r.dNuclear+r.ws+r.dGap+r.space,r.dGen)&&
    approx01A(r.space,r.dThermal)&&r.check===0&&approx01A(r.est,r.thermal*100/r.mean)&&
    (r.dGen>0?approx01A(r.cleanRate,r.clean/r.dGen):r.cleanRate==null)), '发用、分电源、覆盖率、小时核对 '+f);
  switchTo(balanceRoot,'.frequency',f);
  for(const m of [0,1,2,3]){
    switchTo(balanceRoot,'.metrics',m);
    switchTo(balanceRoot,'.dates',0);
    const badge=balanceRoot.querySelectorAll('.date');
    ok(badge[0].textContent===badge[1].textContent&&balanceRoot.querySelectorAll('svg').length===(m===0?1:2),'平衡模块联动 '+[f,m]);
    switchTo(balanceRoot,'.dates',0);
    if(m===1)ok(balanceRoot.querySelector('svg').querySelectorAll('rect').length===7,'瀑布图七步 '+f);
    if(m===3){
      switchTo(balanceRoot,'.thermalMode',1);
      ok(balanceRoot.querySelector('article').querySelector('.legend').innerHTML.includes('上年同期'),'火电本期与上期 '+f);
      switchTo(balanceRoot,'.thermalMode',0);
    }
  }
}
ok(ytd01A.every((r,i)=>['gen','thermal','dThermal','dGen'].every(k=>approx01A(r[k],months01A.slice(0,i+1).reduce((x,y)=>x+y[k],0)))),'发电累计量与单月合计一致');
ok(ytd01A.at(-1).use===98162&&ytd01A.at(-1).prevUse===94602&&ytd01A.at(-1).dUse===3560,'累计用电采用能源局公告和官方同期值');
ok(ytd01A.every((r,i)=>!cumMarket[i]||cumMarket[i].use===r.use),'01A 与 02 交易分母同期间一致');
switchTo(balanceRoot,'.frequency',0);
switchTo(balanceRoot,'.metrics',1);
/* P1: compare the embedded JS with Excel and exercise the actual scenario UI. */
const scenarioData=global.window.ELEC_DATA.forecast;
const runPower=new Function(html.slice(html.indexOf('function simulatePower('),html.indexOf('function mountScenarios('))+';return simulatePower;')();
const scenarioPaths=scenarioData.cases.map(d=>runPower(scenarioData,d,scenarioData.heat));
const equalPower=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-6;
ok(scenarioData.history.length===13&&scenarioData.history[0][0]===2016&&scenarioData.history.at(-1)[0]==='2026E','煤气电历史、同期及估算基期齐全');
ok(scenarioData.history.every(r=>equalPower(r[8],r[1]+r[2]+r[9])&&equalPower(r[12],r[1]*r[10]/100)),'历史火电分解及标准煤单位换算');
ok(scenarioPaths[scenarioData.selected].every((r,j)=>Object.keys(r).every(k=>equalPower(r[k],scenarioData.active[j][k]))),'前端与 Excel 所选情景 3 年各项指标逐项一致');
const cachedScenarios=process.env.BALANCE_QA?JSON.parse(fs.readFileSync(process.env.BALANCE_QA+'/cases.json','utf8')):null;
scenarioPaths.forEach((path,i)=>{
  ok(path.every(r=>equalPower(r.gen+r.spill,r.waterGen+r.atomGen+r.wind+r.solar+r.thermal)&&
    equalPower(r.thermal,r.coal+r.gas+r.other)&&equalPower(r.fuel,r.std*scenarioData.standard/scenarioData.heat)),'三年预测电量和煤量对平 '+i);
  if(cachedScenarios){
    const [gen,coal]=cachedScenarios[i];
    const keys=['use','gen','waterGen','atomGen','windCap','wind','solarCap','solar','thermal','gas','other','coal','spill','cap','hours',null,null,'deltaThermal'];
    ok(path.every((r,j)=>keys.every((k,t)=>!k||equalPower(r[k],gen[t][j]))&&
      ['coal','burn','std',null,null,'fuel','delta','deltaCoal','gas','thermal','hours','use','spill'].every((k,t)=>!k||equalPower(r[k],coal[t][j]))),'Excel 三年缓存逐项对照 '+i);
  }
});
const extremePower=runPower(scenarioData,scenarioData.cases[0].map(r=>({...r,load:-5,windAdd:250,windH:2600,solarH:1500,solarAdd:450,water:15,atom:20})),5500);
ok(extremePower.at(-1).coal===0&&extremePower.at(-1).spill>0,'供给过剩时展示待压减量，煤电非负');
switchTo(balanceRoot,'.metrics',4);
const planRoot=balanceRoot.querySelector('.plan');
const firstResults=planRoot.querySelector('.results').innerHTML;
switchTo(planRoot,'.cases',1);switchTo(planRoot,'.planYears',2);
const powerControl=planRoot.querySelector('.drivers').querySelector('input');
powerControl.value='9';powerControl.oninput();
ok(planRoot.querySelector('.results').innerHTML!==firstResults,'分情景和分年参数联动');
planRoot.querySelector('.restore').onclick();
ok(planRoot.querySelector('.results').innerHTML===firstResults,'参数恢复');
switchTo(balanceRoot,'.metrics',1);
ok(planRoot.hidden&&!balanceRoot.querySelector('.historyBalance').hidden,'从情景返回历史');

const countIn=(panel,selector)=>panel.querySelectorAll('svg').map(svg=>svg.querySelectorAll(selector).length).join(',');
ok([demand,sectorsPanel,emerging].every(panel=>panel.querySelectorAll('article').length===2),'三组用电模块各有年度和月度视图');
ok(countIn(demand,'circle')==='20,20' && demand.querySelectorAll('svg')[1].innerHTML.includes('1–2月均'),'十年及十个月度观测，1–2 月只显示一次');
ok(demand.querySelector('tbody').innerHTML.includes('65,644') && demand.querySelector('tbody').innerHTML.includes('103,682'),'年度工业及全社会用电量按亿千瓦时展示');
switchTo(demand,'.pair',3);
ok(countIn(demand,'polyline')==='1,1','工业占比单线');
switchTo(demand,'.pair',0);
ok(countIn(sectorsPanel,'rect')==='41,41','四类需求堆叠');
switchTo(sectorsPanel,'.metrics',2);
ok(countIn(sectorsPanel,'circle')==='40,40','四类需求同比完整');
switchTo(sectorsPanel,'.metrics',3);
ok(sectorsPanel.querySelectorAll('tbody')[1].innerHTML.includes('+67'),'11月居民增量');
switchTo(sectorsPanel,'.sector',2);
ok(countIn(sectorsPanel,'polyline')==='2,2'&&sectorsPanel.querySelector('tbody').innerHTML.includes('工业'),'第二产业与工业对比');
switchTo(sectorsPanel,'.sector',0);
switchTo(sectorsPanel,'.metrics',0);
ok(countIn(emerging,'circle')==='6,20'&&emerging.querySelector('.summary').textContent.includes('留空'),'互联网缺值不补零，不出不完整合计');
ok(emerging.querySelectorAll('.summary')[1].textContent.includes('28.7%'),'两项对全社会增量的估算贡献率');
/* 源文件增速列已由小数改为百分数（×100，保留 1 位）；2016 工业增速已补录 */
const rateOf = (nm, i) => {
  const c = DIMS[0].charts.find(x => x.name === nm);
  const ser = c && c.series.find(x => /增速/.test(x.name));
  return ser ? ser.pts[i] : null;
};
ok(rateOf("工业用电量", 0) === 2.9, `工业用电量 2016 增速 = ${rateOf("工业用电量", 0)}%（源文件补录并×100）`);
ok(rateOf("工业用电量（月度·亿kWh）", 0) === 6.4, `工业用电量月度 2026-01 = ${rateOf("工业用电量（月度·亿kWh）", 0)}%`);
ok(rateOf("全口径发电装机（月度·GW）", 0) === 15.9, `装机月度 2026-02 = ${rateOf("全口径发电装机（月度·GW）", 0)}%`);
ok(rateOf("规上工业发电量（月度·亿kWh）", 9) === -2.1, `发电量月度 2026-10 = ${rateOf("规上工业发电量（月度·亿kWh）", 9)}%（负值保留）`);
/* 年度卡新增的同比增速：已取整到 1 位且走右轴 */
const rateAxis = nm => {
  const c = DIMS[0].charts.find(x => x.name === nm);
  const ser = c && c.series.find(x => /增速/.test(x.name));
  return ser ? ser.axis : null;
};
ok(rateOf("全口径发电装机", 9) === 16.1, `装机年度 2025 增速 = ${rateOf("全口径发电装机", 9)}%（源表新增）`);
ok(rateOf("全口径发电量", 9) === 4.8, `发电量年度 2025 增速 = ${rateOf("全口径发电量", 9)}%（源表新增）`);
ok(rateAxis("全口径发电装机") === "right" && rateAxis("全口径发电量") === "right",
  "两张年度卡的同比增速均走右轴（副轴元数据生效）");



const peakChart=DIMS[0].charts.find(c=>c.name==='最大负荷及增速'), peakRoot=byId['peak-load'];
const [su,wi,yr]=peakChart.series;
ok(peakChart.labels[0]==='2016'&&su.rates[0]===7.678&&su.pts.at(-1)===15.57&&su.rates.at(-1)===3.2493,'夏峰基期及最新同比');
ok(wi.pts.at(-1)===14.53&&wi.rates.at(-1)==null&&peakChart.winter.at(-1)==='2026/27'&&peakChart.winterStatus.at(-1)==='阶段峰值','跨年冬峰与阶段值');
ok(wi.pts[8]==null&&wi.rates[9]==null&&wi.rates[7]===16.0483&&yr.pts[7]===13.45,'不跨缺年计算，区分夏峰和年峰');
ok(peakRoot.querySelectorAll('circle').length===12,'同比只画可核实点');
switchTo(peakRoot,'.metrics',1);
ok(peakRoot.querySelectorAll('svg')[1].querySelectorAll('rect').length===5,'自然年同比仅四期');
for(const i of [2,3]){
  switchTo(peakRoot,'.metrics',i);
  for(const j of [0,1]){
    switchTo(peakRoot,'.basis',j);
    for(const k of i===3?[0,1,2,3]:[0]){
      switchTo(peakRoot,'.fuels',k);
      ok(peakRoot.querySelectorAll('circle').length===(j?8:20),'比较共同年度 '+[i,j,k]);
    }
  }
}
switchTo(peakRoot,'.metrics',4);
ok(peakRoot.querySelectorAll('circle').length===5&&peakChart.gap.at(-1)===1.04,'冬夏比及差额');
const electr=byId.electrification,rateChart=DIMS[2].charts.find(c=>c.name==='终端用能电气化率');
ok(electr.querySelectorAll('circle').length===30&&rateChart.pts.at(-1)===29.5,'03 供需对照共十年');
switchTo(electr,'.metrics',1);
ok(electr.querySelectorAll('circle').length===10&&rateChart.reported.at(-1)===1.4&&rateChart.change.at(-1)===0.7,'电气化历史与报告提升分列');

/* 年度｜月度 已拆为独立卡：维度① 9 张年度 + 9 张月度，无切换按钮 */
const toggleCards = (h1.match(/data-toggle="1"/g) || []).length;
ok(toggleCards === 0, `维度① 无切换卡（已全拆为独立卡，实际 ${toggleCards}）`);
ok(!/data-v="(annual|monthly)"/.test(h1), "维度① 无年度/月度切换按钮");
const D1_MONTHLY = {
  "全社会用电量": 11, "分产业用电量": 11, "工业用电量": 11, "互联网与充换电": 11,
  "全口径发电装机": 10, "分类型发电装机": 10,
  "全国发电设备平均利用小时": 10
};
/* 数据层：7 张年度卡各自挂有 .monthly
 *  - 用电量 11 点 2026-01→11
 *  - 发电装机 10 点 2026-02→11（截至月底存量快照）
 *  - 利用小时 10 点 2026-02→11（累计值） */
const d1byName = {};
DIMS[0].charts.forEach(c => { d1byName[c.name] = c; });
Object.keys(D1_MONTHLY).forEach(nm => {
  ok(DIMS[0].charts.some(c => c.name.indexOf(nm + "（月度") === 0) && (/用电量|充换电|发电装机|利用小时/.test(nm) || h1.includes(">" + nm + "（月度·")),
    `维度① 月度数据存在：${nm}（月度）`);
});
Object.keys(D1_MONTHLY).forEach(nm => {
  const mo = d1byName[nm] && d1byName[nm].monthly;
  ok(!!mo, `${nm} 年度卡挂有 .monthly 数据集`);
  if(mo){
    const n = (mo.labels || []).length;
    ok(n === D1_MONTHLY[nm] && String(mo.labels[0]).startsWith("2026"),
       `${nm}.monthly 月度轴 = ${n} 点（起 ${mo.labels[0]}，期望 ${D1_MONTHLY[nm]}）`);
  }
});

tabsEl._h.click({target:btns.find(b=>b.getAttribute('data-d')==='2')});
{
  const sim=byId.impact,get=cls=>sim.querySelector('.'+cls);
  const tab=i=>get('groups').querySelectorAll('button')[i].onclick();
  const edit=(label,v)=>{
    const c=get('parameters').querySelectorAll('input').find(x=>x.getAttribute('aria-label')==='模拟'+label);
    c.value=String(v);c.oninput();
  };
  const result=()=>get('impact-table').innerHTML;
  const row=label=>result().split('<tr>').find(x=>x.startsWith('<td>'+label+'</td>'));
  const value=label=>Number(row(label).split('<td>')[4].split('<')[0].replace(/,/g,''));
  get('equal').onclick();
  ok(get('impact-kpis').innerHTML.includes('净利润变动<strong>0.00</strong>'),'02A 同参数净利润差额为零');
  tab(1);edit('风电机制电量占比',0);edit('风电机制价',999);
  ok(value('风电差价结算')===0,'02A 机制电量为零不产生补贴');
  edit('风电机制电量占比',100);edit('光伏机制电量占比',100);edit('风电结算参考价',1000);
  ok(value('风电差价结算')<0&&value('绿证收入')===0,'02A 反向差价结算且绿证不重复计入');
  tab(2);edit('发电配额基准',0);edit('履约缺口率上限',20);
  ok(Math.abs(value('补购配额')-.2*value('核查排放'))<.0001,'02A 履约缺口率上限');
  tab(3);edit('其他年度成本',10000000);
  ok(value('税前利润')<0&&value('所得税费用')===0,'02A 亏损不确认所得税抵减');
  edit('总股本',0);
  ok(!result()&&get('impact-kpis').innerHTML.includes('总股本'),'02A 非法输入隐藏结果');
  get('restore').onclick();tab(0);
  const coal=policy.煤电容量电价,renew=policy.新能源机制电价,quota=policy.碳配额基准;
  ok(['rules','coal-rate','renew-rate','quota'].every(id=>byId[id].querySelector('table')),'02 四个政策模块已渲染');
  ok(policy.核心政策跟踪库.every((r,i,a)=>r.url.startsWith('https://')&&(!i||r.date<=a[i-1].date)),'政策原文与发布月倒序');
  ok(new Set(coal.map(r=>r.area)).size===33&&coal.every(r=>r.floor===r.fixed*r.minimum&&
     (r.price==null?r.kind==='待核'&&r.ratio==null:Math.abs(r.ratio-r.price/r.fixed)<1e-6)),'33 个电网，地方标准和政策下限分列');
  ok(new Set(renew.map(r=>r.area)).size===33&&renew.every(r=>r.url&&r.price!==0),'新能源项目覆盖与缺失值');
  ok(renew.every(r=>(r.low==null||r.price>=r.low)&&(r.high==null||r.price<=r.high)),'已列竞价上下限与结果一致');
  const pick=(id,n,val)=>{const s=byId[id].querySelectorAll('select')[n];s.value=val;s.onchange()};
  pick('renew-rate',0,'山东');pick('renew-rate',2,'2026');
  const html=byId['renew-rate'].querySelector('.ledger').innerHTML;
  ok(html.includes('0.31')&&html.includes('0.261')&&!html.includes('0.225'),'山东增量按竞价批次筛选');
  ok([2025,2026].every(y=>quota.filter(r=>r.year===y).length===4),'发电行业四类机组分年基准');
  const input=byId.quota.querySelectorAll('input')[2];
  input.value='110';input.oninput();
  ok(byId.quota.querySelector('.brief').innerHTML.includes('<b>22</b>'),'单机示例单位缺口率上限');
  pick('quota',1,'Ⅳ 燃气');
  ok(byId.quota.querySelector('.brief').innerHTML.endsWith('<b>0</b></span>'),'燃气机组缺口豁免');
  for(const id of ['renew-rate','quota'])byId[id].querySelector('button').onclick();
}
ok(cumMarket.at(-1).trade===64971&&cumMarket.at(-1).tradeGap===141&&cumMarket.at(-1).greenGap===-5,'02 累计使用公告并保留修订差额');
ok(policy.电力交易月度.length===9&&policy.电力交易月度[0].trade===11925,'02 1–2月合并');
ok(carbonMonth.every(r=>Math.abs(r.yuan/r.tons-r.price)<1e-6)&&policy.碳市场累计.at(-1).tons===231549487,'碳市场均价和累计量');
ok(policy.绿证月度.at(-1).p26===5.92&&policy.绿证月度[0].p26===null,'绿证价格生产年和缺失');
for(const key of ['market','carbon','green']){
 const panel=byId[key];
 for(const [i,b] of panel.querySelector('.metrics').querySelectorAll('button').entries()){
  b.onclick();
  for(const period of panel.querySelector('.frequency').querySelectorAll('button')){
   if(period.hidden)continue;
   period.onclick();
   const charts=panel.querySelectorAll('svg');
   charts[0].onkeydown({key:'ArrowLeft',preventDefault(){}});
   const labels=panel.querySelectorAll('.date').map(x=>x.textContent);
   ok(labels[0]===labels[1]&&charts.every(c=>!(/NaN|undefined/.test(c.innerHTML))&&c.querySelectorAll('circle').length+c.querySelectorAll('rect').length>1),key+' '+i+' '+labels[0]);
  }
 }
}
{
  const t=DIMS[2].transition;
  const project=new Function(html.slice(html.indexOf('function projectTransition('),html.indexOf('const outlookNames='))+';return projectTransition;')();
  const model=t.outlook, paths=model.cases.map(c=>project(model,c));
  ok(model.results.every((r,j)=>Object.keys(r).every(k=>approx01A(r[k],paths[model.selected][j][k]))),'03A 看板与 Excel 逐项一致');
  ok(paths.flat().every(r=>Math.abs(r.check)<1e-6&&r.coal>=0&&r.windLoss>=-1e-6&&r.solarLoss>=-1e-6&&
    approx01A(r.fuel+r.saved,r.fixed*r.burn*model.base.standard/model.base.heat/100)&&approx01A(r.mt*10000,r.gen*r.intensity)),
    '03A 三情景电量、煤量与排放闭合');
  const stress=model.cases[0].map(d=>({...d,load:-5,windAdd:250,solarAdd:450,windH:2600,solarH:1500,windRate:100,solarRate:100}));
  const high=project(model,stress).at(-1);
  ok(high.scale<100&&high.coal<1e-6&&Math.abs(high.check)<1e-6,'03A 风光过剩按比例下调');
  ok(project(model,stress.map(d=>({...d,windRate:0,solarRate:0}))).every(r=>r.wind===0&&r.solar===0&&r.saved<0&&r.cut<0),'03A 零消纳与反向替代');
  const sim=byId.outlook;
  for(const [j,btn] of sim.querySelector('.years').querySelectorAll('button').entries()){
    btn.onclick();
    const summary=sim.querySelector('.headline'),before=summary.innerHTML;
    const input=sim.querySelector('input[name="windRate"]');
    input.value='0';input.oninput();
    ok(before!==summary.innerHTML&&summary.innerHTML.includes(String(2027+j)),'03A 调整 '+(2027+j)+' 年消纳率');
    sim.querySelector('.restore').onclick();
    ok(summary.innerHTML===before,'03A 恢复情景默认值');
  }
  const detail=t.detail,regional=detail.分省风光消纳;
  ok(regional.length===132&&regional.every(r=>{
    const ref=regional.find(x=>x[0]===r[0]&&x[1]==='全国');
    return [2,3].every(j=>r[j]>0&&r[j]<=100&&approx01A(r[j]-ref[j],r[j+2]));
  }),'03 分区对照同表全国值');
  ok(detail.风光替代与动力煤.every(r=>approx01A(r[11],(r[1]+r[2])*r[8]*r[7]/10000*7000/5500)),'03 煤耗与热值折算');
  ok(detail.电力碳排放.every(r=>approx01A(r[4],r[3]/r[2]*1000)),'03 碳强度加权复算');
  for(const id of ['absorption','storage','displacement','emissions','sector-rates']){
    const root=byId[id];
    ok(root.querySelectorAll('button').every(b=>{
      b.onclick();
      return root.querySelectorAll('svg').every(x=>x.innerHTML&&!/NaN|undefined|Infinity/.test(x.innerHTML));
    }),'03 全模式切换 '+id);
  }
  const areaPanel=byId.absorption,picker=areaPanel.querySelector('select');
  picker.value='青海';picker.onchange();
  ok(areaPanel.querySelector('table').innerHTML.includes('青海')&&areaPanel.querySelector('.summary').textContent.includes('76.8%'),'03 分省选取与明细');
  const slider=byId.displacement.querySelector('input');
  slider.value=0;slider.oninput();
  ok(byId.displacement.querySelector('.summary').textContent.includes('折合 0 万吨'),'03 零替代情景');
  ok(t.年度.length===10&&t.月度.length===11&&t.累计.length===11,'03 年度及月度覆盖');
  ok(t.年度.at(-1).sources.非化石.gen===42.2&&t.年度.at(-1).sources.非化石.gap===19.5,'年度正式口径与份额差距');
  ok(Math.abs(t.年度[4].sources.风光.cap-24.31)<.01,'2020 风光装机占比');
  ok(t.月度[0].sources.风光.add==null&&Math.abs(t.月度[1].sources.风光.add-42.74)<.001,'1–2 月净增合并');
  ok(t.累计.every((row,i)=>Math.abs(row.output-t.月度.slice(0,i+1).reduce((sum,r)=>sum+r.output,0))<.01),'03 累计按月加总');
  ok(t.累计.every(r=>Math.abs(r.sources.非化石.gen-r.sources.非化石.kwh/r.output*100)<.0001),'非化石累计占比按电量加权');
  for(const id of ['transition-cap','transition-gen']){
    const panel=byId[id];let count=0;
    for(const freq of panel.querySelector('.frequency').querySelectorAll('button')){
      freq.onclick();
      for(const mode of panel.querySelector('.metrics').querySelectorAll('button')){
        mode.onclick();
        for(const fuel of panel.querySelector('.fuels').querySelectorAll('button')){
          fuel.onclick();
          const plots=panel.querySelectorAll('svg');
          if(plots.length===2&&plots.every(p=>p.innerHTML&&!/NaN|Infinity|undefined/.test(p.innerHTML)))count++;
        }
      }
    }
    ok(count===120,id+' 120 种视图组合');
  }
}

/* 装机：基期留在底表，期末存量、公布同比与净增分列。 */
const capPanel=byId.capacity, capTotal=d1byName['全口径发电装机'], capTypes=d1byName['分类型发电装机'];
const capMode=i=>switchTo(capPanel,'.metrics',i);
const capFuel=i=>switchTo(capPanel,'.fuels',i);
const capPlot=m=>capPanel.querySelectorAll('svg')[m];
const capTable=m=>capPanel.querySelectorAll('tbody')[m].innerHTML;
ok(capTotal.labels[0]==='2016' && capTotal.series[0].net[0]===137.47,'2016年净增采用2015年末基数');
ok(capTotal.monthly.series[0].net[0]===56.69 && capTotal.monthly.series[0].net[8]===28.79,'年初两月合计与10月单月净增');
ok(capTypes.series.find(s=>s.name==='太阳能').pts[6]===392.61,'2022年末太阳能按统计公报校准');
for(const c of [capTypes,capTypes.monthly]){
  ok(c.series.length===5 && c.series.every(s=>s.net.every(Number.isFinite)&&s.rates.every(Number.isFinite)),'五类装机增速与净增完整');
}
ok(countIn(capPanel,'polyline')==='1,1' && countIn(capPanel,'rect')==='61,61','默认视图为五类装机与差额堆叠、全国同比单线');
ok(capTable(0).includes('3,891.34') && capTable(1).includes('4,203.22'),'全国装机末值保留两位小数精度');
capMode(1);
ok(capPlot(0).innerHTML.includes('100%'),'装机占比');
capMode(2);
ok(countIn(capPanel,'polyline')==='6,6','五类电源同比与全国同比');
capMode(3);
ok(capPlot(1).innerHTML.includes('1–2月')&&capTable(1).includes('42.29'),'净增年初合并，11月净增');
capMode(4);
ok(capPlot(1).innerHTML.includes('占全国净增装机')&&capTable(1).includes('43.3%'),'增量贡献按全国净增计算');
capFuel(6);
ok(capTable(1).includes('2,066.97')&&capTable(1).includes('49.18%')&&capTable(1).includes('17.2%'),'风光容量、占比及同期合并同比');
capMode(0);
ok(countIn(capPanel,'polyline')==='2,2','风光合计与全国增速对比');
capFuel(1);
ok(capTable(0).includes('1,539.04')&&capTable(1).includes('1,608.29'),'火电单独选择');
capFuel(0);
ok(capTable(0).includes("1,201.73"), "年度太阳能装机量展示在合并模块中");

/* 发电量：全口径=总发电量单序列；分类型=火/水/核/风/光 五序列 */
const segGen = comparison.querySelector('svg').innerHTML;
console.log("");
ok(comparison.querySelector("tbody").innerHTML.includes("105,752.5"), "年度对比保留全口径原始精度");
const mixPanel=byId['power-mix'];
const mixPlots=()=>mixPanel.querySelectorAll("svg");
const choose=(group,index)=>mixPanel.querySelector(group).querySelectorAll('button')[index].onclick();
ok(mixPlots().length===2 && mixPlots().every((plot,i)=>plot.querySelectorAll("rect").length===[51,56][i]),"五种电源分期堆叠");
choose('.metrics',1);
ok(mixPlots().every(plot=>plot.innerHTML.includes("100%")),"占比图");
choose('.scope',1);choose('.metrics',2);
ok(mixPlots().every(plot=>plot.querySelectorAll('polyline').length===5),"规上工业同比五线");
choose('.metrics',3);
ok(mixPlots().every(plot=>plot.innerHTML.includes('同比增量')),"正负增量");
choose('.fuels',5);
ok(mixPlots().every(plot=>plot.querySelectorAll('polyline').length===2) && mixPanel.querySelector('tbody').innerHTML.includes("11,732.4"),"太阳能双口径对比");
choose('.fuels',0);
for(const chart of DIMS[0].charts.filter(c=>c.name.startsWith('分类型') && c.name.includes('发电量'))){
 ok(chart.series.length===5 && chart.series.every(s=>s.rates.every(Number.isFinite) && s.changes.slice(1).every(Number.isFinite)),chart.name+" 数据完整");
}
const genChart = DIMS[0].charts.find(c => c.name === "分类型发电量");
ok(!!genChart && genChart.chartType === "bar",
  `分类型发电量 chartType = ${genChart && genChart.chartType}（期望 bar，来自 xlsx 元数据）`);
const monthlyGen = d1byName["规上工业发电量（月度·亿kWh）"];
const monthlyTypes = d1byName["分类型规上工业发电量（月度·亿kWh）"];
ok(!genChart.monthly && !d1byName["全口径发电量"].monthly, "规上月报与全口径年报独立");
ok(monthlyTypes && monthlyTypes.chartType === "bar", "分类型规上工业发电量为分组柱状图");
ok(monthlyGen && monthlyGen.series[0].name === "规上工业发电量" &&
   monthlyGen.pts[0] + monthlyGen.pts[1] === 15718 && monthlyGen.pts[9] === 7939.7,
   "月报保留规上工业发电量及原始单位");
ok(monthlyGen.note.includes("按两月合计均摊") && comparison.querySelector("details"), "规上月度数据保留均摊信息，未误标全口径");
const allMo = d1byName["全口径发电量（月度·亿kWh）"];
const annualAbove = d1byName["规上工业发电量"];
ok(allMo && allMo.labels[0] === "2026-01" && allMo.pts[9] === 8654.4 &&
   allMo.series[1].pts[9] === 1.069 && allMo.caliber === "Ember 估算" && comparison.querySelectorAll("tbody")[1].innerHTML.includes("全口径（估算）"),
   "全口径月度数据保留估算来源及同源同比");
ok(annualAbove && annualAbove.labels[0] === "2016" && annualAbove.pts[0] === 59111 &&
   annualAbove.pts[9] === 97159 && annualAbove.series[1].pts[9] === 2.2, "规上年度数据使用官方可比增速");
for(const chart of [allMo, annualAbove]){
  ok(chart && chart.chartType === "combo" && chart.series.length === 2 &&
     chart.series[0].axis === "left" && chart.series[1].axis === "right" &&
     chart.series.every(s => s.pts.length === chart.labels.length && s.pts.every(Number.isFinite)),
     "发电量左轴柱形、同比右轴折线，匹配各自期间");
}
for (const c of [monthlyGen, monthlyTypes]) {
  ok(c && c.labels.length === 11 && c.labels[0] === "2026-01" && c.labels[10] === "2026-11",
     "规上发电量月度轴覆盖 2026 年 1—11 月");
}
ok(segGen.includes("2016") && segGen.includes("2025"), "全口径发电量 覆盖十年（2016–2025）");

const hoursPanel=byId.hours, hourMix=byId['hours-mix'];
const hourTable=(el,m)=>el.querySelectorAll('tbody')[m].innerHTML;
const hourPlots=el=>el.querySelectorAll('svg');
const annualHours=utilChart.series[0];
ok(annualHours.change[9]===-312&&annualHours.direct[9]===-323,'官方同比和相邻年报差值分别展示和储存');
ok(Math.abs(annualHours.factor[8]-3442/8784)<1e-7,'闰年按8784日历小时计算');
ok(utilHours.prior[8]===2620&&utilHours.original[8]===2619,'可比基期区别于上年发布值');
ok(hourTable(hoursPanel,0).includes('3,119')&&hourTable(hoursPanel,1).includes('2,633'),'全国利用小时双栏');
ok(countIn(hoursPanel,'polyline')==='0,2','年度柱图与累计同期双线');
switchTo(hoursPanel,'.periods',1);
ok(hourTable(hoursPanel,1).includes('227')&&hourTable(hoursPanel,1).includes('-10'),'11月估算按累计及累计同比各自差分');
ok(utilHours.period[0]===466&&hourPlots(hoursPanel)[1].innerHTML.includes('1–2月'),'合并1–2月，无虚构1月');
switchTo(hoursPanel,'.metrics',2);
ok(countIn(hoursPanel,'rect')==='11,11','全国同比正负柱');
switchTo(hoursPanel,'.metrics',0);switchTo(hoursPanel,'.periods',0);
const qUtil=d1byName['分电源发电设备平均利用小时（季度·h）'];
const annualMix=d1byName['分电源发电设备平均利用小时'];
ok(qUtil.series.length===8 && qUtil.labels.join()==='2025Q1,2025Q2,2025Q3,2025Q4,2026Q1,2026Q2,2026Q3','分电源含全国、煤电、气电及完整季度标识');
for(const s of qUtil.series){
 const yearly=annualMix.series.find(a=>a.name===s.name);
 ok(s.pts[3]===yearly.pts[9]&&s.period.slice(0,4).reduce((a,b)=>a+b)===s.pts[3],s.name+'季度累计与年报衔接');
 ok(s.pts[6]-s.change[6]===s.prior[6]&&Math.abs(s.pts[6]/6552-s.factor[6])<1e-7,s.name+'前三季度可比基期和容量因子');
}
ok(countIn(hourMix,'polyline')==='6,12','全国虚线与五类电源，跨年累计断线');
switchTo(hourMix,'.fuels',1);
ok(['煤电','气电','3,109','1,436'].every(v=>hourTable(hourMix,1).includes(v)),'火电下钻显示煤电与气电');
switchTo(hourMix,'.periods',1);
ok(hourTable(hourMix,1).includes('1,054')&&qUtil.series.find(s=>s.name==='气电').period[6]===null,'火电单季差分，气电基数缺失留空');
switchTo(hourMix,'.metrics',1);
ok(hourPlots(hourMix)[1].innerHTML.includes('同比增减'),'分电源同比变化');
switchTo(hourMix,'.metrics',2);
ok(hourPlots(hourMix)[0].innerHTML.includes('较全国平均'),'较全国差额');
switchTo(hourMix,'.metrics',3);
ok(hourPlots(hourMix)[1].innerHTML.includes('容量因子'),'容量因子');
for(const key of ['.metrics','.fuels','.periods'])switchTo(hourMix,key,0);

{
  const p=prices04,simulate=new Function(html.slice(html.indexOf('function coalEconomics('),html.indexOf('const priceSections='))+';return coalEconomics;')();
  const d=Object.fromEntries(p.drivers.map(r=>[r[0],r[3]])),z=simulate(d);
  ok(Object.values(z).every((v,i)=>v===null?p.result[i]==='无唯一解':approx01A(v,p.result[i])),'04 盈利与平衡点逐项复核 Excel');
  ok(approx01A(z.annual,z.margin*z.sold/10000+z.annualCap-d.fixed),'04 年度利润分解');
  ok(approx01A(simulate({...d,price:z.tariff}).unit,0),'04 平衡电价验证');
  ok(simulate({...d,bench:d.co2,factor:1}).carbon===0,'04 配额足够时履约费用为零');
  ok(approx01A(simulate({...d,bench:0}).need,d.mw*d.hours*d.co2*d.limit/100),'04 履约缺口上限');
  ok(simulate({...d,paid:0}).annualCap===0,'04 容量兑现率为零');
  ok(approx01A(simulate({...d,share:100}).mix,d.term)&&simulate({...d,share:0}).mix===d.spot,'04 全长协与全现货');
  ok(p.annual.length===10&&p.annual[0][0]==='2016'&&p.annual.at(-1)[0]==='2025','04 年度序列');
  ok(p.months.length===24&&p.months.slice(12).every((r,i)=>r[0].slice(5)===p.months[i][0].slice(5)&&[9,10,11].every((j,k)=>approx01A(r[j],r[[2,3,5][k]]-p.months[i][[2,3,5][k]]))),'04 煤价电价同期差');
  ok(p.burn.length===20&&p.burn.slice(10).every((r,i)=>approx01A(r[4],r[1]-p.burn[i][1])),'04 供电煤耗累计基期');
  ok(p.company.every(r=>approx01A(r[1]-r[2],r[4]))&&approx01A(p.company.at(-1)[4],119.5),'04 华润燃煤企业价差');
  ok(approx01A(p.carbon.at(-1)[4],policy.碳市场累计.at(-1).price),'04 取 02 成交加权碳价');
  const project=new Function(html.slice(html.indexOf('function economics('),html.indexOf('const projects=data.plants'))+';return economics;')();
  ok(p.plants.length===6&&p.plants.every((r,i)=>project(r).slice(1,12).every((x,j)=>
    x==null?typeof p.returns[i][j+1]==='string':approx01A(x,p.returns[i][j+1]))),'04 六类电源经营利润、LCOE、平衡价、NPV、IRR及回收期复核工作簿');
  ok(p.plants.every(r=>{const x=r.slice();x[6]=project(x)[7];return approx01A(project(x)[9],0)}),'04 达到平衡电价时 NPV 为零');
  const stress=p.plants[0].slice();stress[3]=0;stress[6]=-1000;
  ok(project(stress)[5]===stress[2]&&project(stress)[10]===null&&project(stress)[11]===null,'04 零折现与持续亏损');
  ok(p.captures.length===16&&p.captures.every(r=>[3,4].every(j=>approx01A(r[j]/r[2]*100,r[j+4]))),'04 同周同价区捕获率代理');
  const sd=p.settlements.filter(r=>r[0].startsWith('2026-'));
  ok(sd.length===10&&sd.every(r=>[1,2].every(j=>r[3]==null?r[j+5]==null:approx01A(r[j]/r[3]*100,r[j+5]))),'04 山东月度风光捕获率与缺项');
  ok(p.segments.every(r=>approx01A((r[3]-r[4])*1000/r[2],r[7])),'04 风光单位毛利');
  ok(p.contracts.every(r=>r[3]===p.regions.find(t=>t[0]===r[0])[1]&&approx01A(r[4],r[2]-r[3])),'04 月度交易与本地基准匹配');
  const day=p.profiles.slice(0,24);
  ok([2,3].every(j=>approx01A(day.reduce((v,r)=>v+r[1]*r[j],0)/day.reduce((v,r)=>v+r[j],0),p.profiles[25][j])),'04 风光捕获价按逐时电量加权');
  ok(p.firms.length===9&&p.firms.every(r=>r[2]>0&&r[7]&&r[8])&&p.regions.every(r=>r[1]>0&&(r[3]==null||approx01A(r[10],r[3]-r[2]))),'04 企业样本与分省年度交易价差');
  const pf=p.forecast,projectYears=new Function(html.slice(html.indexOf('function projectForecast('),html.indexOf('const priceSections='))+';return projectForecast;')();
  const predictions=projectYears(pf,pf.params);
  ok(predictions.length===54&&predictions.every((r,i)=>r.every((v,j)=>j<3?v===pf.results[i][j]:v==null?pf.results[i][j]==='—':approx01A(v,pf.results[i][j]))),'04A 54 组预测逐列对平 Excel');
  const alt=pf.params.map(r=>r.slice());alt[0][3]+=1;
  const revised=projectYears(pf,alt);
  ok(revised.slice(0,3).every((r,i)=>r[18]>predictions[i][18])&&revised.slice(3).every((r,i)=>r[18]===predictions[i+3][18]),'04A 合约价跨年传导，电源和情景相互独立');
  ok(predictions.every(r=>approx01A(r[7]-r[19],r[16])&&approx01A(r[18],r[16]*r[4]/100)),'04A 平衡价和每 GW 年利润校验');
  for(const id of ['coal-margin','power-prices','coal-cost','regional-prices','listed-power','capture-price','project-return','price-forecast']){
    const root=byId[id],buttons=root.querySelector('.switch').querySelectorAll('button');
    ok(buttons.every(b=>{
      b.onclick();
      return root.querySelectorAll('svg').every(x=>x.innerHTML&&!/NaN|Infinity|undefined/.test(x.innerHTML));
    }),'04 模式切换 '+id);
    buttons[0].onclick();
  }
  const panel=byId['coal-margin'],input=panel.querySelector('input[name="share"]');
  const start=panel.querySelector('.priceTop').innerHTML;
  input.value='0';input.oninput();
  ok(byId['coal-cost'].querySelector('input[name="share"]').value==0,'04 采购参数联动');
  panel.querySelector('.clear').onclick();
  ok(panel.querySelector('.priceTop').innerHTML===start,'04 恢复工作簿假设');
}

/* 拆卡结构：年度与月度/季度为两张独立卡，不再有切换按钮与 CHART_INDEX 按名查找路径 */
tabsEl._h.click({ target: btns.find(b => b.getAttribute("data-d") === "1") });
ok(!/data-toggle="1"/.test(byId["p_d1"]._html), "dim1 已无切换卡（全部拆为独立卡）");
ok(DIMS[0].charts.length === 25, `dim1 底表序列组数 = ${DIMS[0].charts.length}`);
ok(!/data-name=/.test(byId["p_d1"]._html), "卡片不再带 data-name（无按名切换需求）");

/* 地图 tab（06 电力地理分布 · 静态中国底图 SVG，离线零依赖） */
const mapBtn = btns.find(b => b.getAttribute("data-d") === "map");
ok(!!mapBtn, "存在地图 tab（data-d=map）");
ok(!!byId["p_dmap"], "存在地图面板 p_dmap");
if(mapBtn){
  tabsEl._h.click({ target: mapBtn });

  const {units,periods,provinces,sites,corridors}=window.ELEC_GEO;
  const area=byId.regions,charts=byId.compare06,assets=byId.assets06,plants=byId.units06;
  ok(area&&charts&&assets&&plants&&byId.transfer06&&byId.reserve06,'06 六个专题挂载');
  ok(provinces.length===31&&Object.values(periods).every(rows=>rows.length===31&&rows.every(r=>Number.isFinite(r[0]))),'06 省份及发电估算完整');
  ok(Object.values(periods).flat().every(r=>r[1]==null?r[2]==null&&r[3]==null:Math.abs(r[2]-r[0]+r[1])<.001&&Math.abs(r[3]-r[0]*100/r[1])<.001),'06 差额、自给率与缺失处理');
  ok(sites.length===62&&new Set(units.map(r=>r[0])).size===26&&corridors.length===3,'06 基地与通道');
  const op=units.filter(r=>r[5]==='商运');
  ok(op.length===64&&Math.abs(op.reduce((a,r)=>a+r[6],0)-68586.74)<.01,'06 核协 2026Q3 商运口径');
  ok(area.querySelectorAll('.pv').length>=34&&area.querySelector('.canvas6').innerHTML.includes('南海诸岛'),'06 底图与南海小图');
  const bt=byId.coalTest06;
  ok(bt.querySelector('.priceTop').innerHTML.includes('6.33%')&&bt.querySelector('.testNote').textContent.includes('95%'),'06 吉林历史回测与置信区间');
  switchTo(bt,'.testVersion',1);
  ok(bt.querySelector('.priceTop').innerHTML.includes('8.57%'),'06 全国煤耗对照');
  const territory=bt.querySelector('.testPlace');
  territory.value='山东';territory.onchange();
  ok(bt.querySelector('.testMeasure').value==='同比增速'&&!bt.querySelector('.testChart').innerHTML.includes('NaN'),'06 山东实物煤只核方向和增速');
  const mix=byId.fuelMix06;
  ok(mix.querySelector('.regList').querySelectorAll('button').length===29&&mix.querySelector('.matrix').innerHTML.includes('1,128.73'),'06 分省燃料校准及地图');
  switchTo(mix,'.fuelMode',1);
  ok(mix.querySelector('.fuelTime').value==='2026-11','06 燃料月报');
  switchTo(mix,'.fuelMode',2);
  ok(mix.querySelector('.matrix').innerHTML.includes('1,817.38'),'06 广东累计动力煤增量');
  switchTo(area,'.scale6',1);
  ok(area.querySelector('.period6').value==='2026-11'&&area.querySelectorAll('.regList')[0].querySelectorAll('button').length===31,'06 月度排名');
  for(const b of charts.querySelector('.compareMode').querySelectorAll('button'))b.onclick();
  ok(charts.querySelectorAll('svg').every(g=>!/NaN|Infinity|undefined/.test(g.innerHTML)),'06 双图');
  switchTo(area,'.estimate6',1);
  ok(area.querySelector('.scope').textContent.includes('含模型补估'),'06 补估标识');
  switchTo(byId.transfer06,'.flow6',1);
  ok(byId.transfer06.querySelectorAll('.route6').length===15,'06 省际矩阵');
  switchTo(assets,'.layer6',2);
  ok(assets.querySelectorAll('.sample6').length>=30,'06 省级电站下钻');
  switchTo(assets,'.layer6',1);
  ok(assets.querySelectorAll('.sample6').length===window.ELEC_GEO.projects.length,'06 重点项目');
  switchTo(assets,'.layer6',0);
  switchTo(assets,'.categories6',4);
  ok(assets.querySelectorAll('.mk').length===26,'06 核电基地完整');
  switchTo(plants,'.stage6',2);
  ok(plants.querySelector('.matrix').querySelectorAll('tr').length===36,'06 在建与待建分开');
}
/* ── 静态检查 ───────────────────────────────────────── */
console.log("\n静态检查：");
["div", "script", "svg", "style", "span"].forEach(t => {
  const o = (html.match(new RegExp("<" + t + "[\\s>]", "g")) || []).length;
  const c = (html.match(new RegExp("</" + t + ">", "g")) || []).length;
  ok(o === c, `<${t}> 开=${o} 闭=${c}`);
});
const nodeId = (html.match(/data-page-node-id/g) || []).length;
ok(nodeId === 0, `data-page-node-id 残留 = ${nodeId}`);
const marks = (html.match(/\/\*ELEC_DATA_(START|END)\*\//g) || []).length;
ok(marks === 2, `标记块完整（ELEC_DATA_START/END = ${marks}）`);
const gmarks = (html.match(/\/\*ELEC_GEO_(START|END)\*\//g) || []).length;
ok(gmarks === 2, `标记块完整（ELEC_GEO_START/END = ${gmarks}）`);
const mmarks = (html.match(/\/\*ELEC_MAP_(START|END)\*\//g) || []).length;
ok(mmarks === 2, `标记块完整（ELEC_MAP_START/END = ${mmarks}）`);
/* 合规：已彻底移除腾讯动态地图（改为静态底图，无外网依赖、可外部部署） */
ok(!/map\.qq\.com/.test(html), "无腾讯地图 SDK 外链（静态底图，可离线/外部部署）");
ok(!/_TMapSecurityConfig/.test(html), "无 _TMapSecurityConfig 代理配置残留");
ok(!/__WB_HTTP_PORT__|__WB_TMAP_SECRET__/.test(html), "无工作台代理占位符残留");

console.log(fails === 0 ? "\n全部校验通过 ✓" : `\n${fails} 项失败 ✗`);
process.exit(fails === 0 ? 0 : 1);
