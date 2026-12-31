import { compute, defaults, preset } from './src/model.ts'
import checks from './src/research/checks.json' with { type: 'json' }
import assert from 'node:assert/strict'
let n = 0
function near(x, y, id, epsilon = 1e-6) {
  assert.ok(Math.abs(x - y) < epsilon, id + ' ' + x + ' vs ' + y)
  n++
}
for (let mode = 0; mode < 3; mode++) {
  for (const [i, r] of compute(preset(defaults, mode)).entries()) {
    r.years.forEach((y, k) => {
      const values = [y.profit, y.cash, y.cumulative, y.capital, y.roic / 100]
      values.forEach((x, j) => near(x, checks[i * 3 + mode][k][j], [mode, i, k, j].join('/')))
    })
  }
}
const all = preset(defaults, 2)
for (const [patch, expected] of [
  [{ coverage: 0, release: 0 }, -63.34],
  [{ coverage: 50 }, -16.83],
  [{ working: 20 }, 4.87],
  [{ intensity: 0.35 }, 37.45],
  [{ pass: 0 }, 8.66],
]) {
  near(
    compute({ ...all, ...patch }).reduce((a, b) => a + b.y.cash, 0),
    expected,
    'stress',
    0.0051,
  )
}
for (const [intensity, passes] of [
  [0.354, true],
  [0.355, false],
])
  assert.equal(compute({ ...all, intensity })[2].pass, passes)
console.log(n + ' numerical checks and both threshold checks passed')
for (const p of [
  defaults,
  all,
  {
    ...defaults,
    lease: 15,
    customer: 20,
    joint: 25,
    renewal: 6,
    life: 8,
    coverage: 45,
    drivers: defaults.drivers.map((d) => ({ ...d, purchase: 80, aiGrowth: 20 })),
    savings: 80,
    working: 20,
    pass: 35,
    release: 60,
  },
]) {
  for (const r of compute(p))
    for (const y of r.years.slice(0, 5)) {
      const x = y.x
      near(
        y.cash,
        y.profit - y.incomeTax + y.depreciation - y.capex - y.working + y.proceeds,
        'cash bridge',
      )
      near(
        y.capex,
        x.buy * y.retained + y.expansion + y.replacement + x.capex - x.buy - y.oldBuy + y.platformBuy,
        'capital bridge',
      )
      near(x.sales, x.baseSales * x.builtShare - x.shifted, 'sales bridge')
      near(x.extra, x.baseSales * x.penetration * x.addRate * x.netShare, 'bundle')
    }
}
console.log('Including bridge reconciliations:', n)

import { localGroups, notes } from './src/assumptions.ts'
import docs from './src/research/docs.json' with { type: 'json' }
const base = compute(defaults)
let isolated = 0
for (const [i, original] of base.entries()) {
  const driver = defaults.drivers[i]
  const scenarios = [{ ...driver }, { ...driver }]
  for (const [key, , unit, lo, hi] of localGroups(i).flatMap((g) => g.items)) {
    const [stage, location, reason, ...sources] = notes(i)[key]
    assert.ok(docs[stage - 1] && location && reason && unit)
    sources.forEach(([s, j]) => assert.ok(docs[s - 1].links[j][1].startsWith('http')))
    if (key === 'external') continue
    assert.ok(driver[key] >= lo && driver[key] <= hi)
    scenarios[0][key] = lo
    scenarios[1][key] = hi
    const results = compute({
      ...defaults,
      drivers: defaults.drivers.map((d, j) => (j === i ? { ...d, [key]: hi } : d)),
    })
    results.forEach((r, j) => {
      if (i !== j) assert.deepEqual(r, base[j])
    })
    assert.notEqual(results[i].y.profit, original.y.profit, key)
    assert.notEqual(results[i].y.cash, original.y.cash, key)
    isolated++
  }
  for (const scenario of scenarios) {
    const z = compute({ ...defaults, drivers: defaults.drivers.map((d, j) => (j === i ? scenario : d)) })[i]
    for (const y of z.years) {
      near(y.cash, y.nopat + y.depreciation - y.capex - y.working + y.proceeds, 'all years cash')
      assert.ok(y.capital > 0 && Number.isFinite(y.roic))
    }
    for (const { x, year } of z.years.slice(0, 9)) {
      near(x.buy, x.newUnits * x.unitPrice, 'cohort cost')
      near(x.newUnits * x.output, Math.max(0, x.sales - x.existing), 'capacity gap')
      near(
        x.cloud,
        z.company.cloud26 * (1 + scenario.cloudGrowth / 100) ** Math.min(4, year - 2026),
        'cloud',
      )
      near(x.ai, z.company.ai26 * (1 + scenario.aiGrowth / 100) ** Math.min(4, year - 2026), 'compute')
    }
  }
}
console.log('Numerical checks:', n, 'independent driver checks:', isolated)

import { sensitivity, scenario, solve, frontier, shocks } from './src/reverse.ts'
const expected = [
  [81.8, 36.6, 13.5, 7.8],
  [70.2, 57.3, 54.2, 31.6],
  [17.8, 6.9, 6, 2],
]
let thresholds = 0
for (let i = 0; i < 3; i++) {
  for (const local of [true, false]) {
    const list = sensitivity(i, defaults, local)
    assert.equal(list.length, 27)
    assert.equal(new Set(list.map((s) => s.key)).size, list.length)
    for (const line of list) {
      assert.ok(line.low <= line.current && line.current <= line.high)
      for (const m of ['profit', 'cash', 'cumulative']) assert.ok(Number.isFinite(line[m].size))
    }
  }
  for (let path = 0; path < 4; path++) {
    const anchor = scenario(i, defaults, path)
    const solved = solve(i, anchor)
    assert.equal(solved.min, expected[i][path])
    const mesh = frontier(i, anchor)
    for (const result of mesh.rows.flat()) {
      const { params, min, within } = result
      assert.equal(result.result.pass, within)
      const at = (x) =>
        compute({
          ...params,
          drivers: params.drivers.map((d, j) => (j === i ? { ...d, cloudMargin: x } : d)),
        })[i]
      if (min !== null) {
        assert.ok(at(min).pass)
        if (min > 2) assert.ok(!at(min - 0.1).pass)
      } else assert.ok(!at(100).pass)
      thresholds++
    }
  }
}
assert.equal(shocks(2, solve(2, scenario(2, defaults, 1)).params)[0][1].pass, false)
assert.ok(frontier(1, { ...defaults, joint: 45, lease: 30 }).customers.every((x) => x <= 25))
assert.equal(sensitivity(2, all).find((t) => t.key === 'lease').high, 0)
console.log('Verified reverse thresholds:', thresholds)

import { alternatives } from './src/reverse.ts'
assert.deepEqual(alternatives(2, scenario(2, defaults, 1))[0].ranges, [{ from: 47, to: 100 }])
assert.deepEqual(alternatives(2, scenario(2, defaults, 1))[1].ranges, [{ from: 0.2, to: 0.27 }])
assert.equal(
  alternatives(1, scenario(1, defaults, 3)).every((t) => !t.ranges.length),
  true,
)
assert.deepEqual(alternatives(0, scenario(0, defaults, 3))[0].ranges, [{ from: 26, to: 100 }])
console.log('Single driver alternatives verified')
