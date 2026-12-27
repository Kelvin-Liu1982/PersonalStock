import React, { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import { AlertTriangle, ArrowUpRight, Layers, TrendingDown } from 'lucide-react';
import { CARRIER_MAP, DATA, deltaBgClass, fmtMoneyFromM, fmtPct, unitLabel } from '../data';
import type { CarrierKey, UnitMode } from '../types';
import { ResearchCard } from '../components/Card';
import { EChart } from '../components/EChart';
import { TierBadge } from '../components/Badge';
import type { ViewKey } from '../components/Sidebar';

interface Props {
  selectedCarriers: CarrierKey[];
  unit: UnitMode;
  onNavigate: (v: ViewKey) => void;
}

export const OverviewView: React.FC<Props> = ({ selectedCarriers, unit, onNavigate }) => {
  const signals = DATA.cloudH1Signals.filter((s) => selectedCarriers.includes(s.carrier));
  const hw = DATA.h1WorkingCapital.filter((r) => selectedCarriers.includes(r.carrier));

  const peerCompareOption: EChartsOption = useMemo(() => {
    const items = [
      { name: '阿里云 (FY26)', val: 1581.3, yoy: 34.0, color: '#FF7A00' },
      { name: '天翼云 (2025)', val: 1207.0, yoy: 6.0, color: CARRIER_MAP.telecom.color },
      { name: '移动·算力服务 (2025)*', val: 898.0, yoy: 11.1, color: CARRIER_MAP.mobile.color },
      { name: '联通云 (2025估)', val: 721.7, yoy: 5.2, color: CARRIER_MAP.unicom.color },
      { name: '华为云 (2025含内部)', val: 720.8, yoy: 4.8, color: '#C8102E' },
    ];
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const p = (params as Array<{ dataIndex: number }>)[0];
          const it = items[p.dataIndex];
          return `<b>${it.name}</b><br/>收入规模：${it.val.toFixed(1)} 亿元<br/>同比增速：${it.yoy > 0 ? '+' : ''}${it.yoy}%`;
        },
      },
      grid: { left: 155, right: 92, top: 18, bottom: 26 },
      xAxis: {
        type: 'value',
        axisLabel: { color: '#64748b', fontSize: 11, formatter: '{value} 亿' },
        splitLine: { lineStyle: { color: '#f1f5f9' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: items.map((i) => i.name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: '#1e293b', fontSize: 12, fontWeight: 600 },
      },
      series: [
        {
          type: 'bar',
          barWidth: 20,
          data: items.map((i) => ({
            value: i.val,
            itemStyle: { color: i.color, borderRadius: [0, 4, 4, 0] },
          })),
          label: {
            show: true,
            position: 'right',
            formatter: (p) => {
              const it = items[p.dataIndex];
              return `${it.val.toFixed(0)}亿 (${it.yoy >= 0 ? '+' : ''}${it.yoy}%)`;
            },
            color: '#334155',
            fontSize: 11.5,
            fontWeight: 600,
          },
        },
      ],
    };
  }, []);

  // De-seasonalized H1 vs H1 AR YoY (replaces misleading FY->H1 line!)
  const arH1Option: EChartsOption = useMemo(() => {
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { bottom: 0, itemGap: 16, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 56, right: 20, top: 34, bottom: 54 },
      xAxis: { type: 'category', data: hw.map((r) => CARRIER_MAP[r.carrier].name) },
      yAxis: {
        type: 'value',
        name: unitLabel(unit),
        nameTextStyle: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: '#f1f5f9' } },
      },
      series: [
        {
          name: '2025H1 AR净额',
          type: 'bar',
          barMaxWidth: 32,
          itemStyle: { color: '#cbd5e1', borderRadius: [3, 3, 0, 0] },
          data: hw.map((r) => (unit === 'yi' ? Number((r.ar25H1 / 100).toFixed(1)) : r.ar25H1)),
        },
        {
          name: '2026H1 AR净额',
          type: 'bar',
          barMaxWidth: 32,
          data: hw.map((r) => ({
            value: unit === 'yi' ? Number((r.ar26H1 / 100).toFixed(1)) : r.ar26H1,
            itemStyle: { color: CARRIER_MAP[r.carrier].color, borderRadius: [3, 3, 0, 0] },
          })),
          label: {
            show: true,
            position: 'top',
            fontSize: 10.5,
            fontWeight: 600,
            color: '#e11d48',
            formatter: (p) => {
              const r = hw[p.dataIndex];
              return `+${((r.ar26H1 / r.ar25H1 - 1) * 100).toFixed(1)}%`;
            },
          },
        },
      ],
    };
  }, [hw, unit]);

  return (
    <div className="space-y-5">
      {/* Executive Thesis Banner */}
      <div className="bg-[#0f2744] text-white rounded-lg p-5 border border-[#1a395f]">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="max-w-4xl">
            <div className="text-[10.5px] font-semibold uppercase tracking-widest text-sky-300 mb-1.5">
              核心研究结论 · Cloud & AI Infra (HKEX)
            </div>
            <h3 className="text-[16px] font-bold leading-snug">
              去季节性与扣除 IFRS 16 租赁后，三大运营商云与智算正经历「需求加速、账期真拉长、表观现金流虚高」三大检验。
            </h3>
            <p className="text-[12.5px] text-slate-300 mt-2 leading-relaxed">
              2026H1 三家智算需求齐升（<b>移动</b>算力服务 +14.0% / 智算 +130.1%、<b>电信</b>智算 +95.0%、<b>联通</b>算力 +13.0%），但按同口径 <b>25H1 → 26H1</b> 去季节性比对后，电信与移动应收净额分别真增 <b>+57.6%</b> 与 <b>+45.0%</b>（远超联通 +10.7%）；
              扣除 IFRS 16 租赁负债偿付后，<b>三家 25FY 真实 FCF 均较表观 OCF−CapEx 缩水 37%–41%</b>（移动 -41.2%、电信 -37.6%、联通 -37.2%）。
            </p>
          </div>
          <div className="shrink-0 bg-white/10 rounded-md px-3.5 py-2.5 text-right">
            <div className="text-[10px] text-sky-200 uppercase tracking-wider">数据版本</div>
            <div className="text-[13px] font-bold tabular-nums mt-0.5">{DATA.meta.version}</div>
            <div className="text-[10.5px] text-slate-300 mt-0.5">
              校验 {DATA.validationSummary.passed}/{DATA.validationSummary.total} 通过
            </div>
          </div>
        </div>
      </div>

      {/* 2026H1 Cloud/AI Demand & VAT Comparable Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {signals.map((sig) => {
          const meta = CARRIER_MAP[sig.carrier];
          const fy25 = DATA.financialsHK.find((x) => x.carrier === sig.carrier && x.period === '2025FY')!;
          const realFcf25 = fy25.operatingCashFlow - fy25.capex - (fy25.leasePayment ?? 0);
          const q3 = DATA.hkex2026_9M.find((x) => x.carrier === sig.carrier)!;
          return (
            <div
              key={sig.carrier}
              className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              style={{ borderTop: `3px solid ${meta.color}` }}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-bold text-slate-900">{meta.name}</span>
                    <span className="text-[11px] font-mono text-slate-500">{meta.ticker}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">2026H1 云与智算最新进展</div>
                </div>
                <TierBadge tier="DISCLOSED" />
              </div>

              <div className="bg-slate-50 rounded-md px-3 py-2 border border-slate-100">
                <div className="text-[12.5px] font-bold text-slate-900">{sig.metric}</div>
                <div className="text-[11px] text-slate-600 mt-1">{sig.aiDetail}</div>
              </div>

              <div className="text-[11px] text-slate-600 leading-snug">
                <span className="font-semibold text-slate-800">税改剥离：</span>{sig.vatNote}
              </div>

              <div className="border-t border-slate-100 pt-2.5 mt-auto">
                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  跨期参照基线（区分于主体 26H1）
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500">
                    <span className="px-1 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[9.5px] mr-1">25FY</span>
                    真实FCF <b className="text-slate-800 tabular-nums">{fmtMoneyFromM(realFcf25, unit, 0)}</b>{unitLabel(unit)}
                  </span>
                  <span className="h-3 w-px bg-slate-200 shrink-0" />
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span className="px-1 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[9.5px]">26·9M</span>
                    <span className={`px-1.5 py-0.5 rounded font-semibold tabular-nums ${deltaBgClass(q3.profitYoYPct)}`}>
                      净利 {fmtPct(q3.profitYoYPct, true)}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3 Methodological Signal Cards (Focused strictly on Cloud/AI & Finance) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('quality')}
          className="text-left bg-amber-50/70 hover:bg-amber-50 border border-amber-200 rounded-lg p-4 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-amber-800">
            <span className="flex items-center gap-1.5 text-[12px] font-bold">
              <AlertTriangle className="w-4 h-4" /> 去季节性 DSO：电信/移动跳升最猛
            </span>
            <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:opacity-100" />
          </div>
          <p className="text-[12px] text-amber-900/80 mt-2 leading-relaxed">
            修正 FY→H1 季节性误判后，<b>25H1 → 26H1</b> 同口径：电信 DSO <b>+20.0天</b>、移动 <b>+13.2天</b>，而联通仅 <b>+6.7天</b>。
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('quality')}
          className="text-left bg-sky-50/70 hover:bg-sky-50 border border-sky-200 rounded-lg p-4 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-sky-900">
            <span className="flex items-center gap-1.5 text-[12px] font-bold">
              <Layers className="w-4 h-4" /> IFRS 16 租赁扣除：真实 FCF 显著缩水
            </span>
            <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:opacity-100" />
          </div>
          <p className="text-[12px] text-sky-900/80 mt-2 leading-relaxed">
            2025FY 扣除租赁负债偿付后，移动 FCF 由 <b>820 亿</b>降至 <b>482 亿</b>、电信 <b>447→279 亿</b>、联通 <b>360→226 亿</b>（注：联通 26H1 暂停中息详见 FCF 分配注脚）。
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('cloud')}
          className="text-left bg-slate-100/80 hover:bg-slate-100 border border-slate-300/90 rounded-lg p-4 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-slate-800">
            <span className="flex items-center gap-1.5 text-[12px] font-bold">
              <TrendingDown className="w-4 h-4 text-slate-600" /> 外部对标：云大厂 AI 提速 vs 纯 AIDC 高投入
            </span>
            <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:opacity-100" />
          </div>
          <p className="text-[12px] text-slate-700 mt-2 leading-relaxed">
            阿里云 FY26 增速重启至 <b>+34.0%</b>；纯 AIDC 标杆（万国/世纪互联/润泽）CapEx 强度达 <b>40%–214%</b>、折旧率 <b>21%–29%</b>。
          </p>
        </button>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ResearchCard
          title="阿里云加速反超天翼云，运营商云全年增速放缓至个位数"
          subtitle="云/智算业务年度收入体量与 YoY 增速对比（亿元 RMB）"
          tier="DISCLOSED"
          scope="跨财年注明"
          footnote="*移动2025改披露“算力服务”(含移动云+IDC)898亿(+11.1%)，不可与2024移动云1,004亿直接同比；联通2025为按披露+5.2%估算；阿里云FY26截至2026-03-31；华为云720.8亿含55.4%跨分部交易。"
        >
          <EChart option={peerCompareOption} height={290} />
        </ResearchCard>

        <ResearchCard
          title="去季节性同口径比对：2025H1 vs 2026H1 应收账款净额同比激增"
          subtitle={`严格 H1 对 H1，消除政企 Q4 集中回款季节性伪影（${unitLabel(unit)}）`}
          tier="DISCLOSED"
          scope="同口径同比"
          footnote="来源：三家港股 2025 中报及 2026 中报资产负债表。另在「资产质量与现金流」中展示合并合同资产后的广义应收及 FY 对 FY 长趋势。"
        >
          <EChart option={arH1Option} height={290} />
        </ResearchCard>
      </div>
    </div>
  );
};
