import { useMemo, useState } from 'react'
import { ArrowRight, ChartNoAxesColumn, Target } from 'lucide-react'
import { companies, defaults, type Params, type Result } from './model'
import {
  alternatives,
  frontier,
  metrics,
  profiles,
  scenario,
  sensitivity,
  shocks,
  solve,
  type Metric,
} from './reverse'
import { notes } from './assumptions'

type Props = {
  p: Params
  idx: number
  setIdx: (i: number) => void
  source: (phase: number) => void
  results: Result[]
  apply: (p: Params) => void
}
const num = (n: number) => n.toFixed(2).replace('-', '−')
const signed = (n: number) => (Math.abs(n) < 0.005 ? '0.00' : (n > 0 ? '+' : '') + num(n))
const clean = (n: number) => +n.toFixed(3)
const tone = (n: number) => (Math.abs(n) < 0.005 ? '' : n > 0 ? 'gain' : 'loss')
const margin = (n: number | null) => (n === null ? '>100%' : n === 2 ? '≤2%' : n.toFixed(1) + '%')
const examples = [
  [
    '需要多项有利条件同时出现',
    '自有约 70.8 / 纳管 118.8 只是容量参照。集采折扣、计费率和持续租价缺少同批设备的结算记录。2025 年企业用户应收中约 29.6% 已超一年，净占款 5% 需要预付或供应商信用支撑。',
    '核对同批采购发票、锁量实收和更新订单。',
  ],
  [
    '利润规模仍是主要障碍',
    '基期经营利润 1,489.32 亿，对应两年各 148.932 亿门槛。深圳外采年费约为资产的 25.7%，能减少首付，但会持续占用利润。订阅与按结果收费缺同批续费及分成资料。',
    '跟踪独立订阅续费、伙伴分成及重复交付成本。',
  ],
  [
    '存在条件路径，现金余量有限',
    '自建份额沿用两家均值，缺产权拆分。托管已有案例，尚未证实可在大量客户购机后保留服务费。政企大客户应收中约 38% 逾期超一年，不能据此推定云业务净占款很低。',
    '同时核验客户购机比例、机房可用余量和项目实际到账。',
  ],
]
const proof = [
  [6, 7, 14, 15],
  [5, 11, 12, 14],
  [9, 10, 14, 15],
]
const reference = companies.map((_, i) => solve(i, scenario(i, defaults, i === 2 ? 1 : 3)))
const profileNotes = [
  '保持右侧设置，只调整其余业务经营利润率。',
  '新增联合测试，非已签订单。以底稿默认值为起点，客户购机 30%，每元投入 0.30 元，净占款 8%，可计费率 90%，采购价为底稿 90%，租金年降 8%，采购成本年降 10%。',
  '复核第十五阶段极限情景。客户购入剩余全部对外自建设备，每元投入 0.354 元，净占款 10%，平台账单留存 25%。',
  '以底稿默认值为起点。云及其余年增速取电信 7%、移动 9%、联通 10%。每元投入 0.20 元，净占款 5%，可计费率 95%，采购价为底稿 76%，租金年降 4%，采购成本年降 16%。',
]
function Ranking({ p, idx, setIdx, source, results }: Props) {
  const [metric, choose] = useState<Metric>('profit')
  const [local, scope] = useState(false)
  const [expanded, expand] = useState(false)
  const rows = useMemo(() => companies.map((_, i) => sensitivity(i, p, local)), [p, local])
  const ranked = (i: number, m: Metric) => [...rows[i]].sort((a, b) => b[m].size - a[m].size)
  const sorted = ranked(idx, metric)
  const scale = Math.max(0.01, sorted[0][metric].size)
  return (
    <section className="panel lens">
      <div className="between">
        <h3>
          <ChartNoAxesColumn size={18} />
          影响最大的参数
        </h3>
        <div className="seg">
          {['研究区间', '当前值附近'].map((s, i) => (
            <button key={s} aria-pressed={local === !!i} onClick={() => scope(!!i)}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <p className="muted">
        单独变动一个参数，比较两端相对当前值的变化。下表显示绝对影响较大的一端及其方向，单位亿元。
      </p>
      <div className="scroll">
        <table className="leaders">
          <thead>
            <tr>
              <th>公司</th>
              {Object.values(metrics).map((m) => (
                <th key={m}>{m}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {companies.map((c, i) => (
              <tr key={i}>
                <td>
                  <button className="link" onClick={() => setIdx(i)}>
                    中国{c.name}
                  </button>
                </td>
                {(Object.keys(metrics) as Metric[]).map((m) => {
                  const a = ranked(i, m)[0],
                    down = Math.abs(a[m].down) >= Math.abs(a[m].up)
                  const impact = down ? a[m].down : a[m].up
                  return (
                    <td key={m}>
                      <button
                        aria-pressed={idx === i && metric === m}
                        onClick={() => {
                          setIdx(i)
                          choose(m)
                        }}
                      >
                        {a.label}
                        <small>
                          {clean(down ? a.low : a.high)}
                          {a.unit}　<b className={tone(impact)}>{signed(impact)}</b>
                        </small>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="between">
        <b>
          中国{companies[idx].name} · 当前 {num(results[idx].y[metric])} 亿
        </b>
        <div className="seg">
          {(Object.keys(metrics) as Metric[]).map((m, j) => (
            <button key={m} aria-pressed={metric === m} onClick={() => choose(m)}>
              {['经营利润', '自由现金流', '五年累计'][j]}
            </button>
          ))}
        </div>
      </div>
      <div className="scroll">
        <div className="tornado">
          <div className="trow muted">
            <span>参数 · 下限至上限</span>
            <span>下限影响</span>
            <span>减少　　　 0 　　　增加</span>
            <span>上限影响</span>
          </div>
          {sorted.slice(0, expanded ? undefined : 6).map((row) => {
            const { down, up } = row[metric]
            return (
              <div key={row.key} className="trow">
                <button onClick={() => source(notes(idx)[row.key][0])}>
                  {row.label} ↗
                  <small>
                    {clean(row.low)}–{clean(row.high)}
                    {row.unit} · 当前 {clean(row.current)}
                  </small>
                </button>
                <b className={tone(down)}>{signed(down)}</b>
                <div className="rail">
                  {[down, up].map((v, j) => (
                    <i
                      key={j}
                      style={{
                        width: (Math.abs(v) / scale) * 50 + '%',
                        left: (v < 0 ? 50 + (v / scale) * 50 : 50) + '%',
                        background: v < 0 ? '#d77d5d' : '#128570',
                        top: j ? 13 : 3,
                      }}
                    />
                  ))}
                </div>
                <b className={tone(up)}>{signed(up)}</b>
              </div>
            )
          })}
        </div>
      </div>
      <div className="between">
        <button className="link" onClick={() => expand(!expanded)}>
          {expanded ? '收起排名' : '展开全部 ' + sorted.length + ' 项'}
        </button>
        <small>上条为下限，下条为上限</small>
      </div>
      <p className="muted">
        {local
          ? '每侧变动研究区间宽度的 10%，按输入步长取整，受参数边界约束。'
          : '收入、算力与成本取底稿区间。投入 0.2–0.8 元、周转 5–20%、折旧及更新 4–10 年、外采年费 25.7–43.2%。超出时纳入当前值。'}{' '}
        订单份额合计不超过
        100%，自建与原外采互补，只排一次。排名受区间宽度影响，端点不代表发生概率或区间内极值。
      </p>
    </section>
  )
}

function Reverse({ idx, p, setIdx, apply, source }: Props) {
  const [selected, pick] = useState<{ path: number; customer: number; intensity: number } | null>(null)
  const [path, choose] = useState(0)
  const comparisons = useMemo(
    () => companies.map((_, i) => profiles.map((_, j) => solve(i, scenario(i, p, j)))),
    [p],
  )
  const anchor = scenario(idx, p, path)
  const grid = useMemo(() => frontier(idx, scenario(idx, p, path)), [idx, p, path])
  const row = grid.customers.indexOf(selected?.customer ?? -1),
    col = grid.intensities.indexOf(selected?.intensity ?? -1)
  const active = selected?.path === path && row >= 0 && col >= 0
  const chosen = active ? grid.rows[row][col] : comparisons[idx][path]
  const { result: r, params: q, within, min } = chosen
  const driver = q.drivers[idx]
  const sample = reference[idx]
  const proofText = examples[idx]
  const trial = shocks(idx, q)
  const fixed = { ...anchor, customer: q.customer, intensity: q.intensity }
  const ways = alternatives(idx, fixed)
  const testMargin = anchor.drivers[idx].cloudMargin
  return (
    <>
      <section id="reverse" className="panel lens">
        <h3>
          <Target size={18} />
          反推五项门槛所需的最低经营利润率
        </h3>
        <p>
          每种情景内固定订单、设备与周转条件，反推云、IDC
          和应用等其余业务在折旧调整前需要的经营利润率。第五阶段参考 6%，研究区间 2%–10%。
        </p>
        <div className="scroll">
          <table className="reverseGrid">
            <thead>
              <tr>
                <th>其余业务</th>
                {profiles.map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparisons.map((list, i) => (
                <tr key={i}>
                  <td>中国{companies[i].name}</td>
                  {list.map((v, j) => (
                    <td key={j}>
                      <button
                        aria-label={companies[i].name + profiles[j]}
                        aria-pressed={!active && i === idx && j === path}
                        className={v.within ? 'inside' : 'outside'}
                        onClick={() => {
                          setIdx(i)
                          choose(j)
                          pick(null)
                        }}
                      >
                        {margin(v.min)}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">
          绿色在研究区间内，棕色超出。每格独立反推，不代表唯一方案或成功概率。精度 0.1 个百分点。超出 10%
          只表示缺口，不能按该利润率套用。固定对照沿用默认假设与当前回报门槛 {p.returnRate}
          %，不跟随其他调参。
        </p>
        <div className="pathNote">
          <b>
            中国{r.company.name} · {profiles[path]}
          </b>
          <p>{profileNotes[path]}</p>
        </div>
        <h3>客户购机比例 × 每元增收固定投入</h3>
        <p className="muted">
          沿用上方情景，点选格子试算两项同时变化。行是剩余自建转客户购机比例，列是其余业务每元增收所需投入。
        </p>
        <div className="scroll">
          <table className="reverseGrid">
            <thead>
              <tr>
                <th>客户购机</th>
                {grid.intensities.map((n) => (
                  <th key={n}>{n} 元</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.rows.map((list, i) => (
                <tr key={i}>
                  <td>{grid.customers[i]}%</td>
                  {list.map((v, j) => (
                    <td key={j}>
                      <button
                        className={v.within ? 'inside' : 'outside'}
                        aria-pressed={
                          q.customer === grid.customers[i] && q.intensity === grid.intensities[j]
                        }
                        onClick={() =>
                          pick({ path, customer: grid.customers[i], intensity: grid.intensities[j] })
                        }
                      >
                        {margin(v.min)}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="reverseResult">
          <div className="between">
            <b>
              客户购机 {q.customer}% · 每元投入 {q.intensity} 元
            </b>
            <button
              className="link"
              onClick={() => {
                pick(null)
                choose(0)
              }}
            >
              返回当前设置
            </button>
          </div>
          <h2>
            {within ? '区间内可过线' : '区间内未通过'} · 需要 {margin(min)}
          </h2>
          <p>
            {chosen.binding.length
              ? '决定门槛的是' + chosen.binding.join('、') + '。'
              : '在区间下限已通过。'}
            下表按{within ? '过线值' : '研究上限'} {driver.cloudMargin}% 复算。2030
            年折旧调整后其余业务经营利润率为 {((100 * r.y.other) / r.y.x.other).toFixed(2)}%。
          </p>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>五项同时满足</th>
                <th>测算值</th>
                <th>门槛</th>
                <th>余量</th>
              </tr>
            </thead>
            <tbody>
              {r.gates.map((g, i) => {
                const unit = i === 1 ? '%' : '亿'
                return (
                  <tr key={i}>
                    <td>
                      {g.name}
                      <small>
                        {
                          [
                            '2029 和 2030 较低值',
                            '2030 年',
                            '2029 和 2030 较低值',
                            '2026–30 年',
                            '2035–38 年',
                          ][i]
                        }
                      </small>
                    </td>
                    <td>
                      {num(g.value)}
                      {unit}
                    </td>
                    <td>
                      {i < 2 ? '≥ ' + clean(g.limit) : '> 0'}
                      {unit}
                    </td>
                    <td className={g.ok ? 'gain' : 'loss'}>
                      {g.ok ? '✓ ' : '× '}
                      {signed(g.value - g.limit)}
                      {i === 1 ? ' 个百分点' : '亿'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="between">
          <p>
            2030 年经营利润 <b>{num(r.y.profit)}</b> 亿，现金流 <b>{num(r.y.cash)}</b> 亿
          </p>
          <button
            className="soft"
            onClick={() => apply({ ...q, drivers: p.drivers.map((d, i) => (i === idx ? driver : d)) })}
          >
            套用{within ? '过线组合' : '上限对照'}并看明细 <ArrowRight size={15} />
          </button>
        </div>
        <p className="muted">
          套用会更新当前公司和三家共用假设，保留另两家的独立参数。单纯浏览不改变模型。
        </p>
      </section>
      <section className="panel lens">
        <h3>保持原利润率，单改哪项能过线？</h3>
        <p className="muted">
          固定选中格子的其他条件，保留该情景原利润率 {testMargin}
          %，逐格扫描下列参数。仅列满足五项条件的网格值，步长之间未验证。
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>单独调整</th>
                <th>起点</th>
                <th>扫描范围 · 步长</th>
                <th>过线区间</th>
              </tr>
            </thead>
            <tbody>
              {ways.map((w) => (
                <tr key={w.label}>
                  <td>{w.label}</td>
                  <td>
                    {clean(w.current)}
                    {w.unit}
                  </td>
                  <td>
                    {w.start}–{w.end}
                    {w.unit} · {w.step}
                  </td>
                  <td className={w.ranges.length ? 'gain' : 'muted'}>
                    {w.ranges
                      .map(({ from, to }) => (from === to ? from : from + '–' + to) + w.unit)
                      .join('、') || '未找到'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel lens">
        <h3>条件稍有变化，还能通过吗？</h3>
        <p className="muted">从选中组合的 {driver.cloudMargin}% 出发，每次只改一项，不重新提高利润率。</p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>单项变化</th>
                <th>2030 利润</th>
                <th>2030 现金流</th>
                <th>五年累计</th>
                <th>检验</th>
              </tr>
            </thead>
            <tbody>
              {trial.map(([label, z]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{num(z.y.profit)}</td>
                  <td>{num(z.y.cash)}</td>
                  <td>{num(z.y.cumulative)}</td>
                  <td className={z.pass ? 'gain' : 'loss'}>{z.pass ? '通过' : '未过'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>现实检验 · 中国{r.company.name}</h3>
        <div className="pathNote">
          <b>{proofText[0]}</b>
          <p>
            固定研究对照采用{profiles[idx === 2 ? 1 : 3]}和 8% 回报门槛，需 {margin(sample.min)}{' '}
            其余业务利润率。
            {sample.within ? (
              <>
                刚过线时五年累计仅 {num(sample.result.y.cumulative)} 亿，若净占款达 20%，降至{' '}
                {num(shocks(idx, sample.params)[0][1].y.cumulative)} 亿。
              </>
            ) : (
              <>
                按利润率上限 10% 计算，两年较低利润仍差{' '}
                {num(sample.result.company.target - sample.result.gates[0].value)} 亿。
              </>
            )}
            {proofText[1]}
          </p>
          <p>{proofText[2]}</p>
        </div>
        <p>
          第六、七阶段的计费率 95%、采购净折扣 35% 和采购年降 16%
          均为改善端假设。第十阶段找到客户自购案例，缺规模化占比。第五阶段的投入测试下限 0.20
          元依赖存量资源复用。公开证据尚不能证明这些有利条件能同时兑现。
        </p>
        <div className="actions">
          {proof[idx].map((n) => (
            <button key={n} className="link" onClick={() => source(n)}>
              阶段 {n} 证据 ↗
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
export function Analysis(props: Props) {
  return (
    <div className="analysis">
      <div className="between jump">
        <b>三家对比 · 每次变动一个参数</b>
        <a className="soft" href="#reverse">
          反推过线组合 ↓
        </a>
      </div>
      <Ranking {...props} />
      <Reverse {...props} />
    </div>
  )
}
