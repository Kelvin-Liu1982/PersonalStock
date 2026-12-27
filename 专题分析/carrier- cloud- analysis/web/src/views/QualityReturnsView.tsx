import React, { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { CARRIER_MAP, DATA, fmtMoneyFromM, unitLabel } from '../data';
import type { CarrierKey, UnitMode } from '../types';
import { ResearchCard } from '../components/Card';
import { EChart } from '../components/EChart';
import { ScopeBadge } from '../components/Badge';

interface Props {
  selectedCarriers: CarrierKey[];
  unit: UnitMode;
}

export const QualityReturnsView: React.FC<Props> = ({ selectedCarriers, unit }) => {
  // De-seasonalized DSO switcher: H1 vs H1 OR FY vs FY (NEVER mixing FY & H1!)
  const [dsoMode, setDsoMode] = useState<'h1' | 'fy'>('h1');

  const dsoOption: EChartsOption = useMemo(() => {
    if (dsoMode === 'h1') {
      const rows = DATA.h1WorkingCapital.filter((r) => selectedCarriers.includes(r.carrier));
      return {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${Number(v).toFixed(1)} 天` },
        legend: { bottom: 0, itemGap: 16, textStyle: { color: '#475569', fontSize: 11.5 } },
        grid: { left: 54, right: 20, top: 36, bottom: 56 },
        xAxis: { type: 'category', data: rows.map((r) => CARRIER_MAP[r.carrier].name) },
        yAxis: { type: 'value', name: 'DSO (天)', splitLine: { lineStyle: { color: '#f1f5f9' } } },
        series: [
          {
            name: '2025H1 DSO',
            type: 'bar',
            barMaxWidth: 32,
            itemStyle: { color: '#cbd5e1', borderRadius: [3, 3, 0, 0] },
            data: rows.map((r) => Number(((r.ar25H1 / (r.rev25H1 * 2)) * 365).toFixed(1))),
            label: { show: true, position: 'top', formatter: '{c}天', fontSize: 10.5, color: '#64748b' },
          },
          {
            name: '2026H1 DSO',
            type: 'bar',
            barMaxWidth: 32,
            data: rows.map((r) => ({
              value: Number(((r.ar26H1 / (r.rev26H1 * 2)) * 365).toFixed(1)),
              itemStyle: { color: CARRIER_MAP[r.carrier].color, borderRadius: [3, 3, 0, 0] },
            })),
            label: { show: true, position: 'top', formatter: '{c}天', fontSize: 10.5, fontWeight: 700, color: '#0f2744' },
          },
        ],
      };
    }

    const fyPeriods = ['2023FY', '2024FY', '2025FY'];
    return {
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${Number(v).toFixed(1)} 天` },
      legend: { bottom: 0, itemGap: 16, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 54, right: 20, top: 36, bottom: 56 },
      xAxis: { type: 'category', data: fyPeriods },
      yAxis: { type: 'value', name: 'DSO (天)', splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: selectedCarriers.map((ck) => {
        const meta = CARRIER_MAP[ck];
        return {
          name: `${meta.name} (FY)`,
          type: 'line',
          symbolSize: 8,
          lineStyle: { width: 2.5, color: meta.color },
          itemStyle: { color: meta.color },
          data: fyPeriods.map((p) => {
            if (p === '2023FY') {
              const h = DATA.history2023.find((x) => x.carrier === ck)!;
              return Number(((h.arNet / h.operatingRevenue) * 365).toFixed(1));
            }
            const r = DATA.financialsHK.find((x) => x.carrier === ck && x.period === p)!;
            return Number(((r.arNet / r.operatingRevenue) * 365).toFixed(1));
          }),
          label: { show: true, position: 'top', formatter: '{c}天', fontSize: 10, fontWeight: 600 },
        };
      }),
    };
  }, [selectedCarriers, dsoMode]);

  // Credit Loss Allowance & Provision Ratio (Telecom & Unicom)
  const allowanceOption: EChartsOption = useMemo(() => {
    const periods = ['2023FY', '2024FY', '2025FY', '2026H1'];
    const allRows = [...DATA.history2023, ...DATA.financialsHK];
    const getRow = (ck: CarrierKey, p: string) => allRows.find((r) => r.carrier === ck && r.period === p);

    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11 } },
      grid: { left: 56, right: 52, top: 36, bottom: 60 },
      xAxis: { type: 'category', data: periods },
      yAxis: [
        { type: 'value', name: `坏账准备 (${unitLabel(unit)})`, splitLine: { lineStyle: { color: '#f1f5f9' } } },
        { type: 'value', name: '计提率 %', max: 40, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } },
      ],
      series: [
        ...(selectedCarriers.includes('telecom')
          ? [
              {
                name: '电信坏账准备',
                type: 'bar' as const,
                barMaxWidth: 26,
                itemStyle: { color: CARRIER_MAP.telecom.color, borderRadius: [3, 3, 0, 0] },
                data: periods.map((p) => {
                  const r = getRow('telecom', p);
                  return r && r.arAllowance != null
                    ? unit === 'yi' ? Number((r.arAllowance / 100).toFixed(1)) : r.arAllowance
                    : null;
                }),
              },
              {
                name: '电信计提率(%)',
                type: 'line' as const,
                yAxisIndex: 1,
                symbolSize: 7,
                lineStyle: { width: 2, type: 'dashed' as const, color: CARRIER_MAP.telecom.color },
                itemStyle: { color: CARRIER_MAP.telecom.color },
                data: periods.map((p) => {
                  const r = getRow('telecom', p);
                  return r && r.arAllowance != null && r.arGross != null
                    ? Number(((r.arAllowance / r.arGross) * 100).toFixed(1))
                    : null;
                }),
              },
            ]
          : []),
        ...(selectedCarriers.includes('unicom')
          ? [
              {
                name: '联通坏账准备',
                type: 'bar' as const,
                barMaxWidth: 26,
                itemStyle: { color: CARRIER_MAP.unicom.color, borderRadius: [3, 3, 0, 0] },
                data: periods.map((p) => {
                  const r = getRow('unicom', p);
                  return r && r.arAllowance != null
                    ? unit === 'yi' ? Number((r.arAllowance / 100).toFixed(1)) : r.arAllowance
                    : null;
                }),
              },
              {
                name: '联通计提率(%)',
                type: 'line' as const,
                yAxisIndex: 1,
                symbolSize: 7,
                lineStyle: { width: 2, type: 'dashed' as const, color: CARRIER_MAP.unicom.color },
                itemStyle: { color: CARRIER_MAP.unicom.color },
                data: periods.map((p) => {
                  const r = getRow('unicom', p);
                  return r && r.arAllowance != null && r.arGross != null
                    ? Number(((r.arAllowance / r.arGross) * 100).toFixed(1))
                    : null;
                }),
              },
            ]
          : []),
      ],
    };
  }, [selectedCarriers, unit]);

  // IFRS 16 Real FCF vs Apparent FCF (2024FY & 2025FY full year comparable)
  const realFcfOption: EChartsOption = useMemo(() => {
    const periods = ['2024FY', '2025FY'];
    const labels: string[] = [];
    const apparent: number[] = [];
    const real: number[] = [];
    const leaseGap: number[] = [];

    selectedCarriers.forEach((ck) => {
      periods.forEach((p) => {
        const r = DATA.financialsHK.find((x) => x.carrier === ck && x.period === p)!;
        const app = r.operatingCashFlow - r.capex;
        const lp = r.leasePayment ?? 0;
        const rl = app - lp;
        labels.push(`${CARRIER_MAP[ck].name.replace('中国', '')}\n${p}`);
        apparent.push(unit === 'yi' ? Number((app / 100).toFixed(1)) : app);
        real.push(unit === 'yi' ? Number((rl / 100).toFixed(1)) : rl);
        leaseGap.push(unit === 'yi' ? Number((lp / 100).toFixed(1)) : lp);
      });
    });

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = params as Array<{ dataIndex: number; axisValue: string }>;
          const i = list[0].dataIndex;
          const u = unitLabel(unit);
          return `<b>${list[0].axisValue.replace('\n', ' · ')}</b><br/>表观 FCF (OCF−CapEx): <b>${apparent[i]}</b> ${u}<br/>IFRS 16 租赁偿付: <b style="color:#d97706">-${leaseGap[i]}</b> ${u}<br/>真实 FCF: <b style="color:#0f2744">${real[i]}</b> ${u}`;
        },
      },
      legend: { bottom: 0, itemGap: 14, textStyle: { color: '#475569', fontSize: 11 } },
      grid: { left: 58, right: 20, top: 36, bottom: 68 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: '#334155', fontSize: 10.5 } },
      yAxis: { type: 'value', name: unitLabel(unit), splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: [
        { name: '真实FCF (扣租赁后)', type: 'bar', stack: 'fcf', barMaxWidth: 34, itemStyle: { color: '#0f2744' }, data: real },
        { name: 'IFRS 16 租赁偿付(虚高部分)', type: 'bar', stack: 'fcf', barMaxWidth: 34, itemStyle: { color: '#fbbf24', borderRadius: [3, 3, 0, 0] }, data: leaseGap },
      ],
    };
  }, [selectedCarriers, unit]);

  // China Mobile AR Aging stacked bar
  const agingOption: EChartsOption = useMemo(() => {
    const buckets: { key: keyof typeof DATA.mobileArAging[number]; label: string; color: string }[] = [
      { key: 'd0_30', label: '30天内', color: '#94a3b8' },
      { key: 'd31_60', label: '31–60天', color: '#60a5fa' },
      { key: 'd61_90', label: '61–90天', color: '#38bdf8' },
      { key: 'd91_365', label: '91天–1年', color: '#f59e0b' },
      { key: 'over_365', label: '1年以上(高风险)', color: '#e11d48' },
    ];
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11 } },
      grid: { left: 58, right: 20, top: 36, bottom: 66 },
      xAxis: { type: 'category', data: DATA.mobileArAging.map((a) => a.period) },
      yAxis: { type: 'value', name: unitLabel(unit), splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: buckets.map((b) => ({
        name: b.label,
        type: 'bar',
        stack: 'age',
        barMaxWidth: 54,
        itemStyle: { color: b.color },
        data: DATA.mobileArAging.map((a) => {
          const val = a[b.key] as number;
          return unit === 'yi' ? Number((val / 100).toFixed(1)) : val;
        }),
      })),
    };
  }, [unit]);

  const rows = DATA.financialsHK.filter((r) => selectedCarriers.includes(r.carrier));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ResearchCard
          title="DSO 去季节性同口径对比（严禁 FY 与 H1 直接连线）"
          subtitle={
            dsoMode === 'h1'
              ? 'H1 对 H1 同比：电信 +20.0天、移动 +13.2天恶化最陡，联通仅 +6.7天'
              : 'FY 对 FY 趋势：消除 Q4 集中回款季节性扰动'
          }
          tier="DISCLOSED"
          scope={dsoMode === 'h1' ? '25H1 vs 26H1' : '23FY–25FY'}
          rightSlot={
            <div className="flex bg-slate-100 p-0.5 rounded-md text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setDsoMode('h1')}
                className={`px-2 py-1 rounded cursor-pointer ${dsoMode === 'h1' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
              >
                H1同比
              </button>
              <button
                type="button"
                onClick={() => setDsoMode('fy')}
                className={`px-2 py-1 rounded cursor-pointer ${dsoMode === 'fy' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
              >
                FY趋势
              </button>
            </div>
          }
          footnote="已按审查意见修复原 4 期混合连线误判。政企项目通常下半年及 Q4 集中验收回款，H1 期末应收天然偏高。拆回 25H1 vs 26H1 后，真正恶化加速的是电信(+20.0天)与移动(+13.2天)，而非联通(+6.7天)。"
        >
          <EChart option={dsoOption} height={300} />
        </ResearchCard>

        <ResearchCard
          title="真实 FCF 扣除 IFRS 16 租赁负债偿付：表观 FCF 显著虚高"
          subtitle={`堆叠总高 = 表观 FCF (OCF−CapEx)，黄色段 = 被遗漏的租赁现金流出（${unitLabel(unit)}）`}
          tier="DISCLOSED"
          scope="24FY–25FY"
          footnote="IFRS 16 下铁塔/机房/算力租赁本金计入筹资现金流(CFF)。口径注：移动披露为租赁负债“本息”偿付，电信/联通披露为“本金”偿付（已各自单列 leaseScopeNote）。2026H1：电信真实 FCF = 289.8−39.2 = 250.6亿；联通真实 FCF = 88.6−61.6 = 27.0亿（表观虚高超3倍！）；移动 26H1 租赁单列暂未检索到。"
        >
          <EChart option={realFcfOption} height={300} />
        </ResearchCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <ResearchCard
          title="坏账准备激增：联通累计 347.2 亿（30.2%），电信 208.0 亿（22.5%）"
          subtitle={`信用损失准备余额与计提率（${unitLabel(unit)}，Gross − Allowance = Net 0误差勾稽）`}
          tier="DISCLOSED"
          scope="附注实证"
          className="lg:col-span-7"
          footnote="电信 2026H1 利润表“资产及信用减值损失”同步增至 64.4 亿（+16.2% YoY）；联通累计坏账准备 347.2 亿高达半年归母净利的 3.7 倍。"
        >
          <EChart option={allowanceOption} height={285} />
        </ResearchCard>

        <ResearchCard
          title="移动(0941.HK)应收账龄：1 年以上 18 个月翻倍"
          subtitle={`账龄明细（${unitLabel(unit)}）：1 年以上由 93.4 亿升至 189.6 亿`}
          tier="DISCLOSED"
          scope="0941.HK 附注"
          className="lg:col-span-5"
          footnote="全部 3 期账龄合计与资产负债表应收账款净额 0 误差勾稽（PASS）。"
        >
          <EChart option={agingOption} height={285} />
        </ResearchCard>
      </div>

      <ResearchCard
        title="广义应收（AR + 合同资产）、IFRS 16 租赁与真实自由现金流明细"
        subtitle="政企云/DICT 未开票资金沉淀于合同资产，配合租赁负债偿付还原真实造血能力（派息仅作 FCF 分配注脚）"
        tier="DISCLOSED"
        scope="集团合并口径"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[11.5px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-slate-600">
                <th className="py-2.5 px-2.5 text-left font-semibold">公司 · 期间</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">AR净额</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">合同资产</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">广义应收</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">表观FCF</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">IFRS16租赁</th>
                <th className="py-2.5 px-2.5 text-right font-semibold">真实FCF</th>
                <th className="py-2.5 px-2.5 text-center font-semibold">FCF分配注脚</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const meta = CARRIER_MAP[r.carrier];
                const broadAr = r.arNet + (r.contractAssets ?? 0);
                const appFcf = r.operatingCashFlow - r.capex;
                const realFcf = r.leasePayment != null ? appFcf - r.leasePayment : null;
                return (
                  <tr key={`${r.carrier}-${r.period}`} className="hover:bg-slate-50/70">
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: meta.color }} />
                      <span className="font-semibold text-slate-900">{meta.name.replace('中国', '')}</span>
                      <span className="ml-1.5 text-slate-500">{r.period}</span>
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums">{fmtMoneyFromM(r.arNet, unit, 1)}</td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-slate-500">
                      {r.contractAssets != null ? fmtMoneyFromM(r.contractAssets, unit, 1) : '—'}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-slate-900">
                      {fmtMoneyFromM(broadAr, unit, 1)}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-slate-600">{fmtMoneyFromM(appFcf, unit, 1)}</td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-amber-700">
                      {r.leasePayment != null ? `-${fmtMoneyFromM(r.leasePayment, unit, 1)}` : '待补'}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums font-bold text-[#0f2744]">
                      {realFcf != null ? fmtMoneyFromM(realFcf, unit, 1) : '—'}
                    </td>
                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                      {r.dpsValue === 0 ? (
                        <ScopeBadge text="暂停中息" tone="amber" />
                      ) : r.payoutRatioPct != null ? (
                        <span className="text-slate-500">派息率 {r.payoutRatioPct}%</span>
                      ) : (
                        <span className="text-slate-400">中息+5.5%</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-2.5 text-[11px] text-slate-500">
          注：移动(0941.HK)财报未单列合同资产行项，广义应收列暂以 AR 净额计；电信 2025H1 合同资产为 40.3 亿 → 2026H1 为 44.3 亿 (+10.1%)，联通 2025FY 为 11.0 亿 → 2026H1 为 13.4 亿 (+22.3%)。派息信息仅作自由现金流分配注脚，本项目不展开红利估值。
        </div>
      </ResearchCard>
    </div>
  );
};
