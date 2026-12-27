import React, { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { Sliders } from 'lucide-react';
import { CARRIER_MAP, DATA } from '../data';
import type { CarrierKey } from '../types';
import { ResearchCard } from '../components/Card';
import { EChart } from '../components/EChart';
import { ScopeBadge } from '../components/Badge';

interface Props {
  selectedCarriers: CarrierKey[];
}

export const AiComputeView: React.FC<Props> = ({ selectedCarriers }) => {
  const [capexMode, setCapexMode] = useState<'half' | 'annual'>('half');

  // UE 2.0: Tiered Depreciation + Price Decay + Power/PUE OpEx
  const [investYi, setInvestYi] = useState(250);      // 新增智算 CapEx (亿元)
  const [gpuShare, setGpuShare] = useState(70);       // GPU/服务器占比 (%)，其余为机房土建/液冷
  const [gpuDepYears, setGpuDepYears] = useState(4);  // GPU 折旧年限 (3-5年)
  const [bldgDepYears, setBldgDepYears] = useState(15); // 土建/液冷折旧年限 (10-20年)
  const [utilization, setUtilization] = useState(74); // 上架/计费率 (%)
  const [revYield, setRevYield] = useState(45);       // 首年满载年化收入/CapEx (%)
  const [priceDecay, setPriceDecay] = useState(10);   // 算力租价年衰减率 (%)
  const [powerOpExPct, setPowerOpExPct] = useState(28); // 电费/PUE/运维占收入比 (%)

  const ueCalc = useMemo(() => {
    const gpuCapex = investYi * (gpuShare / 100);
    const bldgCapex = investYi - gpuCapex;
    const annualGpuDep = gpuCapex / gpuDepYears;
    const annualBldgDep = bldgCapex / bldgDepYears;

    const years = [1, 2, 3, 4, 5, 6];
    let cumCash = -investYi;
    let cumEbit = 0;
    let paybackYear: number | null = null;

    const rows = years.map((y) => {
      const decayFactor = Math.pow(1 - priceDecay / 100, y - 1);
      const rev = investYi * (revYield / 100) * (utilization / 100) * decayFactor;
      const powerCost = rev * (powerOpExPct / 100);
      const ebitda = rev - powerCost;
      const dep = (y <= gpuDepYears ? annualGpuDep : 0) + (y <= bldgDepYears ? annualBldgDep : 0);
      const ebit = ebitda - dep;
      const prevCash = cumCash;
      cumCash += ebitda;
      cumEbit += ebit;
      if (paybackYear === null && cumCash >= 0 && ebitda > 0) {
        paybackYear = y - 1 + Math.abs(prevCash) / ebitda;
      }
      return {
        year: y,
        rev: Number(rev.toFixed(1)),
        ebitda: Number(ebitda.toFixed(1)),
        dep: Number(dep.toFixed(1)),
        ebit: Number(ebit.toFixed(1)),
        cumCash: Number(cumCash.toFixed(1)),
        cumEbit: Number(cumEbit.toFixed(1)),
      };
    });

    const y1 = rows[0];
    const blendedDepYears = investYi / (annualGpuDep + annualBldgDep);
    return { rows, y1, blendedDepYears, paybackYear: paybackYear as number | null, annualGpuDep, annualBldgDep };
  }, [investYi, gpuShare, gpuDepYears, bldgDepYears, utilization, revYield, priceDecay, powerOpExPct]);

  // AI Compute Capacity chart (self vs partner vs total-unsplit)
  const computeOption: EChartsOption = useMemo(() => {
    const periods = ['2025H1', '2025FY', '2026H1'];
    const labels: string[] = [];
    const selfVals: (number | null)[] = [];
    const partnerVals: (number | null)[] = [];
    const unsplitVals: (number | null)[] = [];

    selectedCarriers.forEach((ck) => {
      const shortName = CARRIER_MAP[ck].name.replace('中国', '');
      periods.forEach((p) => {
        const r = DATA.aiCompute.find((x) => x.carrier === ck && x.period === p);
        labels.push(`${shortName}\n${p}`);
        if (!r) {
          selfVals.push(null);
          partnerVals.push(null);
          unsplitVals.push(null);
        } else if (r.splitDisclosed) {
          selfVals.push(r.selfOwned);
          partnerVals.push(r.partnerOrAccess ?? 0);
          unsplitVals.push(null);
        } else {
          selfVals.push(null);
          partnerVals.push(null);
          unsplitVals.push(r.total);
        }
      });
    });

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = params as Array<{ seriesName: string; value: number | null; marker: string; axisValue: string }>;
          const lines = [`<b>${list[0].axisValue.replace('\n', ' · ')}</b>`];
          list.forEach((p) => {
            if (p.value != null && p.value > 0) {
              lines.push(`${p.marker} ${p.seriesName}: <b>${p.value}</b> EFLOPS`);
            }
          });
          return lines.join('<br/>');
        },
      },
      legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 56, right: 20, top: 36, bottom: 72 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: '#334155', fontSize: 10.5 } },
      yAxis: { type: 'value', name: 'EFLOPS (FP16)', nameTextStyle: { color: '#64748b', fontSize: 11 }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: [
        { name: '自有智算(已拆分)', type: 'bar', stack: 'cap', barMaxWidth: 36, itemStyle: { color: '#1A6FD4' }, data: selfVals },
        { name: '合作/接入(已拆分)', type: 'bar', stack: 'cap', barMaxWidth: 36, itemStyle: { color: '#93c5fd', borderRadius: [3, 3, 0, 0] }, data: partnerVals },
        { name: '总规模(未披露拆分)', type: 'bar', stack: 'cap', barMaxWidth: 36, itemStyle: { color: '#94a3b8', borderRadius: [3, 3, 0, 0] }, data: unsplitVals },
      ],
    };
  }, [selectedCarriers]);

  // CapEx stacked chart
  const capexOption: EChartsOption = useMemo(() => {
    const periods = capexMode === 'half' ? ['2025H1', '2025H2', '2026H1'] : ['2025FY', '2026P'];
    const labels: string[] = [];
    const aiVals: (number | null)[] = [];
    const otherVals: number[] = [];
    const metaBounds: string[] = [];

    selectedCarriers.forEach((ck) => {
      const shortName = CARRIER_MAP[ck].name.replace('中国', '');
      periods.forEach((p) => {
        const r = DATA.capex.find((x) => x.carrier === ck && x.period === p);
        labels.push(`${shortName}\n${p}`);
        if (!r) {
          aiVals.push(null);
          otherVals.push(0);
          metaBounds.push('');
        } else {
          const ai = r.aiCapex ?? 0;
          aiVals.push(r.aiCapex);
          otherVals.push(Number((r.totalCapex - ai).toFixed(1)));
          metaBounds.push(r.aiBoundType);
        }
      });
    });

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = params as Array<{ dataIndex: number; axisValue: string; seriesName: string; value: number | null; marker: string }>;
          const idx = list[0].dataIndex;
          const b = metaBounds[idx];
          const bLabel = b === 'LOWER_BOUND' ? ' (仅披露下限 >)' : b === 'APPROX' ? ' (估算≈)' : b === 'MISSING' ? ' (算力未披露)' : '';
          const lines = [`<b>${list[0].axisValue.replace('\n', ' · ')}</b>${bLabel}`];
          list.forEach((p) => {
            if (p.value != null) lines.push(`${p.marker} ${p.seriesName}: <b>${p.value.toFixed(1)}</b> 亿`);
          });
          return lines.join('<br/>');
        },
      },
      legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 56, right: 20, top: 36, bottom: 70 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: '#334155', fontSize: 10.5 } },
      yAxis: { type: 'value', name: '亿元', nameTextStyle: { color: '#64748b', fontSize: 11 }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: [
        { name: '其他资本开支', type: 'bar', stack: 'cx', barMaxWidth: 38, itemStyle: { color: '#cbd5e1' }, data: otherVals },
        {
          name: '算力网投资',
          type: 'bar',
          stack: 'cx',
          barMaxWidth: 38,
          itemStyle: { color: '#0f2744', borderRadius: [3, 3, 0, 0] },
          data: aiVals,
          label: {
            show: true,
            position: 'inside',
            color: '#fff',
            fontSize: 10,
            fontWeight: 600,
            formatter: (p) => {
              const v = p.value as number | null;
              if (v == null || v < 60) return '';
              return metaBounds[p.dataIndex] === 'LOWER_BOUND' ? `>${v}` : `${Math.round(v)}`;
            },
          },
        },
      ],
    };
  }, [selectedCarriers, capexMode]);

  const ueChartOption: EChartsOption = useMemo(() => ({
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, itemGap: 14, textStyle: { color: '#475569', fontSize: 11 } },
    grid: { left: 56, right: 20, top: 34, bottom: 56 },
    xAxis: { type: 'category', data: ueCalc.rows.map((r) => `第 ${r.year} 年`), axisLabel: { color: '#475569' } },
    yAxis: { type: 'value', name: '亿元', splitLine: { lineStyle: { color: '#f1f5f9' } } },
    series: [
      {
        name: '累计现金流(未扣资金成本)',
        type: 'line',
        symbolSize: 8,
        lineStyle: { width: 2.5, color: '#1A6FD4' },
        itemStyle: { color: '#1A6FD4' },
        data: ueCalc.rows.map((r) => r.cumCash),
        markLine: { silent: true, lineStyle: { color: '#94a3b8', type: 'dashed' }, data: [{ yAxis: 0 }] },
      },
      {
        name: '累计营业利润(EBIT)',
        type: 'line',
        symbolSize: 8,
        lineStyle: { width: 2.5, color: '#e11d48' },
        itemStyle: { color: '#e11d48' },
        data: ueCalc.rows.map((r) => r.cumEbit),
      },
      {
        name: '当年折旧(分层)',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#f59e0b', opacity: 0.75, borderRadius: [3, 3, 0, 0] },
        data: ueCalc.rows.map((r) => r.dep),
      },
    ],
  }), [ueCalc]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ResearchCard
          title="智算规模：严格区分“已拆分自有/接入”与“仅披露总量”"
          subtitle="单位：EFLOPS (FP16)，防止将未拆分总量误画为自有重资产"
          tier="DISCLOSED"
          scope="已修复移动25H1"
          footnote="已修复原原型将移动 2025H1 总规模 61.3 全部计入自有柱体的 Bug（实际自建 33.3 + 合作/接入 28.0）。需求侧补充：联通 2026H1 标准机架 >115 万架、利用率 >74%、星罗词元调用 1.9 万亿。"
        >
          <EChart option={computeOption} height={320} />
        </ResearchCard>

        <ResearchCard
          title="算力投资占比跃升：传统通信做减法，算力网做加法"
          subtitle="总资本开支与算力网投资拆分（亿元 RMB）"
          tier="DISCLOSED"
          scope={capexMode === 'half' ? '半年节奏' : 'FY25 vs 26P'}
          rightSlot={
            <div className="flex bg-slate-100 p-0.5 rounded-md text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setCapexMode('half')}
                className={`px-2 py-1 rounded cursor-pointer ${capexMode === 'half' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
              >
                半年度
              </button>
              <button
                type="button"
                onClick={() => setCapexMode('annual')}
                className={`px-2 py-1 rounded cursor-pointer ${capexMode === 'annual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
              >
                全年/规划
              </button>
            </div>
          }
          footnote="移动 2026H1 法定披露 CapEx 为 610.0 亿，算力 156 亿占 25.6%；电信 2026H1 按 47.5% 测算算力 153.9 亿；联通 2026P 算力仅披露下限 >35%（>175 亿），故三家 2026P 算力合计应标注 ≥808 亿元。"
        >
          <EChart option={capexOption} height={320} />
        </ResearchCard>
      </div>

      {/* UE 2.0 Interactive Simulator */}
      <ResearchCard
        title="AI 算力 UE 测算器 2.0：加入租价年衰减、分层折旧与电费/PUE 刚性成本"
        subtitle="不再一刀切 3–6 年静态折旧：拆分为 GPU/服务器(3–5年) + 机房土建/液冷(10–20年)，并叠加逐年算力降价曲线"
        tier="ESTIMATED"
        scope="情景压力测试"
        rightSlot={<ScopeBadge text="UE 2.0 · 7参数联动" tone="amber" />}
        footnote="模型公式：第 t 年收入 = CapEx × 首年满载收入比 × 上架率 × (1 − 租价年衰减率)^(t−1)；第 t 年电费/运维 = 收入 × 能耗占比；第 t 年折旧 = (t≤GPU年限 ? GPUCapEx/GPU年限 : 0) + (t≤土建年限 ? 土建CapEx/土建年限 : 0)；动态回收期计入衰减后现金流累积转正时点。默认参数基于纯 AIDC 折旧/盈利水平与行业常识设定，不构成盈利预测。"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-3 bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between text-[12px] font-bold text-slate-800">
              <span className="flex items-center gap-1.5"><Sliders className="w-4 h-4 text-[#0f2744]" /> 模型假设参数</span>
              <span className="text-[10.5px] font-normal text-slate-500">加权折旧约 {ueCalc.blendedDepYears.toFixed(1)} 年</span>
            </div>

            {[
              { label: '新增智算总 CapEx', val: `${investYi} 亿`, min: 50, max: 500, step: 10, cur: investYi, set: setInvestYi },
              { label: 'GPU/服务器占比 (余为土建液冷)', val: `${gpuShare}%`, min: 40, max: 90, step: 5, cur: gpuShare, set: setGpuShare },
              { label: 'GPU 折旧年限 (短周期)', val: `${gpuDepYears} 年`, min: 3, max: 5, step: 1, cur: gpuDepYears, set: setGpuDepYears },
              { label: '土建/液冷折旧年限 (长周期)', val: `${bldgDepYears} 年`, min: 10, max: 20, step: 1, cur: bldgDepYears, set: setBldgDepYears },
              { label: '上架 / 外部变现率', val: `${utilization}%`, min: 35, max: 95, step: 1, cur: utilization, set: setUtilization },
              { label: '首年满载收入 / CapEx', val: `${revYield}%`, min: 25, max: 70, step: 1, cur: revYield, set: setRevYield },
              { label: '算力租价年衰减率', val: `-${priceDecay}% / 年`, min: 0, max: 25, step: 1, cur: priceDecay, set: setPriceDecay },
              { label: '电费/PUE/运维占收比', val: `${powerOpExPct}%`, min: 15, max: 45, step: 1, cur: powerOpExPct, set: setPowerOpExPct },
            ].map((s) => (
              <div key={s.label}>
                <div className="flex justify-between text-[11.5px] mb-0.5">
                  <span className="text-slate-600">{s.label}</span>
                  <span className="font-bold tabular-nums text-slate-900">{s.val}</span>
                </div>
                <input type="range" min={s.min} max={s.max} step={s.step} value={s.cur} onChange={(e) => s.set(Number(e.target.value))} className="w-full accent-[#0f2744]" />
              </div>
            ))}
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="border border-slate-200 rounded-md p-3 bg-white">
                <div className="text-[11px] text-slate-500">第1年分层折旧</div>
                <div className="text-[17px] font-bold text-slate-900 tabular-nums mt-0.5">{ueCalc.y1.dep.toFixed(1)}<span className="text-[11px] font-normal text-slate-500"> 亿</span></div>
                <div className="text-[10px] text-slate-400">GPU {ueCalc.annualGpuDep.toFixed(1)} + 土建 {ueCalc.annualBldgDep.toFixed(1)}</div>
              </div>
              <div className="border border-slate-200 rounded-md p-3 bg-white">
                <div className="text-[11px] text-slate-500">第1年 / 第4年收入</div>
                <div className="text-[17px] font-bold text-slate-900 tabular-nums mt-0.5">{ueCalc.y1.rev.toFixed(1)}<span className="text-[11px] font-normal text-slate-400"> → {ueCalc.rows[3].rev.toFixed(1)}</span></div>
                <div className="text-[10px] text-slate-400">含年衰减 -{priceDecay}%</div>
              </div>
              <div className={`border rounded-md p-3 ${ueCalc.y1.ebit >= 0 ? 'border-rose-200 bg-rose-50/50' : 'border-emerald-200 bg-emerald-50/50'}`}>
                <div className="text-[11px] text-slate-600">第1年 EBIT 贡献</div>
                <div className={`text-[17px] font-bold tabular-nums mt-0.5 ${ueCalc.y1.ebit >= 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {ueCalc.y1.ebit >= 0 ? '+' : ''}{ueCalc.y1.ebit.toFixed(1)}<span className="text-[11px] font-normal"> 亿</span>
                </div>
                <div className="text-[10px] text-slate-500">第6年累计 {ueCalc.rows[5].cumEbit >= 0 ? '+' : ''}{ueCalc.rows[5].cumEbit.toFixed(1)}亿</div>
              </div>
              <div className="border border-slate-200 rounded-md p-3 bg-white">
                <div className="text-[11px] text-slate-500">衰减后动态回收期</div>
                <div className={`text-[17px] font-bold tabular-nums mt-0.5 ${ueCalc.paybackYear != null && ueCalc.paybackYear <= 6 ? 'text-slate-900' : 'text-amber-700'}`}>
                  {ueCalc.paybackYear != null ? `${ueCalc.paybackYear.toFixed(1)} 年` : '>6 年'}
                </div>
                <div className="text-[10px] text-slate-400">对比 GPU 折旧 {gpuDepYears} 年</div>
              </div>
            </div>
            <EChart option={ueChartOption} height={268} />
          </div>
        </div>
      </ResearchCard>
    </div>
  );
};
