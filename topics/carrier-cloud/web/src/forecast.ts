import d from './research/inputs.json' with { type: 'json' }

const [util, priceFall, rentFall, reuse, oldUse, oldRate, retrofit, oldResidual, extraCost] = d.life
const [guarantee, term, locked, variable] = d.supply
const [tokenRevenue, tokenCost, tokenShare] = d.token
const [capacity, room, bandwidth, labor] = d.facility
const [unitCount, networkMargin, softwareMargin, concession] = d.network
const [hosting, platform, api, idle] = d.rates
const [replace, conversion, retention, subWorking] = d.subscription
const [
  listPrice,
  bill,
  salesCost,
  onboard,
  support,
  partner,
  inference,
  admin,
  team,
  subCapital,
  workingPerUser,
] = d.service
const [taskShare, days, taskBill, renewProfit, newProfit, taskTeam] = d.task
const tax = d.terms[7]
const pct = (n: number) => +(100 * n).toFixed(8)
export const initialDrivers = d.companies.map((c) => ({
  cloudGrowth: pct(c.cloudGrowth),
  aiGrowth: pct(c.aiGrowth),
  built: c.built * 100,
  usage: util * 100,
  rentFall: pct(rentFall),
  priceFall: pct(priceFall),
  purchase: 100,
  roomSaving: 25,
  networkSaving: 50,
  variable: pct(variable),
  externalCost: 98,
  delivery: 100,
  cloudMargin: 6,
  penetration: pct(c.penetration),
}))
export type Drivers = (typeof initialDrivers)[number]

// A capacity unit earns 1 亿元 in 2026 at the full annual list rate.
// Only the non-guaranteed rental portion follows the paid utilization slider.
export function forecast(index: number, p: Drivers) {
  const c = d.companies[index]
  const [server, line, security] = c.quotes
  const [saving, app, overhead, internalAsset] = c.internal
  const addRate = (line + security) / (unitCount * server)
  const penetration = p.penetration / 100,
    builtShare = p.built / 100,
    netShare = c.netShare
  const fixedCost =
    (room * (1 - p.roomSaving / 100) + bandwidth * (1 - p.networkSaving / 100) + labor) / capacity
  const project = p.delivery / 100
  const rent = (k: number) => (1 - p.rentFall / 100) ** Math.min(k, 4)
  const yieldAt = (k: number, vintage: number) => {
    const floor = k - vintage < term ? guarantee : 0
    return (
      (1 - tokenShare) * (floor * locked * rent(vintage) + (((1 - floor) * p.usage) / 100) * rent(k)) +
      tokenShare * tokenRevenue * rent(k)
    )
  }
  const units: number[] = [],
    buys: number[] = [],
    supportBuy: number[] = []
  let first = 0,
    prevSupport = 0,
    prevWC = 0,
    prevSub = 0,
    users = 0
  return Array.from({ length: 9 }, (_, k) => {
    const t = Math.min(4, k)
    const cloud = c.cloud26 * (1 + p.cloudGrowth / 100) ** t,
      ai = c.ai26 * (1 + p.aiGrowth / 100) ** t
    const other = cloud - c.cloud25,
      baseSales = (ai - c.ai25) / (1 + penetration * addRate)
    const extra = baseSales * penetration * addRate * netShare
    const externalSales = baseSales * (1 - builtShare),
      externalSpend = (externalSales * p.externalCost) / 100
    const outsourced = externalSales - externalSpend
    const bundle =
      baseSales *
        penetration *
        ((netShare * (line * networkMargin + security * softwareMargin)) / (server * unitCount) -
          concession) -
      (extra * 0.4) / 4
    const grossBuilt = baseSales * builtShare
    if (k === 0) first = grossBuilt
    const eligible = Math.max(0, grossBuilt - first)
    const volumes = [
      eligible * hosting,
      eligible * platform,
      eligible * api,
      k === 1 || k === 2 ? Math.min(first * idle, eligible * (1 - hosting - platform - api)) : 0,
    ]
    const shifted = volumes.reduce((a, b) => a + b, 0),
      sales = grossBuilt - shifted
    const lightItems = d.light.map(([rate, cost, asset, wc], i) => {
      const revenue = volumes[i] * rate
      return { revenue, expense: revenue * cost, asset: revenue * asset, wc: revenue * wc }
    })
    const sum = (field: keyof (typeof lightItems)[number]) =>
      lightItems.reduce((s, item) => s + item[field], 0)
    const lightSales = sum('revenue'),
      light = lightSales - sum('expense') - sum('asset') / 4
    // Replace the portion already counted in the platform model, including its assets.
    const subBase = lightItems[1].revenue * replace
    const renewed = users * retention
    const added =
      k <= 4
        ? ((Math.max(0, subBase - prevSub) * 1e8) / listPrice) * conversion
        : Math.max(0, users - renewed)
    users = renewed + added
    prevSub = subBase
    const newService = (users * subCapital) / 1e8
    const subscriberCost = ((users * (support + inference) + added * (salesCost + onboard)) * project) / 1e8
    const subscription =
      (users * (bill - partner - admin)) / 1e8 -
      subscriberCost -
      (users ? team / 1e8 : 0) -
      newService / 4 -
      subBase * d.terms[4]
    const recurring = bill - (support + inference) * project - partner - admin - subCapital / 4
    const outcome =
      (taskShare *
        (added * (newProfit - recurring + (salesCost + onboard) * project) +
          renewed * (renewProfit - recurring))) /
        1e8 -
      (users ? taskTeam : 0)
    const serviceAssets = sum('asset') + newService - subBase * d.light[1][2]
    const serviceWC =
      sum('wc') +
      (users * workingPerUser) / 1e8 -
      subBase * d.light[1][3] +
      (users * taskShare * ((taskBill * days) / 365 - bill * subWorking)) / 1e8

    // Four-year cohorts. Only the 2026 cohort has a separately modelled 2-year tail.
    const old = k === 4 || k === 5
    const oldUnits = old ? units[0] * reuse : 0
    const oldAssets = old ? buys[0] * reuse : 0
    const oldSales = oldUnits * rent(k) * oldUse * oldRate
    const start = Math.max(0, k - 3)
    let existing = oldSales
    for (let i = start; i < k; i++) existing += units[i] * yieldAt(k, i)
    const output = yieldAt(k, k)
    units[k] = Math.max(0, sales - existing) / output
    const unitPrice = ((d.purchase * p.purchase) / 100) * (1 - p.priceFall / 100) ** t
    const buy = (buys[k] = units[k] * unitPrice)
    const active = units.slice(start).reduce((a, b) => a + b, 0)
    const inService = buys.slice(start).reduce((a, b) => a + b, 0)
    const assets = inService + oldAssets,
      depreciation = inService / 4
    const running = (active + oldUnits) * fixedCost
    const serving = active * tokenShare * tokenCost
    const variableCost = (sales * p.variable) / 100
    const cost = running + serving + variableCost + oldAssets * (extraCost + (k === 4 ? retrofit : 0))
    const disposal =
      ((buys[k - 4] ?? 0) * (k === 4 ? 1 - reuse : 1) * d.residual +
        (k === 6 ? buys[0] * reuse * oldResidual : 0)) *
      (1 - tax)
    const rollout = (t + 1) / 5
    const savings = saving * rollout
    const internal = internalAsset * rollout
    const internalExpense = (app + overhead) * rollout + internal / 4
    const supportAssets = 0.45 * other + 0.1 * externalSales + 0.4 * extra + serviceAssets + internal
    supportBuy[k] = supportAssets - prevSupport + (supportBuy[k - 4] ?? 0)
    const wc = 0.1 * (other + baseSales + extra - shifted) + serviceWC
    const working = wc - prevWC
    prevWC = wc
    prevSupport = supportAssets
    const da = depreciation + supportAssets / 4,
      capex = buy + supportBuy[k],
      capital = assets + supportAssets + wc
    return {
      cloud,
      ai,
      other,
      otherProfit: (other * p.cloudMargin) / 100,
      baseSales,
      builtShare,
      penetration,
      addRate,
      netShare,
      extra,
      externalSales,
      externalSpend,
      outsourced,
      bundle,
      shifted,
      sales,
      lightSales,
      light,
      subscription,
      outcome,
      savings,
      overhead: internalExpense,
      assets,
      capital,
      da,
      capex,
      working,
      disposal,
      buy,
      cost,
      depreciation,
      active,
      oldUnits,
      oldSales,
      existing,
      output,
      newUnits: units[k],
      unitPrice,
      rentIndex: rent(k),
      running,
      serving,
      variableCost,
      subscriberCost,
      users,
    }
  })
}
