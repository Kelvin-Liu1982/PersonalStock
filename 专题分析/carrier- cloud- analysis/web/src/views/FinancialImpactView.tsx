import React, { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { CARRIER_MAP, DATA, fmtPct, unitLabel } from '../data';
import type { CarrierKey, UnitMode } from '../types';
import { ResearchCard } from '../components/Card';
import { EChart } from '../components/EChart';
import { ScopeBadge } from '../components/Badge';

interface Props {
  selectedCarriers: CarrierKey[];
  unit: UnitMode;
}

const BRIDGE_INSIGHTS: Record<CarrierKey, string> = {
  telecom:
    '电信 2026H1 集团营业利润下滑 -70.3 亿（-24.6%）：唯一主压是收入端下滑 -124.6 亿（增值税率 6%→9% 影响为主）；五大成本科目全线收缩抵消 +54.3 亿。另有资产及信用减值损失 64.4 亿（同比 +16.2%）。',
  mobile:
    '移动 2026H1 集团营业利润下滑 -123.2 亿（-13.6%）：收入下滑 -57.7 亿叠加终端成本增 -94.0 亿，而全口径折旧摊销稳在 953.7 亿（同比微降 0.4 亿）、人工降本抵消 +21.7 亿。',
  unicom:
    '联通 2026H1 集团营业利润骤降 -65.2 亿（-46.8%）：收入其实正增 +11.6 亿、折旧下降抵消 +3.1 亿；真正击穿利润的是员工薪酬暴增 -55.3 亿（+19.3%），叠加网络运维 -15.4 亿。',
};

export const FinancialImpactView: React.FC<Props> = ({ selectedCarriers, unit }) => {
  const [period, setPeriod] = useState<'2024FY' | '2025FY' | '2026H1'>('2025FY');
  const [bridgeCarrier, setBridgeCarrier] = useState<CarrierKey>('unicom');

  const waterfallOption: EChartsOption = useMemo(() => {
    const b = DATA.h1OpBridge.find((x) => x.carrier === bridgeCarrier)!;
    const scale = (v: number) => (unit === 'yi' ? Number((v / 100).toFixed(1)) : v);

    const startVal = scale(b.rev25H1 - b.opEx25H1);
    const endVal = scale(b.rev26H1 - b.opEx26H1);
    const deltas = [
      { label: '营业收入', delta: scale(b.rev26H1 - b.rev25H1) },
      ...b.items.map((it) => ({
        label: it.label.replace('费用', '').replace('支出', '').replace('成本(终端)', '成本'),
        delta: scale(it.v25 - it.v26),
      })),
    ];

    const categories = ['2025H1\n营业利润', ...deltas.map((d) => d.label), '2026H1\n营业利润'];
    const helper: number[] = [0];
    const positive: (number | null)[] = [null];
    const negative: (number | null)[] = [null];
    const totals: (number | null)[] = [startVal];

    let running = startVal;
    deltas.forEach((d) => {
      if (d.delta >= 0) {
        helper.push(Number(running.toFixed(1)));
        positive.push(d.delta);
        negative.push(null);
        totals.push(null);
        running += d.delta;
      } else {
        running += d.delta;
        helper.push(Number(running.toFixed(1)));
        positive.push(null);
        negative.push(Math.abs(d.delta));
        totals.push(null);
      }
    });
    helper.push(0);
    positive.push(null);
    negative.push(null);
    totals.push(endVal);

    const posColor = '#e11d48';
    const negColor = '#16a36a';

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = params as Array<{ dataIndex: number }>;
          const i = list[0].dataIndex;
          const u = unitLabel(unit);
          if (i === 0) return `<b>2025H1 营业利润</b><br/>${startVal.toLocaleString()} ${u}`;
          if (i === categories.length - 1) return `<b>2026H1 营业利润</b><br/>${endVal.toLocaleString()} ${u}`;
          const d = deltas[i - 1];
          return `<b>${d.label}</b><br/>对营业利润影响：<b>${d.delta >= 0 ? '+' : ''}${d.delta.toLocaleString()}</b> ${u}`;
        },
      },
      grid: { left: 56, right: 20, top: 34, bottom: 66 },
      xAxis: { type: 'category', data: categories, axisLabel: { color: '#334155', fontSize: 10.5, interval: 0, rotate: 12 } },
      yAxis: { type: 'value', name: unitLabel(unit), splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: [
        { name: 'Helper', type: 'bar', stack: 'wf', itemStyle: { color: 'transparent' }, emphasis: { itemStyle: { color: 'transparent' } }, data: helper },
        {
          name: '汇总', type: 'bar', stack: 'wf', barMaxWidth: 42,
          itemStyle: { color: '#0f2744', borderRadius: [3, 3, 0, 0] },
          label: { show: true, position: 'top', fontSize: 10.5, fontWeight: 700, color: '#0f2744' },
          data: totals,
        },
        {
          name: '增厚利润', type: 'bar', stack: 'wf', barMaxWidth: 42,
          itemStyle: { color: posColor, borderRadius: [3, 3, 0, 0] },
          label: { show: true, position: 'top', fontSize: 10, fontWeight: 600, color: posColor, formatter: (p) => (p.value != null ? `+${p.value}` : '') },
          data: positive,
        },
        {
          name: '侵蚀利润', type: 'bar', stack: 'wf', barMaxWidth: 42,
          itemStyle: { color: negColor, borderRadius: [3, 3, 0, 0] },
          label: { show: true, position: 'top', fontSize: 10, fontWeight: 600, color: negColor, formatter: (p) => (p.value != null ? `-${p.value}` : '') },
          data: negative,
        },
      ],
    };
  }, [bridgeCarrier, unit]);

  const pnlOption: EChartsOption = useMemo(() => {
    const rows = DATA.financialsHK.filter((r) => r.period === period && selectedCarriers.includes(r.carrier));
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { bottom: 0, itemGap: 16, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 58, right: 20, top: 34, bottom: 56 },
      xAxis: { type: 'category', data: rows.map((r) => CARRIER_MAP[r.carrier].name) },
      yAxis: { type: 'value', name: unitLabel(unit), splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: [
        { name: 'EBITDA', type: 'bar', barMaxWidth: 34, itemStyle: { color: '#1A6FD4', borderRadius: [3, 3, 0, 0] }, data: rows.map((r) => (unit === 'yi' ? Number((r.ebitda / 100).toFixed(1)) : r.ebitda)) },
        { name: 'D&A 折旧摊销(全口径)', type: 'bar', barMaxWidth: 34, itemStyle: { color: '#f59e0b', borderRadius: [3, 3, 0, 0] }, data: rows.map((r) => (unit === 'yi' ? Number((r.depreciationAmort / 100).toFixed(1)) : r.depreciationAmort)) },
        { name: '归母净利润', type: 'bar', barMaxWidth: 34, itemStyle: { color: '#16A36A', borderRadius: [3, 3, 0, 0] }, data: rows.map((r) => (unit === 'yi' ? Number((r.profitAttributable / 100).toFixed(1)) : r.profitAttributable)) },
      ],
    };
  }, [period, selectedCarriers, unit]);

  const daRatioOption: EChartsOption = useMemo(() => {
    const periods = ['2023FY', '2024FY', '2025FY', '2026H1'];
    return {
      tooltip: { trigger: 'axis', valueFormatter: (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`) },
      legend: { bottom: 0, itemGap: 16, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 48, right: 20, top: 30, bottom: 56 },
      xAxis: { type: 'category', data: periods },
      yAxis: { type: 'value', min: 14, max: 25, axisLabel: { formatter: '{value}%' }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: selectedCarriers.map((ck) => {
        const meta = CARRIER_MAP[ck];
        return {
          name: `${meta.name} D&A/营收`,
          type: 'line',
          symbolSize: 8,
          lineStyle: { width: 2.5, color: meta.color },
          itemStyle: { color: meta.color },
          data: periods.map((p) => {
            if (p === '2023FY') {
              const h = DATA.history2023.find((x) => x.carrier === ck);
              return h && h.depreciationAmort != null
                ? Number(((h.depreciationAmort / h.operatingRevenue) * 100).toFixed(2))
                : null;
            }
            const r = DATA.financialsHK.find((x) => x.carrier === ck && x.period === p);
            return r ? Number(((r.depreciationAmort / r.operatingRevenue) * 100).toFixed(2)) : null;
          }),
        };
      }),
    };
  }, [selectedCarriers]);

  return (
    <div className="space-y-5">
      {/* Scope Warning Strip */}
      <div className="px-4 py-2.5 rounded-lg bg-slate-100 border border-slate-200 text-[12px] text-slate-700 flex items-center justify-between gap-3 flex-wrap">
        <span>
          <b>口径提示：</b>三家未披露云业务独立利润表，以下瀑布桥与 D&A 均为<b>集团合并口径</b>（含传统连接、终端销售与全员人工噪音），用于排除“将集团下滑笼统甩锅给智算折旧”的误判。
        </span>
        <ScopeBadge text="2026税改 6%→9% 扰动已单列" tone="amber" />
      </div>

      {/* Operating Profit Waterfall Bridge */}
      <ResearchCard
        title="2025H1 → 2026H1 集团营业利润同比瀑布桥（精确闭合 · 0 误差）"
        subtitle={`剥离税改压收、终端成本与人工波动，避免将盈利下滑误归因为智算折旧（${unitLabel(unit)}）`}
        tier="DISCLOSED"
        scope={CARRIER_MAP[bridgeCarrier].ticker}
        rightSlot={
          <div className="flex bg-slate-100 p-0.5 rounded-md text-[11.5px] font-semibold">
            {(['telecom', 'mobile', 'unicom'] as const).map((ck) => (
              <button
                key={ck}
                type="button"
                onClick={() => setBridgeCarrier(ck)}
                className={`px-2.5 py-1 rounded cursor-pointer transition-colors ${
                  bridgeCarrier === ck ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {CARRIER_MAP[ck].name.replace('中国', '')}
              </button>
            ))}
          </div>
        }
        footnote="全部成本科目来自三家港股 2026 中报未审计综合收益表，合计金额与披露总营业费用 100% 闭合（PASS）。红增绿减。"
      >
        <EChart option={waterfallOption} height={310} />
        <div className="mt-2 p-3 rounded-md bg-slate-50 border border-slate-200/80 text-[12px] text-slate-700 leading-relaxed">
          <b>核心归因洞察：</b>{BRIDGE_INSIGHTS[bridgeCarrier]}
        </div>
      </ResearchCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ResearchCard
          title="盈利体量结构：全口径 D&A 折旧高达归母净利的 2–4 倍"
          subtitle={`EBITDA vs 全口径 D&A 折旧摊销 vs 归母净利润（${unitLabel(unit)}）`}
          tier="DISCLOSED"
          scope={period}
          rightSlot={
            <div className="flex bg-slate-100 p-0.5 rounded-md text-[11px] font-semibold">
              {(['2024FY', '2025FY', '2026H1'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-2 py-1 rounded cursor-pointer ${period === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
                >
                  {p}
                </button>
              ))}
            </div>
          }
          footnote="已将中国移动 2026H1 D&A 修正为综合收益表全口径(95,370M)，三家完全同口径可比。"
        >
          <EChart option={pnlOption} height={290} />
        </ResearchCard>

        <ResearchCard
          title="2023FY–2026H1 全口径折旧占收比 (D&A / Revenue)"
          subtitle="集团总 D&A/营收 (%)；注意移动曾延长 5G 与动力/房屋年限平滑折旧"
          tier="DISCLOSED"
          scope="4期同口径"
          footnote="后续需持续跟踪 2026H2–2027 智算短折旧资产集中转固是否推升 D&A/Rev 拐点。"
        >
          <EChart option={daRatioOption} height={290} />
        </ResearchCard>
      </div>

      {/* VAT Comparable & Depreciation Policy Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <ResearchCard
          title="折旧会计政策变更与资产分层台账"
          subtitle="识别“拉长折旧年限平滑利润”的会计操作与智算短折旧风险"
          tier="DISCLOSED"
          scope="会计质量追踪"
          className="lg:col-span-7"
        >
          <div className="space-y-2.5">
            {DATA.depreciationPolicyLog.map((d, i) => (
              <div key={i} className="p-3 rounded-md border border-slate-200 bg-slate-50/60 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#0f2744] bg-white px-1.5 py-0.5 rounded border border-slate-200">{d.date}</span>
                    <span className="text-[12px] font-bold text-slate-900">{CARRIER_MAP[d.carrier]?.name ?? '行业'}</span>
                  </div>
                  <div className="text-[12px] text-slate-700 mt-1">{d.change}</div>
                </div>
                <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded shrink-0 max-w-[200px]">
                  {d.impact}
                </div>
              </div>
            ))}
          </div>
        </ResearchCard>

        <ResearchCard
          title="2026 增值税税改剥离 & 1–9M 速览"
          subtitle="仅作轻量跟踪（首三季公告不拆云/智算分表）"
          tier="DISCLOSED"
          className="lg:col-span-5"
        >
          <div className="space-y-2.5">
            {DATA.hkex2026_9M.filter((r) => selectedCarriers.includes(r.carrier)).map((r) => {
              const meta = CARRIER_MAP[r.carrier];
              const sig = DATA.cloudH1Signals.find((s) => s.carrier === r.carrier)!;
              return (
                <div key={r.carrier} className="p-3 rounded-md border border-slate-200 bg-white">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-bold text-slate-900">{meta.name} <span className="text-slate-400 font-mono font-normal text-[11px]">{r.ticker}</span></span>
                    <span className="tabular-nums text-[11px] text-emerald-700 font-semibold">
                      9M营收 {fmtPct(r.revYoYPct, true)} / 净利 {fmtPct(r.profitYoYPct, true)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1">{r.aiCloudNote}</div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5">税改可比：{sig.vatNote}</div>
                </div>
              );
            })}
          </div>
        </ResearchCard>
      </div>
    </div>
  );
};
