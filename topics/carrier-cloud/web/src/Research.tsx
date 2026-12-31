import { useState } from 'react'
import { Download, ExternalLink, BookOpen, ArrowUpRight } from 'lucide-react'
import docs from './research/docs.json'

const topics = [
  [
    '披露边界',
    '三家云、算力和产业数字化口径有交叉。按各自业务范围推演，不能将公布的收入直接排名。',
    '独立云利润、内部使用与对外收费拆分。',
  ],
  [
    '同项目购销',
    '项目底稿按同一客户、服务期和设备规格核对采购及销售。没有匹配采购成本的报价只作为价格样本。',
    '同批设备的交付、上游结算和利用率。',
  ],
  [
    '网络与安全报价',
    '中山医院等项目可拆出算力、网络及安全报价。实际配套数量影响附加收入。',
    '逐项成本及原客户已有专线账单。',
  ],
  [
    '百元云网融合',
    '以 10 台年配一套附加服务、60% 真正新增为例，每百元基础销售带来电信 1.11、移动 0.35、联通 1.15 元经营增利。',
    '样本配置密度和真正新增比例能否外推。',
  ],
  [
    '业务组合',
    '用 2025 年业务规模作基期，分离基础算力、真正新增的附加服务及其余业务。两年利润门槛取集团基期经营利润的 10%。',
    '自建销售比重、替代率与独立分部利润。',
  ],
  [
    '设备生命周期',
    '按代际测算采购、租金衰减、旧卡转推理和处置净回款。存量卡继续收费不保证收回投资。',
    '实际有偿利用率与处置残值。',
  ],
  [
    '运营商成本优势',
    '集采、机房复用和长期合同可以降低风险，合同期不能直接认作保底用量。',
    '同规格同保修的采购比较和最低承诺额。',
  ],
  [
    '按量付费与应用',
    '联通有 GPU 年费和按量报价，三家均有应用或配套算力订单。',
    '同一订单的实际结算量、资源消耗和交付工时。',
  ],
  [
    '复购与有效产出',
    '三家都有政务云跨期复购样本。更新后盈利取决于外部付费产出，不宜将调度规模折为收入。',
    '实际收款与设备占用匹配。',
  ],
  [
    '轻资产替代',
    '自购托管、应用平台、按需 API 和闲置资源分别测算。每转出百元自建订单，试行估算保留 46.75 元服务账单。',
    '存量闲置容量、利用期限及交付成本。',
  ],
  [
    '订阅和渠道',
    '把新增、续费、渠道获客、伙伴分成和实施费用单列，只把替换原账单后的利润差计入组合。',
    '同批付费客户续费和完整成本。',
  ],
  [
    '按结果收费',
    '按合格任务支付已有采购先例。结果收费替代部分订阅，按新旧贡献差额入账。',
    '实际降本、验收通过率与分成比例。',
  ],
  [
    '内部 AI 降本',
    '2030 年三家效率机会合计约 33.64 亿元，模型估计可兑现 11.91 亿元。扣内部平台、设备费用与折旧，基准增利 3.86 亿元。',
    '外包和人工实际少付款，不能只按节省工时确认。',
  ],
  [
    '设备出资归属',
    '在第十阶段剩余对外自建销售上，再分配固定外采、客户购机及合作份额。外采同时计入年费与承诺现值。',
    '设备产权、保底付款、客户转移后的服务留存。',
  ],
  [
    '更新与回款',
    '通信设备会计折旧年限为 5–10 年。其余业务五年更新属于检验情景。政企合同既有预付，又有年度结算。',
    '实际更新周期、免费复用能力及逐笔到账日。',
  ],
]
const groups = ['收入和订单', '单位经济性', '付费与复购', '利润兑现', '投资与回款']
function sourceLabel(url: string, label: string) {
  const reports: Record<string, string> = {
    '1225027302': '电信',
    '1225036280': '移动',
    '1225078768': '联通',
    '1225484689': '电信',
    '1225472195': '移动',
    '1225480058': '联通',
  }
  const carrier = Object.entries(reports).find(([key]) => url.includes(key))?.[1]
  const page = url.split('#page=')[1]
  return (
    (carrier && !label.includes(carrier) ? carrier + ' · ' : '') +
    label +
    (page ? ' · 第 ' + page + ' 页' : '')
  )
}
function download(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function Evidence({ phase, select }: { phase: number; select: (n: number) => void }) {
  const [query, setQuery] = useState('')
  const doc = docs[phase - 1],
    [title, summary, gap] = topics[phase - 1]
  const matches = topics
    .map((t, i) => ({ t, n: i + 1 }))
    .filter(({ t, n }) =>
      [...t, docs[n - 1].content, String(n)].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
  return (
    <div className="evidence">
      <aside className="panel library">
        <input
          type="search"
          aria-label="检索研究底稿"
          placeholder="检索阶段、项目或关键词"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches.length === 0 && <p>没有匹配的底稿</p>}
        {matches.map(({ t, n }) => (
          <button key={n} aria-pressed={phase === n} onClick={() => select(n)}>
            <span>{String(n).padStart(2, '0')}</span>
            {t[0]}
          </button>
        ))}
      </aside>
      <div className="panel paper" key={phase}>
        <div className="eyebrow">
          {groups[Math.floor((phase - 1) / 3)]}　/　阶段 {phase}
        </div>
        <h2>{title}</h2>
        <p>{summary}</p>
        <div className="note">
          <b>待验证</b>　{gap}
        </div>
        <h3>
          <BookOpen size={17} />
          研究底稿
        </h3>
        <div className="actions">
          {doc.files.map((f) => (
            <button
              className="soft"
              key={f.name}
              onClick={() =>
                download(f.name, new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))]))
              }
            >
              <Download size={15} />
              {f.name.endsWith('csv') ? '报价清单 CSV' : '原始工作簿 XLSX'}
            </button>
          ))}
          {doc.content && (
            <button
              className="soft"
              onClick={() => download(title + '.md', new Blob([doc.content], { type: 'text/markdown' }))}
            >
              <Download size={15} />
              研究报告 MD
            </button>
          )}
        </div>
        <p className="muted">
          原始底稿保留各阶段独立假设，调参不会改写历史文件。最终判断以第十五阶段口径为准。
        </p>
        {doc.links.length > 0 ? (
          <>
            <h3>
              <ExternalLink size={16} />
              公开来源 · {doc.links.length}
            </h3>
            <div className="links">
              {doc.links.map(([label, url], i) => (
                <a key={i} href={url} target="_blank" rel="noreferrer">
                  <span>
                    {sourceLabel(url, label)}
                    <small>{url.split('/')[2]}</small>
                  </span>
                  <ArrowUpRight size={15} />
                </a>
              ))}
            </div>
          </>
        ) : (
          <button className="soft" onClick={() => select(3)}>
            查看报价来源 → 阶段 03
          </button>
        )}
        {doc.content && (
          <details>
            <summary>阅读研究报告原文</summary>
            <pre>{doc.content}</pre>
          </details>
        )}
      </div>
    </div>
  )
}
