// Optional network smoke test. DASH_URL must serve the dashboard with configured keys.
const { chromium } = require('playwright');
const URL = process.env.DASH_URL || 'http://localhost:8123/';

(async () => {
  const b = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  const p = await b.newPage({ viewport: { width: 1440, height: 1200 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 160)); });

  await p.goto(URL, { waitUntil: 'load' });
  /* 开页 400ms 自动 loadLive。真实链路要打 3 个大请求（FRED + EIA 价格 + EIA 周度），
     且 src/serve.py 是**单线程** HTTPServer，请求是串行的 —— 用轮询等到状态栏落地，
     顺便把耗时打出来（耗时本身是要盯的指标：换源后多了一个 EIA 日度请求）。
     ⚠️ 不要用固定 waitForTimeout：慢的时候会误判成「还在拉取」，快的时候又白等。 */
  const t0 = Date.now();
  let status = '';
  for (let i = 0; i < 60; i++) {
    await p.waitForTimeout(1000);
    status = await p.evaluate(() => (document.getElementById('status') || {}).textContent || '');
    if (!/拉取实时数据中/.test(status)) break;
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log('实时拉取耗时 = ' + elapsed + 's，状态栏 = ' + (status || '(空)'));

  const out = await p.evaluate(() => {
    const g = (typeof STATE !== 'undefined') ? STATE : (window.STATE || {});
    const last = (a) => { for (let i = (a || []).length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; };
    const nn = (a) => (a || []).filter((v) => v != null).length;
    const blank = Object.keys(charts || {}).filter((k) => {
      const c = charts[k];
      return c && !(c.data.datasets || []).some((d) => nn(d.data) > 0);
    });
    return {
      status: (document.getElementById('status') || {}).textContent || '',
      baseline: ["brent","wti"].map(k=>SNAPSHOT.dates[SNAPSHOT.sessions[k].at(-1)]),
      latest: ["brent","wti"].map(k=>g.dates[g.sessions[k].at(-1)]),
      report: SNAPSHOT.eiaDates.at(-1),
      first: SNAPSHOT.dates[0], liveFirst:g.dates[0],
      weekly: g.eiaDates.every((d,i,a)=>!i || (d>a[i-1] && (Date.parse(d)-Date.parse(a[i-1]))%604800000===0)),
      latestDate: g.kpis ? g.kpis.latest_date : null,
      brentLast: last(g.brent),
      wtiLast: last(g.wti),
      dailyLen: (g.dates || []).length,
      weeklyLen: (g.eiaDates || []).length,
      weeklyTail: (g.eiaDates || []).slice(-2),
      priceIds: (typeof EIA_PRICE_IDS !== 'undefined') ? EIA_PRICE_IDS.ids : null,
      weeklyIds: (typeof EIA_SERIES !== 'undefined') ? Object.keys(EIA_SERIES.ids) : null,
      blankCharts: blank.length,
      chartCount: Object.keys(charts || {}).length
    };
  });

  const chk = [];
  const push = (ok, msg, detail) => chk.push((ok ? 'OK   ' : 'FAIL ') + msg + (detail != null ? ' [' + detail + ']' : ''));

  /* 坑 2：价格通道确实走了 EIA 日度（而不是 FRED 回落） */
  push(/油价EIA日度/.test(out.status), '状态栏标注价格源 = EIA日度', out.status || '(空)');
  push(!/拉取失败/.test(out.status), '状态栏无「拉取失败」', out.status || '(空)');

  const minimum=require("./sample_checks").shift(out.report,-3);
  push(out.latest.every((d,i)=>d>=out.baseline[i]&&d>=minimum&&d<=out.latestDate),
    '两种原生报价均未倒退，且符合周报批次最早可接受日期',out.latest);
  push(out.weeklyTail.at(-1)>=out.report,'周报未倒退',out.weeklyTail);
  push(out.weeklyLen>0 && out.weekly,'周轴按整周递增',out.weeklyTail);
  push(Array.isArray(out.weeklyIds) && !out.weeklyIds.includes('brent') && !out.weeklyIds.includes('wti'),
    'EIA_SERIES（周度）不含 brent/wti', JSON.stringify(out.weeklyIds));
  push(out.priceIds && out.priceIds.brent === 'PET.RBRTE.D' && out.priceIds.wti === 'PET.RWTC.D',
    'EIA_PRICE_IDS 指向 EIA 日度序列', JSON.stringify(out.priceIds));

  push(out.dailyLen>0 && out.liveFirst>=out.first,'日度窗口起点',out.liveFirst);
  push(Number.isFinite(out.brentLast)&&Number.isFinite(out.wtiLast),'两种油价均有效');
  push(out.chartCount>0 && out.blankCharts === 0, '无空图', out.blankCharts + ' / ' + out.chartCount);
  push(errs.length === 0, '无 pageerror / console error', errs.length ? errs.slice(0, 2).join(' | ') : '0');

  console.log('CHECKS=' + chk.join(' | '));
  console.log('\n' + (chk.some((c) => c.startsWith('FAIL')) ? '有 FAIL，见上' : 'ALL OK — 价格换源后实时链路成立'));
  await b.close();
  process.exit(chk.some((c) => c.startsWith('FAIL')) ? 1 : 0);
})();
