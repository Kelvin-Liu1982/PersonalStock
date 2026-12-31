import { forecast, initialDrivers } from './forecast.ts'
import data from './research/inputs.json' with { type: 'json' }

export const { companies } = data
const [holding, fee, avoidable, retain, margin, fixed, net, tax, hurdle, annuity] = data.terms
export const presets = [
  { name: '原业务结构', lease: 0, customer: 0, joint: 0 },
  { name: '部分轻资产化', lease: 15, customer: 10, joint: 10 },
  { name: '客户全购设备', lease: 0, customer: 100, joint: 0 },
]
export const defaults = {
  lease: 0,
  customer: 0,
  joint: 0,
  renewal: 5,
  life: 5,
  coverage: 100,
  intensity: 0.45,
  working: 10,
  release: 100,
  pass: 100,
  savings: 100,
  drivers: initialDrivers,
  rent: fee * 100,
  platform: retain * 100,
  returnRate: hurdle * 100,
}
export type Params = typeof defaults
export const preset = (p: Params, i: number) => {
  const { lease, customer, joint } = presets[i]
  return { ...p, lease, customer, joint }
}
const taxOn = (x: number) => Math.max(x, 0) * tax

export function calculate(index: number, p: Params) {
  const company = companies[index],
    base = forecast(index, p.drivers[index])
  const lease = p.lease / 100,
    customer = p.customer / 100,
    transfer = customer + (p.joint / 100) * (1 - holding)
  const spared = lease + transfer,
    coverage = p.coverage / 100
  const rev = (k: number) => (k < 0 ? 0 : base[Math.min(k, 4)].other)
  const delta = (k: number) => rev(k) - rev(k - 1)
  const renew = (k: number, cycle: number) => {
    let amount = 0
    for (let i = k - cycle; i >= 0; i -= cycle) amount += delta(i)
    return amount
  }
  let cumulative = 0,
    prevWorking = 0,
    prevPlatform = 0
  const buys: number[] = []
  const years = Array.from({ length: 13 }, (_, k) => {
    // Stage 14 rolls the 2031–34 asset cohorts into 2035–38 at 2034 earnings.
    const x = base[Math.min(k, 8)],
      cohort = base[k > 8 ? k - 4 : k]
    const originalBuilt = x.sales - x.cost - x.depreciation
    const platform = (x.sales * customer * p.platform) / 100
    const platformBuy = platform * fixed - prevPlatform * fixed + (buys[k - 4] ?? 0)
    buys.push(platformBuy)
    const rental = (x.depreciation * 4 * lease * p.rent) / 100
    const outsourcedSaving = lease * (x.depreciation + x.cost * avoidable)
    const platformProfit = platform * margin
    const shift = -originalBuilt * transfer + platformProfit + outsourcedSaving - rental
    const retained = 1 - spared
    const savings = (x.savings * p.savings) / 100
    const internal = savings - x.overhead
    const oldBuy = 0.45 * (delta(k) + renew(k, 4))
    const expansion = p.intensity * delta(k)
    const replacement = p.intensity * ((1 - coverage) * renew(k, 4) + coverage * renew(k, p.renewal))
    const daSaving = rev(k) * (0.45 / 4 - p.intensity * ((1 - coverage) / 4 + coverage / p.life))
    const other = x.otherProfit + (daSaving * p.pass) / 100
    const workingBalance = rev(k) * (p.working / 100 - 0.1) - (x.sales * transfer * 0.1 * p.release) / 100
    const workingChange = workingBalance - prevWorking
    const platformChange = (platform - prevPlatform) * net
    prevWorking = workingBalance
    prevPlatform = platform
    const profit =
      other +
      x.outsourced +
      x.bundle +
      originalBuilt +
      x.light +
      x.subscription +
      x.outcome +
      internal +
      shift
    const incomeTax = taxOn(profit),
      nopat = profit - incomeTax
    const depreciation = x.da - x.depreciation * (1 - retained) + (platform * fixed) / 4 - daSaving
    const capex =
      cohort.capex - cohort.buy * (1 - retained) + platformBuy - oldBuy + expansion + replacement
    const working = x.working + workingChange + platformChange
    const disposal = k > 8 ? cohort.buy * data.residual * (1 - tax) : cohort.disposal
    const proceeds = disposal * retained
    // Roll 2031–34 purchases and net disposals forward, with stable 2034 profit.
    const cash = nopat + depreciation - capex - working + proceeds
    cumulative += cash
    const commitment = platform * (fixed + net) + rental * annuity
    const capital =
      x.capital - x.assets * (1 - retained) + commitment + workingBalance + rev(k) * (p.intensity - 0.45)
    return {
      year: 2026 + k,
      x,
      originalBuilt,
      other,
      internal,
      shift,
      platformProfit,
      platformDA: (platform * fixed) / 4,
      rental,
      transfer,
      retained,
      commitment,

      savings,
      outsourcedSaving,
      daSaving,
      workingChange,
      workingBalance,
      platformChange,
      oldBuy,
      expansion,
      replacement,
      platformBuy,
      profit,
      incomeTax,
      nopat,
      depreciation,
      capex,
      working,
      proceeds,
      cash,
      cumulative,
      capital,
      roic: (nopat / capital) * 100,
    }
  })
  const y = years[4],
    prev = years[3],
    avg = years.slice(9).reduce((a, b) => a + b.cash, 0) / 4
  const gates = [
    { name: '连续两年利润', value: Math.min(prev.profit, y.profit), limit: company.target },
    { name: '税后资本回报', value: y.roic, limit: p.returnRate },
    { name: '连续两年现金流', value: Math.min(prev.cash, y.cash), limit: 0 },
    { name: '五年累计现金流', value: y.cumulative, limit: 0 },
    { name: '更新期平均现金流', value: avg, limit: 0 },
  ].map((g, i) => ({ ...g, ok: i < 2 ? g.value >= g.limit : g.value > 0 }))
  return { company, years, y, prev, avg, gates, pass: gates.every((g) => g.ok) }
}
export type Result = ReturnType<typeof calculate>
export const compute = (p: Params) => companies.map((_, i) => calculate(i, p))
