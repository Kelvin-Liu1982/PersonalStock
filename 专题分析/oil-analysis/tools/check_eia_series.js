/* EIA 周度序列「四处必须一致」的防回归校验（纯 node，不依赖浏览器）。
   用法（oil-analysis 目录下）：
     node tools/check_eia_series.js
   【背景 / 2026-10-07 故障】
   SPR 图「首屏正常、开页自动拉取实时后整张图空白」的根因是：**序列 id 表抄了两份**。
   python `src/fetch/supply/eia_weekly.py::EIA_SERIES` 是事实源，前端 `dashboard.js::fetchEIA`
   却手抄了第二份 id 表；那天给 python 加了 `spr`、前端漏了，于是「拉取实时」后
   STATE.eia.spr 不存在 → eiaAxis() 回退 null → __default__ 用空数组当数据集 → 空白画布。
   现在前端改为读构建注入的 EIA_SERIES，但「四处不一致」仍可能从别的地方发生，
   所以固化成本脚本，改动序列后必跑。

   校四处：
     1) python EIA_SERIES（抓取/快照的事实源）
     2) 构建产物注入的 EIA_SERIES 常量（前端 fetchEIA 用的那份）
     3) 当前历史视图按序列取出的实际观测和日期
     4) 快照数据本身（STATE.eia / STATE.eiaWeekly 里得真有值）

   另：MILLION_UNITS（千桶→百万桶换算名单）与前端 EIA_SERIES.million 也必须一致，
   否则实时取值与离线快照差 1000 倍。
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const PY = read('src/fetch/supply/eia_weekly.py');
const HTML = read('output/crude_oil_dashboard.html');


/* ---- 1) 解析 python 的 EIA_SERIES / MILLION_UNITS / DERIVED ----
   python 源里是 `    "cushing": "PET.W_EPC0_SAX_YCUOK_MBBL.W",   # 注释`，逐行取引号内容。
   ⚠️ id 字符集要含下划线：库欣序列 PET.W_EPC0_SAX_YCUOK_MBBL.W 就是这么写的，
   早先用 [A-Z0-9.]+ 会把库欣这个 key 直接漏掉（静默通过 = 最糟的失败方式）。 */
const pyIds = {};
for (const m of PY.matchAll(/^\s*"([A-Za-z_]\w*)"\s*:\s*"([A-Za-z0-9_.\-]+)"\s*,/gm)) {
  pyIds[m[1]] = m[2];
}
const pyMillionBlock = (PY.match(/MILLION_UNITS\s*=\s*\(([^)]*)\)/) || [, ''])[1];
const pyMillion = [...pyMillionBlock.matchAll(/"([A-Za-z_]\w*)"/g)].map((m) => m[1]);
const pyDerivedBlock = (PY.match(/DERIVED\s*=\s*\(([^)]*)\)/) || [, ''])[1];
const pyDerived = [...pyDerivedBlock.matchAll(/"([A-Za-z_]\w*)"/g)].map((m) => m[1]);

/* ---- 2) 构建产物里注入的常量 ----
   产物里长这样：const EIA_SERIES = {"ids":{"cushing":"PET.WCESTUS1.W",...},"million":[...]}; */
const injM = HTML.match(/const EIA_SERIES\s*=\s*(\{[\s\S]*?\n?\});/);
let inj = null;
if (injM) { try { inj = JSON.parse(injM[1]); } catch (e) { /* 下面统一报错 */ } }

// Series consumed by the current inventory, refinery and production views.
const usedNames=["cushing","total","spr","gasinv","gasSupplied","util","prod"];

/* ---- 4) 快照数据 ----
   快照是嵌入 HTML 的 const SNAPSHOT = {...}; 其余路径都走 window STATE，这里只校验结构 */
const snapM = HTML.match(/const SNAPSHOT\s*=\s*(\{[\s\S]*?\});/);
let snap = null;
if (snapM) { try { snap = JSON.parse(snapM[1]); } catch (e) { /* 下面统一报错 */ } }

const errs = [];
const push = (ok, msg) => { console.log((ok ? 'OK   ' : 'FAIL ') + msg); if (!ok) errs.push(msg); };

console.log('python EIA_SERIES =', JSON.stringify(pyIds));
console.log('python MILLION_UNITS =', JSON.stringify(pyMillion));
console.log('');

/* 1) 注入常量存在且完整 */
if (!inj) {
  push(false, '构建产物里找不到注入的 `const EIA_SERIES = {...}`（产物过期或 build 失败），请先 `python -m src.pipeline.build_html`');
} else if (JSON.stringify(inj.ids) !== JSON.stringify(pyIds)) {
  const a = Object.keys(inj.ids), b = Object.keys(pyIds);
  const diff = b.filter((k) => !a.includes(k)).map((k) => 'python 有前端无:' + k)
    .concat(a.filter((k) => !b.includes(k)).map((k) => '前端有 python 无:' + k))
    .concat(a.filter((k) => pyIds[k] !== inj.ids[k]).map((k) => 'id 不一致:' + k));
  push(false, '构建注入的 id 表与 python EIA_SERIES 不一致 → ' + diff.join('; '));
} else {
  push(true, `构建注入的 id 表 == python EIA_SERIES（${Object.keys(inj.ids).length} 个序列：${Object.keys(inj.ids).join(', ')}）`);
}

/* 2) 千桶换算名单一致（防实时/离线差 1000 倍） */
if (inj) {
  const sameMillion = JSON.stringify([...inj.million].sort()) === JSON.stringify([...pyMillion].sort());
  push(sameMillion, `MILLION_UNITS == EIA_SERIES.million（${pyMillion.join(',')}）` +
    (sameMillion ? '' : ` → 注入值 [${(inj.million || []).join(',')}]`));
}

const {evaluate}=require("./risk_snapshot");
push(JSON.stringify(Object.keys(pyIds).sort())===JSON.stringify([...usedNames].sort()),"七条周报序列完整");
for(const key of [...usedNames,...pyDerived]){
  const values=snap.eiaWeekly[key];
  const rows=evaluate('Research.weeklyHistory('+JSON.stringify(key)+',0)');
  const visible=snap.eiaDates.filter(d=>d<=snap.kpis.latest_date);
  const dates=visible.slice(values.findIndex(Number.isFinite),values.slice(0,visible.length).findLastIndex(Number.isFinite)+1);
  const expected=new Map(snap.eiaDates.map((d,i)=>[d,values[i]]));
  push(dates.length>0&&rows.length===dates.length&&rows.every((t,i)=>t.date===dates[i]&&t.value===expected.get(t.date)),key+" 历史视图观测与原始周表一致");
}

/* 4) 快照里每个序列都有日度 + 周度值 */
if (!snap) {
  push(false, '构建产物里找不到 `const SNAPSHOT = {...}`（产物过期）');
} else {
  const names = [...new Set(usedNames)];
  const badDaily = [], badWeekly = [], emptyVal = [];
  names.forEach((n) => {
    if (!(snap.eia && Array.isArray(snap.eia[n]))) badDaily.push(n);
    if (!(snap.eiaWeekly && snap.eiaWeekly[n] && Array.isArray(snap.eiaWeekly[n]))) badWeekly.push(n);
    const v = snap.eiaWeekly && snap.eiaWeekly[n];
    if (v && !v.some((x) => x != null)) emptyVal.push(n);
  });
  push(badDaily.length === 0, `快照 STATE.eia.* 全齐全（日度对齐）` + (badDaily.length ? ' → 缺: ' + badDaily.join(',') : ''));
  push(badWeekly.length === 0, `快照 STATE.eiaWeekly.* 全齐全（原生周度）` + (badWeekly.length ? ' → 缺: ' + badWeekly.join(',') : ''));
  push(emptyVal.length === 0, `周度序列都有非空点` + (emptyVal.length ? ' → 全空: ' + emptyVal.join(',') : ''));

  /* 5) 派生序列（gross 等）：不在 ids 里，但快照与实时态都必须有 */
  const missDerived = pyDerived.filter((d) => !(snap.eia && Array.isArray(snap.eia[d])));
  push(pyDerived.length > 0 && missDerived.length === 0,
    `派生序列齐全（${pyDerived.join(',')}：无独立 seriesid，由已抓序列恒等算出）`
    + (missDerived.length ? ' → 缺: ' + missDerived.join(',') : ''));

  const {cushing,total,spr,gross}=snap.eiaWeekly;
  push(total.some(Number.isFinite) && cushing.some(Number.isFinite) && spr.some(Number.isFinite)
    && total.every((v,i)=>v==null || (v>0 && (cushing[i]==null || (cushing[i]>=0 && cushing[i]<=v)))),
    '同周库欣库存不得超过全美商业库存');
  push(gross.length===snap.eiaDates.length && gross.every((v,i)=>total[i]==null||spr[i]==null
    ? v===null : Number.isFinite(v)&&Math.abs(v-total[i]-spr[i])<1e-6),'全部周次 gross = total + spr，缺项不补零');

  const asOf = (snap.eiaDates || []).slice(-1)[0];
  console.log('\n周度轴末点 = ' + asOf + '（图中徽章「截至」应与之相同）');

  /* 7) 日度油价（2026-10-08 换源新增）：EIA_PRICE_IDS 注入必须与 python 一致 */
  const PYPRICE = read('src/fetch/prices.py');
  const grab = (src, name) => {
    const m = src.match(new RegExp(name + '\\s*=\\s*\\{([\\s\\S]*?)\\}'));
    const o = {};
    if (m) for (const x of m[1].matchAll(/^\s*"([A-Za-z_]\w*)"\s*:\s*"([A-Za-z0-9_.\-]+)"\s*,/gm)) o[x[1]] = x[2];
    return o;
  };
  const pyPriceIds = grab(PYPRICE, 'EIA_PRICE_SERIES');
  const pyPriceFb = grab(PYPRICE, 'FRED_PRICE_FALLBACK');
  const injPriceM = HTML.match(/const EIA_PRICE_IDS\s*=\s*(\{[\s\S]*?\});/);
  let injPrice = null;
  if (injPriceM) { try { injPrice = JSON.parse(injPriceM[1]); } catch (e) { /* 下面统一报错 */ } }

  if (!injPrice) {
    push(false, '构建产物里找不到注入的 `const EIA_PRICE_IDS = {...}`（产物过期？先 `python run.py html`）');
  } else {
    const okIds = Object.keys(pyPriceIds).length > 0 &&
      JSON.stringify(injPrice.ids) === JSON.stringify(pyPriceIds);
    push(okIds, `EIA_PRICE_IDS.ids == python prices.EIA_PRICE_SERIES（${JSON.stringify(pyPriceIds)}）`
      + (okIds ? '' : ` → 注入值 ${JSON.stringify(injPrice.ids)}`));
    const okFb = JSON.stringify(injPrice.fallback) === JSON.stringify(pyPriceFb);
    push(okFb, `EIA_PRICE_IDS.fallback == python prices.FRED_PRICE_FALLBACK（${JSON.stringify(pyPriceFb)}）`
      + (okFb ? '' : ` → 注入值 ${JSON.stringify(injPrice.fallback)}`));
  }

  /* 8) 反向守卫 —— 坑 1 的回归防线：周度表绝不能出现日度油价。
     fetchEIA() 用 EIA_SERIES.ids 的 period 并集生成「周轴」，一旦 brent/wti
     （日度）混进那张表，周轴会混入日度点，周度图 x 轴整片塌掉。
     日度油价只允许出现在 EIA_PRICE_IDS 里。 */
  const PRICE_KEYS = ['brent', 'wti'];
  const leakedPy = PRICE_KEYS.filter((k) => Object.prototype.hasOwnProperty.call(pyIds, k));
  const leakedInj = PRICE_KEYS.filter((k) => inj && inj.ids && Object.prototype.hasOwnProperty.call(inj.ids, k));
  push(leakedPy.length === 0 && leakedInj.length === 0,
    '周度 EIA_SERIES 不含 brent/wti（日度油价只走 EIA_PRICE_IDS，防周轴被日点撑爆）'
    + (leakedPy.length || leakedInj.length ? ` → 泄漏: python[${leakedPy}] / 注入[${leakedInj}]` : ''));

  for(const key of PRICE_KEYS){
    const indices=snap.sessions[key];
    push(indices.length>0 && indices.every((i,n)=>Number.isFinite(snap[key][i]) && (!n || i>indices[n-1])),
      key+' 原生交易日按序且价格有效');
  }
}

console.log('\n' + (errs.length ? `FAILED: ${errs.length} 项不一致\n` + errs.map((e) => ' - ' + e).join('\n') : 'ALL OK — EIA 序列四处口径一致'));
process.exit(errs.length ? 1 : 0);
