import { localGroups, sharedGroups, type Key, type GlobalKey } from './assumptions.ts'
import { calculate, defaults, type Params, type Result } from './model.ts'
import type { Drivers } from './forecast.ts'

export const metrics = {
  profit: '2030 经营利润',
  cash: '2030 自由现金流',
  cumulative: '五年累计自由现金流',
}
export type Metric = keyof typeof metrics
function change(p: Params, i: number, patch: Partial<Drivers>): Params {
  return { ...p, drivers: p.drivers.map((d, j) => (j === i ? { ...d, ...patch } : d)) }
}
// Use research bands for operating sensitivities, and keep extreme financing
// scenarios distinct from a near-current change. Never vary the hurdle to win.
const bands: Partial<Record<Key, [number, number]>> = {
  intensity: [0.2, 0.8],
  working: [5, 20],
  renewal: [4, 10],
  life: [4, 10],
  rent: [25.7, 43.2],
}
export function sensitivity(i: number, p: Params, local = false) {
  const base = calculate(i, p).y
  const items = [...localGroups(i), ...sharedGroups].flatMap((g) => g.items)
  return items.flatMap(([key, label, unit, min, max, step]) => {
    if (key === 'external' || key === 'returnRate') return []
    const isLocal = key in p.drivers[i]
    const current = isLocal ? p.drivers[i][key as keyof Drivers] : p[key as GlobalKey]
    const [l, h] = bands[key] ?? [min, max]
    const ceiling = ['lease', 'customer', 'joint'].includes(key)
      ? 100 - p.customer - p.lease - p.joint + current
      : max
    const move = Math.max(step, Math.round((h - l) / 10 / step) * step)
    const low = local ? Math.max(min, current - move) : Math.min(l, current)
    const high = Math.min(ceiling, local ? current + move : Math.max(h, current))
    const at = (n: number) => calculate(i, isLocal ? change(p, i, { [key]: n }) : { ...p, [key]: n }).y
    const lo = at(low),
      hi = at(high)
    const impact = (metric: Metric) => {
      const down = lo[metric] - base[metric],
        up = hi[metric] - base[metric]
      return { down, up, size: Math.max(Math.abs(down), Math.abs(up)) }
    }
    return [
      {
        key,
        label,
        unit,
        current,
        low,
        high,
        profit: impact('profit'),
        cash: impact('cash'),
        cumulative: impact('cumulative'),
      },
    ]
  })
}
export const profiles = ['当前设置', '组合改善', '客户全购', '多项乐观']
export function scenario(i: number, p: Params, path: number): Params {
  if (path === 0) return p
  // Fixed reference paths are anchored to the workbooks, independent of prior edits.
  const start = { ...defaults, returnRate: p.returnRate }
  if (path === 2) return { ...start, customer: 100, intensity: 0.354 }
  if (path === 1)
    return change({ ...start, customer: 30, intensity: 0.3, working: 8 }, i, {
      usage: 90,
      purchase: 90,
      rentFall: 8,
      priceFall: 10,
    })
  const ceiling = localGroups(i)[0].items.find((t) => t[0] === 'cloudGrowth')![4]
  return change({ ...start, intensity: 0.2, working: 5 }, i, {
    cloudGrowth: ceiling,
    usage: 95,
    purchase: 76,
    rentFall: 4,
    priceFall: 16,
  })
}
export const limits = [2, 10] as const
// Raising the original margin increases EBIT, tax-adjusted cash and ROIC;
// sales, capital, depreciation and order volumes remain fixed. Integer ticks
// avoid rounding a just-failing margin into a passing one.
export function solve(i: number, p: Params) {
  const at = (t: number) => calculate(i, change(p, i, { cloudMargin: t / 10 }))
  let l = limits[0] * 10,
    h = 1000
  while (l < h) {
    const m = Math.floor((l + h) / 2)
    if (at(m).pass) h = m
    else l = m + 1
  }
  const min = at(l).pass ? l / 10 : null
  const within = min !== null && min <= limits[1]
  const params = change(p, i, { cloudMargin: within ? min : limits[1] })
  const result = calculate(i, params)
  const binding =
    l === limits[0] * 10
      ? []
      : at(min === null ? l : l - 1)
          .gates.filter((g) => !g.ok)
          .map((g) => g.name)
  return { min, within, params, result, binding }
}
export function frontier(i: number, anchor: Params) {
  const available = 100 - anchor.lease - anchor.joint
  const customers = [
    ...new Set([0, 30, 50, 75, 100, available, anchor.customer].filter((n) => n <= available)),
  ].sort((a, b) => a - b)
  const intensities = [...new Set([0.2, 0.3, 0.354, 0.45, anchor.intensity])].sort((a, b) => a - b)
  return {
    customers,
    intensities,
    rows: customers.map((customer) =>
      intensities.map((intensity) => solve(i, { ...anchor, customer, intensity })),
    ),
  }
}
export function shocks(i: number, p: Params): [string, Result][] {
  const d = p.drivers[i]
  return [
    ['净占款升至 20%', { ...p, working: 20 }],
    ['每元投入增加 0.05 元', { ...p, intensity: p.intensity + 0.05 }],
    ['可计费率下降 5 个百分点', change(p, i, { usage: d.usage - 5 })],
    ['租金年降幅多 3 个百分点', change(p, i, { rentFall: d.rentFall + 3 })],
    ['旧订单占款不释放', { ...p, release: 0 }],
  ].map(([label, params]) => [label as string, calculate(i, params as Params)])
}

// Scan rather than bisect these variables: retiring batches and changing tax
// status can produce disjoint intervals where all five requirements hold.
export function alternatives(i: number, anchor: Params) {
  const d = anchor.drivers[i]
  const upper = 100 - anchor.lease - anchor.joint
  const tests: [string, string, number, number, number, (v: number) => Params][] = [
    ['客户购机', '%', 0, upper, 1, (v) => ({ ...anchor, customer: v })],
    ['每元固定投入', ' 元', 0.2, 0.8, 0.01, (v) => ({ ...anchor, intensity: v })],
    ['计费利用率', '%', 65, 95, 1, (v) => change(anchor, i, { usage: v })],
    ['租金年降幅', '%', 4, 20, 0.5, (v) => change(anchor, i, { rentFall: v })],
    ['净周转', '%', 5, 20, 1, (v) => ({ ...anchor, working: v })],
  ]
  const current = [anchor.customer, anchor.intensity, d.usage, d.rentFall, anchor.working]
  return tests.map(([label, unit, start, end, step, patch], j) => {
    const ranges: { from: number; to: number }[] = []
    let active = false
    for (let k = 0; k <= Math.round((end - start) / step); k++) {
      const v = +(start + k * step).toFixed(3)
      const pass = calculate(i, patch(v)).pass
      if (pass) {
        if (active) ranges[ranges.length - 1].to = v
        else ranges.push({ from: v, to: v })
      }
      active = pass
    }
    return { label, unit, start, end, step, current: current[j], ranges }
  })
}
