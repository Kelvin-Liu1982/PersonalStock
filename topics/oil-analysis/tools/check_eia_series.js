// Compare the published IDs and chart values against the collection registry.
const assert=require("node:assert/strict");
const {snapshot:snap,evaluate}=require("./risk_snapshot");
const python=process.env.OIL_TEST_PYTHON||(require("node:fs").existsSync(".venv/bin/python")?".venv/bin/python":"python3");
const config=JSON.parse(require("node:child_process").execFileSync(python,["-c",`
import json
from src.fetch.supply import eia_weekly as w
from src.fetch import prices
print(json.dumps(dict(ids=w.EIA_SERIES,units=w.MILLION_UNITS,derived=w.DERIVED,
                      prices=prices.EIA_PRICE_SERIES,fallback=prices.FRED_PRICE_FALLBACK)))
`],{encoding:"utf8"}));
assert.deepEqual(JSON.parse(evaluate("JSON.stringify(WEEKLY_IDS)")),config.ids);
const stocks=["total","spr","cushing","prod","gasinv","gasSupplied"];
assert.deepEqual(config.units.sort(),stocks.sort());
assert.deepEqual(Object.keys(config.ids).sort(),[...stocks,"util"].sort());
assert.deepEqual(config.derived,["gross"]);
const usedNames=Object.keys(config.ids),pyDerived=config.derived,push=(ok,msg)=>assert(ok,msg);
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

  /* 5) 派生序列（gross 等）：不在 ids 里，发布数据必须包含 */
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

  for(const key of ["brent","wti"]){
    assert(!Object.hasOwn(config.ids,key)&&!Object.hasOwn(snap.eiaWeekly,key));
    assert(config.prices[key].endsWith(".D")&&config.fallback[key]);
    const indices=snap.sessions[key];
    push(indices.length>0 && indices.every((i,n)=>Number.isFinite(snap[key][i]) && (!n || i>indices[n-1])),
      key+' 原生交易日按序且价格有效');
  }
}

console.log("PASS weekly source IDs, history, gross and daily isolation");
