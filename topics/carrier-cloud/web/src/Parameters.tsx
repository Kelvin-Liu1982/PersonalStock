import { useState } from 'react'
import { SlidersHorizontal, RotateCcw } from 'lucide-react'
import { companies, defaults, preset, type Params, type Result } from './model'

import { localGroups, notes, type GlobalKey, sharedGroups as groups, type Spec } from './assumptions'
import { initialDrivers, type Drivers } from './forecast'
import docs from './research/docs.json'
type Props = {
  p: Params
  set: (p: Params) => void
  source: (n: number) => void
  idx: number
  setIdx: (i: number) => void
  result: Result
}
const display = (v: number) => Number(v.toFixed(v > 1 ? 2 : 3))
function Field({
  item,
  p,
  set,
  idx,
  source,
}: Pick<Props, 'p' | 'set' | 'idx' | 'source'> & { item: Spec }) {
  const [key, label, unit, min, ceiling, step] = item
  const chosen = p.drivers[idx]
  const read = (s: Params) =>
    key === 'external'
      ? 100 - s.drivers[idx].built
      : key in chosen
        ? s.drivers[idx][key as keyof Drivers]
        : s[key as GlobalKey]
  const value = read(p),
    initial = read(defaults)
  const [phase, location, reason, ...links] = notes(idx)[key]
  const [draft, edit] = useState<string | null>(null)
  const max = ['lease', 'joint', 'customer'].includes(key)
    ? 100 - p.customer - p.lease - p.joint + value
    : ceiling
  const valid = (n: number) => n >= min && n <= max && Math.abs(n / step - Math.round(n / step)) < 1e-6
  function update(v: number) {
    const n = v === display(initial) ? initial : v
    if (key in chosen || key === 'external') {
      const change =
        key === 'external'
          ? { built: v === display(initial) ? initialDrivers[idx].built : 100 - n }
          : { [key]: n }
      set({ ...p, drivers: p.drivers.map((d, i) => (i === idx ? { ...d, ...change } : d)) })
    } else set({ ...p, [key]: n })
  }
  return (
    <div className="field">
      <label>
        {label}
        <span>
          <input
            aria-label={label}
            type="number"
            min={min}
            max={max}
            step={step}
            value={draft ?? display(value)}
            onChange={(e) => {
              edit(e.target.value)
              if (valid(e.target.valueAsNumber)) update(e.target.valueAsNumber)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={() => edit(null)}
          />
          {unit}
        </span>
      </label>
      {draft !== null && (draft === '' || !valid(+draft)) && (
        <small role="alert">
          有效范围 {min}–{max}，步长 {step}
        </small>
      )}
      <input
        type="range"
        aria-label={label + '滑块'}
        min={min}
        max={max}
        step={step}
        disabled={max === min}
        value={value}
        onChange={(e) => update(+e.target.value)}
      />
      <details className="basis">
        <summary aria-label={label + '估算依据'}>
          测试 {min}–{max}
          {unit}　·　依据与来源
        </summary>
        <div>
          参考 {display(initial)}
          {unit}　{location}
          <p>{reason}</p>
          <button className="link" onClick={() => source(phase)}>
            第 {phase} 阶段底稿 ↗
          </button>
          {links.map(([stage, j]) => {
            const [name, url] = docs[stage - 1].links[j]
            return (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {name} ↗
              </a>
            )
          })}
        </div>
      </details>
    </div>
  )
}
export function Parameters(props: Props) {
  const { p, set, source, idx, setIdx, result } = props
  const resetLocal = () =>
    set({ ...p, drivers: p.drivers.map((x, i) => (i === idx ? initialDrivers[i] : x)) })
  return (
    <aside className="panel params">
      <div className="between">
        <h3>
          <SlidersHorizontal size={16} />
          关键假设
        </h3>
        <button className="link" onClick={() => set(defaults)}>
          <RotateCcw size={13} />
          全部重置
        </button>
      </div>
      <div className="seg opSwitch">
        {companies.map(({ name }, i) => (
          <button aria-label={'调整中国' + name} key={i} aria-pressed={idx === i} onClick={() => setIdx(i)}>
            {name}
            {Object.keys(initialDrivers[i]).some(
              (k) => p.drivers[i][k as keyof Drivers] !== initialDrivers[i][k as keyof Drivers],
            )
              ? ' •'
              : ''}
          </button>
        ))}
      </div>
      <div className="live">
        <div className="between">
          <b>中国{result.company.name} · 2030</b>
          <button className="link" onClick={resetLocal}>
            重置本家
          </button>
        </div>
        <div className="between">
          <span>
            经营利润 <b>{result.y.profit.toFixed(2)}</b>
          </span>
          <span>
            现金流 <b>{result.y.cash.toFixed(2)}</b>
          </span>
        </div>
        <div>
          回报 {result.y.roic.toFixed(2)}%　·　{result.pass ? '通过全部门槛' : '尚未通过'}
        </div>
      </div>
      <p className="muted">仅调整当前公司，圆点表示已修改。增速适用 2027–30 年。区间为研究测试范围。</p>
      {localGroups(idx).map((g, i) => (
        <details key={g.name} open={i === 0 || undefined}>
          <summary>{g.name}</summary>
          {g.items.map((item) => (
            <Field key={idx + item[0]} {...props} item={item} />
          ))}
        </details>
      ))}
      <h3 className="shared">三家共用假设</h3>
      {groups.map((g) => (
        <details key={g.name}>
          <summary>{g.name}</summary>
          {g.items.map((item) => (
            <Field key={item[0]} {...props} item={item} />
          ))}
          <p className="muted">
            {g.info}{' '}
            <button className="link" onClick={() => source(g.source)}>
              依据 ↗
            </button>
          </p>
        </details>
      ))}
      <div className="quick">
        <b>复现情景 · 重置所有参数</b>
        <button onClick={() => set({ ...defaults, coverage: 0, release: 0 })}>上期原结构 · 四年更新</button>
        <button onClick={() => set({ ...preset(defaults, 2), intensity: 0.35 })}>
          客户全购 · 每元投入 0.35 元
        </button>
        <button onClick={() => set({ ...preset(defaults, 2), intensity: 0.35, working: 20 })}>
          同上 · 净周转升至 20%
        </button>
      </div>
    </aside>
  )
}
