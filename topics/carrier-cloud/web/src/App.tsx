import { useState } from 'react'
import { meta, hkex2026_9M } from '../../data/carrier_cloud_hkex.json'
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesCombined,
  Target,
  ChevronRight,
  Cloud,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react'
import { calculate, compute, defaults, preset, presets, type Params, type Result } from './model'
import { Analysis } from './Analysis'
import { Evidence } from './Research'
import { Parameters } from './Parameters'

const fmt = (n: number, d = 2) => n.toFixed(d).replace('-', '−')
const sign = (n: number) => (n > 0 ? 'gain' : n < 0 ? 'loss' : '')
const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n)
const tickers = ['0728.HK', '0941.HK', '0762.HK']
// Keep the source period and snapshot date available to the workbench's freshness check.
const disclosurePeriods = [...new Set(hkex2026_9M.map(row => row.period.replace('_9M', 'Q3')))]
const operatorColors: Record<string, string> = { 移动: '#2066a4', 电信: '#08786f', 联通: '#72539a' }
// The offline build is also available two directories deeper in web/dist.
const workspace = location.pathname.includes('/web/dist/') ? '../../../../' : '../../'

const baseline = compute(defaults)
const stages = [
  '2029、2030 取较低值',
  '2030 税后回报',
  '2029、2030 取较低值',
  '2026–2030 合计',
  '2035–2038 年均',
]
type Source = (n: number) => void

function Overview({
  analyze,
  results,
  open,
  source,
}: {
  analyze: () => void
  results: Result[]
  open: (i: number) => void
  source: Source
}) {
  const max = Math.max(1, ...results.flatMap((r) => r.years.slice(0, 5).map((y) => Math.abs(y.cash))))
  const totals = results.reduce(
    (a, { y }) => [a[0] + y.profit, a[1] + y.cash, a[2] + y.cumulative],
    [0, 0, 0],
  )
  return (
    <>
      <div className="totals">
        {['2030 经营利润', '2030 自由现金流', '五年累计自由现金流'].map((l, i) => (
          <div key={l}>
            <small>{l} · 合计</small>
            <b>{fmt(totals[i])}</b>
          </div>
        ))}
      </div>
      <div className="cards">
        {results.map(({ company, y, years, pass, gates }, i) => (
          <button
            className="panel carrier"
            style={{ borderTopColor: operatorColors[company.name] }}
            key={i}
            onClick={() => open(i)}
            aria-label={'查看中国' + company.name + '测算'}
          >
            <div className="between">
              <h3>
                <i style={{ background: operatorColors[company.name] }} />
                中国{company.name}
              </h3>
              <small>{tickers[i]}</small>
            </div>
            <div className="pair">
              <div>
                <small>经营利润</small>
                <b className={sign(y.profit)}>{fmt(y.profit)}</b>
              </div>
              <div>
                <small>自由现金流</small>
                <b className={sign(y.cash)}>{fmt(y.cash)}</b>
              </div>
            </div>
            <div className="mini">
              {years.slice(0, 5).map((a) => (
                <div key={a.year} title={a.year + ' 年自由现金流 ' + fmt(a.cash)}>
                  <span
                    style={{
                      height: (Math.abs(a.cash) / max) * 48 + '%',
                      top: a.cash < 0 ? '50%' : 50 - (a.cash / max) * 48 + '%',
                      background: a.cash < 0 ? '#dc866b' : '#23977f',
                    }}
                  />
                  <small>{a.year % 100}</small>
                </div>
              ))}
            </div>
            <div className="constraint">
              {pass
                ? '两年盈利、回报、现金流均达标'
                : gates
                    .map((g, j) => (g.ok ? '' : ['利润', '回报', '现金流', '累计', '更新期'][j]))
                    .filter(Boolean)
                    .join('、') + '未达标'}
            </div>
            <div className="between">
              <span className={'tag ' + (pass ? 'good' : '')}>{pass ? '通过全部门槛' : '尚未通过'}</span>
              <span className="link">
                查看测算 <ArrowRight size={14} />
              </span>
            </div>
          </button>
        ))}
      </div>
      <div className="caption">
        卡片金额为 2030 年增量，柱形为 2026–2030 年自由现金流，共用零线和比例尺。
      </div>
      <section className="panel tests">
        <div className="between">
          <h3>
            第二增长曲线检验{' '}
            <button className="link" onClick={analyze}>
              反推过线条件 →
            </button>
          </h3>
          <small>
            <em className="gain">✓ 达标</em>　<em className="loss">× 未达标</em>
          </small>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>检验条件</th>
                {results.map((r) => (
                  <th key={r.company.name}>中国{r.company.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results[0].gates.map((g, j) => (
                <tr key={j}>
                  <td>
                    {g.name}
                    <small>
                      {stages[j]}
                      {j > 1 ? ' > 0' : ''}
                    </small>
                  </td>
                  {results.map((r, i) => {
                    const t = r.gates[j]
                    return (
                      <td key={i} className={t.ok ? 'gain' : 'loss'}>
                        {t.ok ? '✓' : '×'} {fmt(t.value)}
                        {j === 1 ? '%' : ''}
                        {j < 2 && <small>≥ {j === 0 ? +t.limit.toFixed(3) : t.limit + '%'}</small>}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          五项须同时满足。利润门槛为 2025 年集团经营利润的 10%，回报按新增原值口径资本计算。
          <button className="link" onClick={() => source(5)}>
            口径来源 ↗
          </button>
        </p>
      </section>
    </>
  )
}

type Line = [string, number, string, number]
function Ledger({
  title,
  lines,
  total,
  source,
}: {
  title: string
  lines: Line[]
  total: [string, number]
  source: Source
}) {
  return (
    <div className="panel ledger">
      <h3>{title}</h3>
      {lines.map(([label, amount, formula, phase]) => (
        <div className="entry" key={label}>
          <div>
            {label}{' '}
            <button className="ref" aria-label={label + '来源阶段' + phase} onClick={() => source(phase)}>
              #{phase} ↗
            </button>
            <small>{formula}</small>
          </div>
          <b className={sign(amount)}>{signed(amount)}</b>
        </div>
      ))}
      <div className="between subtotal">
        {total[0]}
        <b>{fmt(total[1])}</b>
      </div>
    </div>
  )
}
function ForecastTable({ r, k, source }: { r: Result; k: number; source: Source }) {
  const y = r.years[k],
    x = y.x
  return (
    <section className="panel audit production">
      <div className="between">
        <h3>收入目标与采购批次</h3>
        <button className="link" onClick={() => source(6)}>
          设备假设 ↗
        </button>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>年份</th>
              <th>云及其余</th>
              <th>智算包</th>
              <th>自建目标</th>
              <th>存量可收</th>
              <th>新购单位</th>
              <th>单位成本</th>
              <th>实际购置</th>
            </tr>
          </thead>
          <tbody>
            {r.years.slice(0, 5).map(({ year, x, retained }, i) => (
              <tr key={year} className={i === k ? 'focusRow' : ''}>
                <td>{year}</td>
                {[x.cloud, x.ai, x.sales, x.existing, x.newUnits, x.unitPrice, x.buy * retained].map(
                  (n, j) => (
                    <td key={j}>{fmt(n)}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        云及其余、智算包为转出前总收入目标。2025 基期分别为 {fmt(r.company.cloud25)} 和{' '}
        {fmt(r.company.ai25)}。自建目标为轻资产替代后、追加出资分配前的增量。
      </p>
      <p>
        <b>{y.year} 年采购</b>　收入缺口 {fmt(Math.max(0, x.sales - x.existing))} ÷ 单位可收{' '}
        {fmt(x.output, 4)} = 新购 {fmt(x.newUnits)} 单位。乘单位成本 {fmt(x.unitPrice, 4)} 和运营商保留比例{' '}
        {fmt(y.retained * 100, 1)}%，实际购置 {fmt(x.buy * y.retained)} 亿。
      </p>
      <p className="muted">
        一个单位代表 2026 年满租年收入 1 亿元的等效产能。租价指数 {fmt(x.rentIndex * 100, 1)}（2026 年为
        100），首三年租赁订单中 50% 锁价保底，推理占产能 30%。存量已覆盖目标时购置为零。
      </p>
      <details>
        <summary>查看在役批次与项目成本</summary>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>采购年</th>
                <th>购置原值</th>
                <th>状态</th>
                <th>本年折旧</th>
                <th>原值留存</th>
              </tr>
            </thead>
            <tbody>
              {r.years.slice(0, k + 1).map((row, i) => (
                <tr key={i}>
                  <td>{row.year}</td>
                  <td>{fmt(row.x.buy * y.retained)}</td>
                  <td>{k - i < 4 ? '正常服务' : '部分转推理'}</td>
                  <td>{fmt(k - i < 4 ? (row.x.buy * y.retained) / 4 : 0)}</td>
                  <td>{fmt((k - i < 4 ? row.x.buy : x.assets - x.depreciation * 4) * y.retained)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          原自建现金成本 {fmt(x.cost)} = 机房网络人工 {fmt(x.running)} ＋ 推理服务 {fmt(x.serving)} ＋
          变动费用 {fmt(x.variableCost)} ＋ 旧机改造运维{' '}
          {fmt(x.cost - x.running - x.serving - x.variableCost)}。
        </p>
        <p>
          原外采销售 {fmt(x.externalSales)}，综合成本 {fmt(x.externalSpend)}。订阅付费户约 {fmt(x.users, 0)}{' '}
          户，获客、交付、推理与支持费用 {fmt(x.subscriberCost, 4)} 亿。
        </p>
        <p className="muted">
          上述成本在追加出资调整前计算。自建设备四年直线折旧，首批 50%
          延长两年推理服务。采购、折旧与处置均按同一保留比例处理。
        </p>
        <div className="actions">
          {[5, 7, 9, 10, 11].map((n) => (
            <button className="link" key={n} onClick={() => source(n)}>
              阶段 {n} ↗
            </button>
          ))}
        </div>
      </details>
    </section>
  )
}
function Cash({
  r,
  p,
  idx,
  setIdx,
  source,
  k,
  year,
}: {
  r: Result
  p: Params
  idx: number
  setIdx: (i: number) => void
  source: Source
  k: number
  year: (k: number) => void
}) {
  const a = r.years[k],
    x = a.x,
    original = baseline[idx].years[k]
  const sensitivity = [
    ['当前设置', p],
    ['其余业务恢复四年周期', { ...p, coverage: 0 }],
    ['每元投入设为 0.35', { ...p, intensity: 0.35 }],
    [
      '智算包年增速取上限',
      { ...p, drivers: p.drivers.map((d) => ({ ...d, aiGrowth: [40, 45, 30][idx] })) },
    ],
    ['计费利用率升至 95%', { ...p, drivers: p.drivers.map((d) => ({ ...d, usage: 95 })) }],
    ['算力租金年降 20%', { ...p, drivers: p.drivers.map((d) => ({ ...d, rentFall: 20 })) }],
    ['自建采购价为底稿 80%', { ...p, drivers: p.drivers.map((d) => ({ ...d, purchase: 80 })) }],
    ['净周转占比 20%', { ...p, working: 20 }],
    ['客户全购其余不变', preset(p, 2)],
  ] as const
  const lim = Math.max(1, ...r.years.map((y) => Math.abs(y.cash)))
  return (
    <>
      <section className="panel timeline">
        <div className="between">
          <div className="seg">
            {baseline.map(({ company }, i) => (
              <button key={i} aria-pressed={idx === i} onClick={() => setIdx(i)}>
                中国{company.name}
              </button>
            ))}
          </div>
          <small>自由现金流 · 亿元</small>
        </div>
        <div className="scroll">
          <div className="bars">
            {r.years.map((y) => {
              const h = (Math.abs(y.cash) / lim) * 37
              return (
                <div key={y.year} className={y.year === k + 2026 ? 'active' : ''}>
                  <i
                    style={{
                      height: h + '%',
                      top: y.cash < 0 ? '50%' : 50 - h + '%',
                      background: y.cash < 0 ? '#d77958' : '#128672',
                    }}
                  />
                  <span style={y.cash < 0 ? { top: 51 + h + '%' } : { bottom: 51 + h + '%' }}>
                    {fmt(y.cash, 1)}
                  </span>
                  <small>{y.year}</small>
                </div>
              )
            })}
          </div>
        </div>
        <p className="muted">
          2030 年后停止扩产，保留到期重置。2035–38 年滚动复用重算后的 2031–34 年采购批次和 2034 年利润。
        </p>
      </section>
      <div className="between subhead">
        <h3>逐项测算 · {a.year}</h3>
        <div className="seg">
          {r.years.slice(0, 5).map((y, i) => (
            <button key={i} aria-pressed={k === i} onClick={() => year(i)}>
              {y.year}
            </button>
          ))}
        </div>
      </div>
      <div className="bridge">
        相对第十五阶段默认值　经营利润 <b>{signed(a.profit - original.profit)}</b>　自由现金流{' '}
        <b>{signed(a.cash - original.cash)}</b>
      </div>
      <ForecastTable r={r} k={k} source={source} />
      <div className="ledgers">
        <Ledger
          title="01　经营利润"
          source={source}
          lines={[
            [
              '其余云、IDC 及应用',
              a.other,
              fmt(x.other) +
                ' × ' +
                p.drivers[idx].cloudMargin +
                '% ＋ 折旧差 ' +
                fmt(a.daSaving) +
                ' × ' +
                p.pass +
                '%',
              15,
            ],
            [
              '原自建算力',
              a.originalBuilt,
              '销售 ' + fmt(x.sales) + ' − 现金费用 ' + fmt(x.cost) + ' − 折旧 ' + fmt(x.depreciation),
              10,
            ],
            [
              '原外采及合作',
              x.outsourced,
              '基础销售 ' +
                fmt(x.baseSales) +
                ' × 外采 ' +
                fmt(100 - x.builtShare * 100, 1) +
                '% − 成本 ' +
                fmt(x.externalSpend),
              5,
            ],
            ['云网附加贡献', x.bundle, '净增收 ' + fmt(x.extra) + '，扣交付、让价与折旧', 4],
            ['轻资产替代', x.light, '自建转出 ' + fmt(x.shifted) + '，留存账单 ' + fmt(x.lightSales), 10],
            ['软件订阅调整', x.subscription, '独立订阅利润减原范围贡献', 11],
            ['按结果收费调整', x.outcome, '替换客户新旧贡献差，扣团队费用', 12],
            [
              '内部净降本',
              a.internal,
              '兑现 ' + fmt(a.savings) + ' − 平台、设备和折旧 ' + fmt(x.overhead),
              13,
            ],
            [
              '出资结构变化',
              a.shift,
              '移交损益 ' +
                fmt(-a.originalBuilt * a.transfer) +
                ' ＋ 平台 ' +
                fmt(a.platformProfit) +
                ' ＋ 外采节约 ' +
                fmt(a.outsourcedSaving) +
                ' − 年费 ' +
                fmt(a.rental),
              14,
            ],
          ]}
          total={['增量经营利润', a.profit]}
        />
        <Ledger
          title="02　自由现金流"
          source={source}
          lines={[
            ['经营利润', a.profit, '外销贡献 ＋ 内部降本，已剔除内部结算', 13],
            ['所得税', -a.incomeTax, '仅正经营利润计税 25%', 14],
            [
              '加回折旧',
              a.depreciation,
              '原 ' +
                fmt(x.da) +
                ' − 设备折旧减少 ' +
                fmt(x.depreciation * (1 - a.retained)) +
                ' ＋ 平台 ' +
                fmt(a.platformDA) +
                ' − 其余折旧差 ' +
                fmt(a.daSaving),
              15,
            ],
            [
              '自建设备购置',
              -x.buy * a.retained,
              '原采购 ' + fmt(x.buy) + ' × 净投入比例 ' + fmt(a.retained * 100, 1) + '%',
              14,
            ],
            [
              '其余业务扩产',
              -a.expansion,
              '当年增收 ' + fmt(x.other - (r.years[k - 1]?.x.other ?? 0)) + ' × ' + p.intensity + ' 元',
              15,
            ],
            ['其余业务更新', -a.replacement, '按购置批次到期重置，调整覆盖率 ' + p.coverage + '%', 15],
            [
              '其他配套及内部投资',
              -(x.capex - x.buy - a.oldBuy + a.platformBuy),
              '原配套及内部 ' + fmt(x.capex - x.buy - a.oldBuy) + ' ＋ 客户平台 ' + fmt(a.platformBuy),
              14,
            ],
            [
              '净营运资本变动',
              -a.working,
              '原 ' +
                fmt(x.working) +
                ' ＋ 平台 ' +
                fmt(a.platformChange) +
                ' ＋ 周转调整 ' +
                fmt(a.workingChange),
              15,
            ],
            ['设备处置净回款', a.proceeds, '原回款 ' + fmt(x.disposal) + ' × 净投入比例', 6],
          ]}
          total={['增量自由现金流', a.cash]}
        />
      </div>
      <section className="panel audit">
        <h3>03　资本回报与收入依据</h3>
        <p>
          税后经营利润 <b>{fmt(a.nopat)}</b> ÷ 经济资本 <b>{fmt(a.capital)}</b> = <b>{fmt(a.roic)}%</b>
        </p>
        <p className="muted">
          经济资本 = 原投入 {fmt(x.capital)} − 原值减少 {fmt(x.assets * (1 - a.retained))} ＋ 平台与外采承诺{' '}
          {fmt(a.commitment)} ＋ 周转及原值差 {fmt(a.workingBalance + x.other * (p.intensity - 0.45))}。
        </p>
        <p className="muted">
          新增基础算力 {fmt(x.baseSales)} × 自建比重 {fmt(x.builtShare * 100)}% − 轻资产转出{' '}
          {fmt(x.shifted)} = 原自建销售 {fmt(x.sales)}。
        </p>
        <p className="muted">
          新增基础算力 {fmt(x.baseSales)} × 融合渗透率 {fmt(x.penetration * 100)}% × 附加率{' '}
          {fmt(x.addRate * 100)}% × 真正新增 {fmt(x.netShare * 100)}% = 附加净增收 {fmt(x.extra)}。
          <button className="link" onClick={() => source(5)}>
            收入底稿 ↗
          </button>
        </p>
        <p className="muted">
          重算公式对应第十三阶段「{r.company.name}重算」13、18–33 行，「订阅」26–29 行，「结果」14、18
          行，「合并」7–25 行。出资与折旧分别按第十四、十五阶段重算。各项按未舍入金额相加。
        </p>
      </section>
      <section className="panel audit">
        <h3>单项敏感性 · 中国{r.company.name}</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>其余参数保持当前值</th>
                <th>2030 利润</th>
                <th>2030 现金流</th>
                <th>五年累计</th>
                <th>检验</th>
              </tr>
            </thead>
            <tbody>
              {sensitivity.map(([l, params]) => {
                const z = calculate(idx, params)
                return (
                  <tr key={l}>
                    <td>{l}</td>
                    <td>{fmt(z.y.profit)}</td>
                    <td>{fmt(z.y.cash)}</td>
                    <td>{fmt(z.y.cumulative)}</td>
                    <td>{z.pass ? '通过' : '未过'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

const nav = ['增长判断', '盈利与现金流', '业务证据', '敏感性与反推']
const icons = [ChartNoAxesCombined, Wallet, BookOpen, Target]
export default function App() {
  const [view, change] = useState(0),
    [p, set] = useState(defaults),
    [idx, setIdx] = useState(0),
    [phase, select] = useState(15)
  const [k, year] = useState(4),
    [origin, remember] = useState({ view: 0, scroll: 0 })
  const results = compute(p),
    passed = results.filter((r) => r.pass)
  const mode = presets.findIndex(
    (t) => t.lease === p.lease && t.customer === p.customer && t.joint === p.joint,
  )
  const navigate = (v: number) => {
    change(v)
    window.scrollTo(0, 0)
  }
  const source = (n: number) => {
    remember({ view, scroll: window.scrollY })
    select(n)
    navigate(2)
  }
  const back = () => {
    change(origin.view)
    requestAnimationFrame(() => window.scrollTo(0, origin.scroll))
  }
  const title = passed.length
    ? passed.map((r) => '中国' + r.company.name).join('、') + '在当前假设下通过检验'
    : '三家均未通过第二增长曲线检验'
  return (
    <>
      <header className="ui-shell">
        <div className="ui-bar">
          <div className="ui-path">
            <Cloud size={22} strokeWidth={1.8} aria-hidden="true" />
            <a href={workspace + 'index.html'}>投研工作台</a><i>/</i>专题分析<i>/</i><b>通信运营商</b>
          </div>
          <div className="ui-tools">
            <a href={workspace + 'topics/carrier-comparison/carriers.html'}>运营商横向对比 ↗</a>
          </div>
        </div>
        <div className="ui-heading">
          <h1 className="ui-title">运营商云与智算 <span>第二增长曲线研究</span></h1>
          <span className="ui-meta" title={'港股底稿生成时间 ' + meta.generatedAt}>
            港股披露 {disclosurePeriods.join(' / ')} · 资料截至 2026.12.27
          </span>
        </div>
      </header>
      <main className="ui-shell">
        <nav className="ui-tabs" aria-label="研究视图">
          {[0, 1, 3, 2].map((i) => {
            const name = nav[i]
            const Icon = icons[i]
            return (
              <button
                key={i}
                aria-pressed={view === i}
                onClick={() => (i === 2 && view !== 2 ? source(phase) : navigate(i))}
              >
                <Icon size={16} />
                {name}
              </button>
            )
          })}
        </nav>
        <div className="between intro">
          <div>
            <div className="eyebrow">{view === 2 ? '研究档案　 /　 01 – 15' : '2030E　 /　 增量测算'}</div>
            <h2 className="ui-chapter" aria-live="polite">
              {
                [
                  title,
                  '中国' + results[idx].company.name + ' · 从经营利润到自由现金流',
                  '业务证据与模型来源',
                  '哪些条件能让第二增长曲线成立？',
                ][view]
              }
            </h2>
            <p>
              {view === 2
                ? '从项目合同、公开披露追溯到各阶段的测算假设。'
                : '相对 2025 年新增贡献，含内部 AI 净降本。金额单位为人民币亿元，均为情景测算。'}
            </p>
          </div>
          {view === 2 ? (
            <button className="soft" onClick={back}>
              ← 返回{nav[origin.view]}
            </button>
          ) : (
            <a href="#parameters" className="mobile soft">
              <SlidersHorizontal size={15} />
              调参
            </a>
          )}
        </div>
        {view === 2 ? (
          <Evidence phase={phase} select={select} />
        ) : (
          <>
            <div className="scenario panel">
              <div className="actions">
                <b>出资情景</b>
                <div className="seg">
                  {presets.map((t, i) => (
                    <button key={i} aria-pressed={mode === i} onClick={() => set(preset(p, i))}>
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
              <button className="link" onClick={() => source(14)}>
                情景定义 <ChevronRight size={14} />
              </button>
              <p>
                {mode < 0 ? '自定义 · ' : ''}剩余对外自建订单中，固定外采 {p.lease}%、客户购机 {p.customer}
                %、合资 {p.joint}%。切换仅改变这三项，其他参数保留。
              </p>
            </div>
            <div className="workspace">
              <div className="content">
                {view === 0 ? (
                  <Overview
                    analyze={() => navigate(3)}
                    results={results}
                    open={(i) => {
                      setIdx(i)
                      navigate(1)
                    }}
                    source={source}
                  />
                ) : view === 3 ? (
                  <Analysis
                    p={p}
                    results={results}
                    idx={idx}
                    setIdx={setIdx}
                    source={source}
                    apply={(next) => {
                      set(next)
                      navigate(1)
                    }}
                  />
                ) : (
                  <Cash
                    k={k}
                    year={year}
                    r={results[idx]}
                    p={p}
                    idx={idx}
                    setIdx={setIdx}
                    source={source}
                  />
                )}
              </div>
              <div id="parameters">
                <Parameters
                  p={p}
                  set={set}
                  source={source}
                  idx={idx}
                  setIdx={setIdx}
                  result={results[idx]}
                />
                <a href="#root" className="mobile soft">
                  返回结果 ↑
                </a>
              </div>
            </div>
          </>
        )}
        <footer>
          研究模型 · 第十五阶段　 /　 2026
          年采用过渡基数，后续收入、采购批次及项目成本动态推算，参数仅在本页生效。未单独披露的业务数据按估算处理。
        </footer>
      </main>
    </>
  )
}
