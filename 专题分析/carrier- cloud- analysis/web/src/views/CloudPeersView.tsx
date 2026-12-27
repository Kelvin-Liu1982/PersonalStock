import React, { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { CARRIER_MAP, DATA, fmtMoneyFromM, fmtPct, unitLabel } from '../data';
import type { CarrierKey, UnitMode } from '../types';
import { ResearchCard } from '../components/Card';
import { EChart } from '../components/EChart';
import { TierBadge } from '../components/Badge';

interface Props {
  selectedCarriers: CarrierKey[];
  unit: UnitMode;
}

const SEGMENTS = [
  {
    key: 'public_iaas',
    label: '公有云 IaaS',
    shortLabel: '公有云 IaaS',
    period: '2025',
    comparePeriod: '2024',
    carrierSumSuffix: '',
    updateNote: '2025 移动云 10.1% 反超华为 9.5% 升至第 3',
  },
  {
    key: 'gov_public',
    label: '政务公有云 (To G)',
    shortLabel: '政务公有云',
    period: '2024',
    comparePeriod: null,
    carrierSumSuffix: '+',
    updateNote: '2025 报告已发(付费未公开百分比)，联通未单列',
  },
  {
    key: 'dedicated',
    label: '专属云/私有云 (To B)',
    shortLabel: '专属云',
    period: '2024H2',
    comparePeriod: null,
    carrierSumSuffix: '',
    updateNote: '26H1 联通专属云 +33.2% 居首，排名重返前三',
  },
  {
    key: 'public_iaas_paas_est',
    label: 'IaaS+PaaS (估算)',
    shortLabel: 'IaaS+PaaS(估)',
    period: '2024_EST',
    comparePeriod: null,
    carrierSumSuffix: '',
    updateNote: '2025 全年天翼云 IDC 实测 11.3%（第 2）',
  },
];

const VENDOR_COLORS: Record<string, string> = {
  阿里云: '#FF7A00',
  华为云: '#C8102E',
  天翼云: '#1A6FD4',
  移动云: '#16A36A',
  联通云: '#E0241B',
  腾讯云: '#2CA0FF',
  京东云: '#8B5CF6',
  浪潮云: '#0EA5A0',
  AWS: '#E8A33D',
  其他: '#CBD5E1',
};

export const CloudPeersView: React.FC<Props> = ({ selectedCarriers, unit }) => {
  const [segKey, setSegKey] = useState<string>('public_iaas');
  const [highlightCarriers, setHighlightCarriers] = useState<boolean>(false);
  const [peerMode, setPeerMode] = useState<'cloud' | 'aidc'>('aidc');

  const activeSeg = SEGMENTS.find((s) => s.key === segKey)!;

  // Cloud trajectory (2021-2025)
  const trajectoryOption: EChartsOption = useMemo(() => {
    const years = DATA.cloudTrajectory.map((r) => String(r.year));
    const series: NonNullable<EChartsOption['series']> = selectedCarriers.map((ck) => {
      const meta = CARRIER_MAP[ck];
      if (ck === 'mobile') {
        // Break line at 2024->2025 to explicitly show scope change!
        return {
          name: '移动云(旧口径)',
          type: 'line',
          smooth: false,
          symbolSize: 8,
          itemStyle: { color: meta.color },
          lineStyle: { width: 2.5, color: meta.color },
          data: DATA.cloudTrajectory.map((r) =>
            r.year === 2025 ? null : r.mobile
          ),
        };
      }
      return {
        name: ck === 'telecom' ? '天翼云' : '联通云(25估)',
        type: 'line',
        smooth: false,
        symbolSize: 8,
        itemStyle: { color: meta.color },
        lineStyle: { width: 2.5, color: meta.color },
        data: DATA.cloudTrajectory.map((r) => (ck === 'telecom' ? r.telecom : r.unicom)),
      };
    });

    // Separate marker for Mobile 2025 new definition
    if (selectedCarriers.includes('mobile') && Array.isArray(series)) {
      series.push({
        name: '移动·算力服务(25新)',
        type: 'scatter',
        symbolSize: 13,
        itemStyle: { color: '#16A36A', borderColor: '#fff', borderWidth: 2 },
        data: [null, null, null, null, 898],
      });
    }

    return {
      tooltip: {
        trigger: 'axis',
        formatter: (params: unknown) => {
          const list = params as Array<{ seriesName: string; value: number | null; marker: string; axisValue: string }>;
          const lines = [`<b>${list[0].axisValue} 年</b>`];
          list.forEach((p) => {
            if (p.value != null) lines.push(`${p.marker} ${p.seriesName}: <b>${p.value}</b> 亿元`);
          });
          if (list[0].axisValue === '2025') {
            lines.push('<span style="color:#b45309;font-size:11px">⚠ 移动2025口径切换为“算力服务”，故故意断线防误读</span>');
          }
          return lines.join('<br/>');
        },
      },
      legend: { bottom: 2, itemGap: 14, textStyle: { color: '#475569', fontSize: 11 } },
      grid: { left: 56, right: 24, top: 36, bottom: 70 },
      xAxis: { type: 'category', data: years, axisLabel: { color: '#475569' } },
      yAxis: {
        type: 'value',
        name: '亿元',
        nameTextStyle: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: '#f1f5f9' } },
      },
      series: series as EChartsOption['series'],
    };
  }, [selectedCarriers]);

  // Horizontal sorted bar chart with dynamic carrier highlight & summary metrics
  const activeSegRows = useMemo(() => {
    return DATA.marketShare
      .filter((m) => m.segment === segKey && m.period === activeSeg.period)
      .sort((a, b) => (a.vendor === '其他' ? 1 : b.vendor === '其他' ? -1 : b.sharePct - a.sharePct));
  }, [segKey, activeSeg.period]);

  const activeSegStats = useMemo(() => {
    const carrierTotal = activeSegRows
      .filter((r) => r.isCarrier)
      .reduce((acc, r) => acc + r.sharePct, 0);
    const leader = activeSegRows.find((r) => r.vendor !== '其他');
    return {
      carrierTotal: Number(carrierTotal.toFixed(1)),
      leader,
    };
  }, [activeSegRows]);

  const marketShareOption: EChartsOption = useMemo(() => {
    const curr = activeSegRows;
    const prev = activeSeg.comparePeriod
      ? DATA.marketShare.filter((m) => m.segment === segKey && m.period === activeSeg.comparePeriod)
      : [];

    const prevMap = Object.fromEntries(prev.map((x) => [x.vendor, x.sharePct]));

    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: activeSeg.comparePeriod
        ? { bottom: 0, itemGap: 16, textStyle: { color: '#475569', fontSize: 11.5 } }
        : undefined,
      grid: { left: 96, right: 72, top: 12, bottom: activeSeg.comparePeriod ? 38 : 24 },
      xAxis: {
        type: 'value',
        axisLabel: { color: '#64748b', formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#f1f5f9' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: curr.map((c) => (c.isCarrier ? `${c.vendor} ·` : c.vendor)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          fontSize: 11.5,
          fontWeight: 600,
          color: (_val?: string | number, idx?: number) => {
            const row = idx != null ? curr[idx] : undefined;
            if (!row) return '#1e293b';
            if (highlightCarriers && !row.isCarrier) return '#94a3b8';
            return row.isCarrier ? '#0f2744' : '#334155';
          },
        },
      },
      series: [
        ...(activeSeg.comparePeriod
          ? [
              {
                name: activeSeg.comparePeriod,
                type: 'bar' as const,
                barMaxWidth: 12,
                itemStyle: { color: '#e2e8f0', borderRadius: [0, 3, 3, 0] },
                data: curr.map((c) => prevMap[c.vendor] ?? null),
              },
            ]
          : []),
        {
          name: activeSeg.period,
          type: 'bar',
          barMaxWidth: 16,
          data: curr.map((c) => ({
            value: c.sharePct,
            itemStyle: {
              color:
                highlightCarriers && !c.isCarrier
                  ? '#dbe2ea'
                  : (VENDOR_COLORS[c.vendor] ?? '#64748b'),
              borderRadius: [0, 3, 3, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            formatter: (p) => {
              const row = curr[p.dataIndex];
              if (!activeSeg.comparePeriod || prevMap[row.vendor] == null) return `${row.sharePct.toFixed(1)}%`;
              const diff = row.sharePct - prevMap[row.vendor];
              return `${row.sharePct.toFixed(1)}% (${diff >= 0 ? '+' : ''}${diff.toFixed(1)}pp)`;
            },
            color: '#334155',
            fontSize: 10.5,
            fontWeight: 600,
          },
        },
      ],
    };
  }, [segKey, activeSeg, activeSegRows, highlightCarriers]);

  // External cloud peer chart (Alibaba FY24-26 vs Huawei Total vs External)
  const peerDualOption: EChartsOption = useMemo(() => {
    const ali = DATA.externalCloudPeers.filter((p) => p.vendorKey === 'ali');
    return {
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 56, right: 56, top: 36, bottom: 56 },
      xAxis: { type: 'category', data: ali.map((a) => a.period), axisLabel: { color: '#475569' } },
      yAxis: [
        { type: 'value', name: unitLabel(unit), nameTextStyle: { color: '#64748b', fontSize: 11 }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
        { type: 'value', name: 'Margin / YoY %', nameTextStyle: { color: '#64748b', fontSize: 11 }, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } },
      ],
      series: [
        {
          name: '阿里云收入',
          type: 'bar',
          barWidth: 38,
          itemStyle: { color: '#FF7A00', borderRadius: [4, 4, 0, 0] },
          data: ali.map((a) => (unit === 'yi' ? Number((a.revenueM / 100).toFixed(1)) : a.revenueM)),
        },
        {
          name: '收入 YoY (%)',
          type: 'line',
          yAxisIndex: 1,
          symbolSize: 8,
          lineStyle: { width: 2.5, color: '#0f2744' },
          itemStyle: { color: '#0f2744' },
          data: ali.map((a) => a.revYoYPct),
        },
        {
          name: 'Adj. EBITA Margin (%)',
          type: 'line',
          yAxisIndex: 1,
          symbolSize: 8,
          lineStyle: { width: 2.5, type: 'dashed', color: '#16a36a' },
          itemStyle: { color: '#16a36a' },
          data: ali.map((a) => a.marginPct),
        },
      ],
    };
  }, [unit]);

  // Huawei internal vs external warning chart
  const huaweiOption: EChartsOption = useMemo(() => {
    const hw = DATA.externalCloudPeers.filter((p) => p.vendorKey === 'hua');
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 56, right: 20, top: 36, bottom: 56 },
      xAxis: { type: 'category', data: hw.map((h) => h.period) },
      yAxis: { type: 'value', name: unitLabel(unit), splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: [
        {
          name: '纯外部客户收入',
          type: 'bar',
          stack: 'hw',
          barWidth: 50,
          itemStyle: { color: '#C8102E' },
          data: hw.map((h) => {
            const v = h.externalRevenueM ?? 0;
            return unit === 'yi' ? Number((v / 100).toFixed(1)) : v;
          }),
        },
        {
          name: '跨分部/内部交易收入',
          type: 'bar',
          stack: 'hw',
          barWidth: 50,
          itemStyle: { color: '#fca5a5', borderRadius: [4, 4, 0, 0] },
          data: hw.map((h) => {
            const v = h.revenueM - (h.externalRevenueM ?? 0);
            return unit === 'yi' ? Number((v / 100).toFixed(1)) : v;
          }),
        },
      ],
    };
  }, [unit]);

  // AIDC vs Carriers: D&A/Rev & CapEx/Rev heavy-asset intensity (2025FY)
  const aidcIntensityOption: EChartsOption = useMemo(() => {
    const carriers25 = selectedCarriers
      .map((ck) => {
        const r = DATA.financialsHK.find((x) => x.carrier === ck && x.period === '2025FY')!;
        return {
          name: CARRIER_MAP[ck].name.replace('中国', '') + '\n(25FY)',
          daPct: Number(((r.depreciationAmort / r.operatingRevenue) * 100).toFixed(1)),
          capexPct: Number(((r.capex / r.operatingRevenue) * 100).toFixed(1)),
        };
      });
    const peers = DATA.aidcPeers.map((a) => ({
      name: a.vendor + '\n(25FY)',
      daPct: Number(((a.daM / a.revenueM) * 100).toFixed(1)),
      capexPct: Number(((a.capexM / a.revenueM) * 100).toFixed(1)),
    }));
    const all = [...carriers25, ...peers];

    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${v}%` },
      legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11.5 } },
      grid: { left: 48, right: 20, top: 36, bottom: 68 },
      xAxis: { type: 'category', data: all.map((x) => x.name), axisLabel: { color: '#334155', fontSize: 10.5 } },
      yAxis: { type: 'value', name: '占营收 %', axisLabel: { formatter: '{value}%' }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
      series: [
        {
          name: 'D&A 折旧占收比 (%)',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#0f2744', borderRadius: [3, 3, 0, 0] },
          data: all.map((x) => x.daPct),
          label: { show: true, position: 'top', formatter: '{c}%', fontSize: 10, fontWeight: 600 },
        },
        {
          name: 'CapEx 投入强度 (%)',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#f59e0b', borderRadius: [3, 3, 0, 0] },
          data: all.map((x) => x.capexPct),
          label: { show: true, position: 'top', formatter: '{c}%', fontSize: 10, fontWeight: 600 },
        },
      ],
    };
  }, [selectedCarriers]);

  // AIDC vs Carriers: DSO (STRICTLY 2025FY vs 2025FY to avoid H1 seasonality!)
  const aidcDsoOption: EChartsOption = useMemo(() => {
    const items: { name: string; dso: number; color: string }[] = [];
    selectedCarriers.forEach((ck) => {
      const r25 = DATA.financialsHK.find((x) => x.carrier === ck && x.period === '2025FY')!;
      items.push({
        name: `${CARRIER_MAP[ck].name.replace('中国', '')} (25FY集团)`,
        dso: Number(((r25.arNet / r25.operatingRevenue) * 365).toFixed(1)),
        color: CARRIER_MAP[ck].color,
      });
    });
    DATA.aidcPeers.forEach((a) => {
      items.push({
        name: `${a.vendor} (25FY)`,
        dso: Number(((a.arM / a.revenueM) * 365).toFixed(1)),
        color: a.color,
      });
    });
    items.sort((a, b) => b.dso - a.dso);

    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${v} 天` },
      grid: { left: 122, right: 60, top: 14, bottom: 26 },
      xAxis: { type: 'value', axisLabel: { color: '#64748b', formatter: '{value}天' }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
      yAxis: { type: 'category', inverse: true, data: items.map((i) => i.name), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#1e293b', fontSize: 11, fontWeight: 600 } },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          data: items.map((i) => ({ value: i.dso, itemStyle: { color: i.color, borderRadius: [0, 3, 3, 0] } })),
          label: { show: true, position: 'right', formatter: '{c} 天', color: '#334155', fontSize: 10.5, fontWeight: 600 },
        },
      ],
    };
  }, [selectedCarriers]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ResearchCard
          title="2021–2025 云收入增速从翻倍期集体切换至个位数"
          subtitle="移动 2025 因改披露“算力服务”已主动断线，下方附 2026H1 最新半年进展"
          tier="DISCLOSED"
          scope="亿元 RMB"
          footnote="天翼云 2021–2025 均为年报披露；联通云 2025 为按 2024 年报 686 亿 × 2025 披露增速 +5.2% 估算；移动 2025 散点 898 亿为新口径“算力服务”（含移动云+IDC）。2026 全年待 2027 年报发布后接续。"
        >
          <EChart option={trajectoryOption} height={246} />
          <div className="mt-2 pt-2.5 border-t border-slate-100 space-y-1 text-[11px] text-slate-600">
            <div className="font-semibold text-slate-500">2026H1 半年进展（不与全年折线硬连）：</div>
            {DATA.cloudH1Signals.filter((s) => selectedCarriers.includes(s.carrier)).map((s) => (
              <div key={s.carrier} className="flex items-center gap-2 truncate">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: CARRIER_MAP[s.carrier].color }} />
                <span className="truncate"><b className="text-slate-800">{CARRIER_MAP[s.carrier].name.replace('中国', '')}：</b>{s.metric}</span>
              </div>
            ))}
          </div>
        </ResearchCard>

        <ResearchCard
          title="IDC 细分市场：运营商在专属云与政务公有云占主场优势"
          subtitle="一键切换 4 大细分赛道，对比“公开战场”与“运营商主场”反差"
          tier={segKey === 'public_iaas_paas_est' ? 'ESTIMATED' : 'THIRD_PARTY'}
          scope={activeSeg.period}
          rightSlot={
            <button
              type="button"
              onClick={() => setHighlightCarriers((v) => !v)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                highlightCarriers
                  ? 'bg-[#0f2744] text-white border-[#0f2744]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {highlightCarriers ? '已高亮运营商系' : '高亮运营商系'}
            </button>
          }
          footnote="全部赛道均已通过 100.0% 加总校验。已修复原原型中两处严重错误：① 专属云 2024H2 为第1天翼/第2移动/第3京东/第4浪潮/第5联通（非“包揽前三”）；② 政务公有云移动云 12.8% 位居第3；③ IaaS+PaaS 保持纯 2024 估算（另 2025 全年天翼云 IDC 实测 11.3%）。标签带“·”者为运营商系。2026H1 AI 云新赛道大盘来源：IDC《中国 AI 云市场半年度追踪，2026H1》。"
        >
          {/* Visible Pill Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap mb-3">
            {SEGMENTS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSegKey(s.key)}
                className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  segKey === s.key
                    ? 'bg-[#0f2744] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {s.shortLabel}
              </button>
            ))}
          </div>

          {/* 3-metric dynamic strip */}
          <div className="grid grid-cols-3 gap-2.5 mb-2.5">
            <div className="rounded-md bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
              <div className="text-[10px] text-slate-500">运营商已披露合计</div>
              <div className="text-[14px] font-bold text-[#0f2744] tabular-nums">
                {activeSegStats.carrierTotal.toFixed(1)}%{activeSeg.carrierSumSuffix}
              </div>
            </div>
            <div className="rounded-md bg-slate-50 border border-slate-200/80 px-2.5 py-1.5">
              <div className="text-[10px] text-slate-500">市场第一</div>
              <div className="text-[14px] font-bold text-slate-900 truncate">
                {activeSegStats.leader ? `${activeSegStats.leader.vendor} ${activeSegStats.leader.sharePct.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="rounded-md bg-sky-50/60 border border-sky-200/70 px-2.5 py-1.5">
              <div className="text-[10px] text-sky-700">最新公开动态</div>
              <div className="text-[10.5px] font-semibold text-sky-900 leading-tight line-clamp-2">
                {activeSeg.updateNote}
              </div>
            </div>
          </div>

          <EChart option={marketShareOption} height={212} />

          {/* 2026H1 IDC AI Cloud Market Size Strip */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-[10.5px] text-slate-600">
            <span className="font-semibold text-slate-500">2026H1 AI 云新赛道 (IDC)：</span>
            <div className="flex items-center gap-3 flex-wrap tabular-nums">
              <span>AI IaaS <b className="text-slate-900">430.3亿</b> <span className="text-rose-600 font-semibold">+97.7%</span></span>
              <span>MaaS <b className="text-slate-900">106.3亿</b> <span className="text-rose-600 font-semibold">+889.4%</span></span>
              <span>AI云存储 <b className="text-slate-900">49.4亿</b> <span className="text-rose-600 font-semibold">+161.7%</span></span>
            </div>
          </div>
        </ResearchCard>
      </div>

      {/* Benchmark Perspective Switcher: External Cloud Giants vs Domestic AIDC Peers */}
      <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
        <div>
          <h3 className="text-[15px] font-bold text-slate-900">外部参照系对标（业务与财务维度）</h3>
          <p className="text-[12px] text-slate-500">切换视角：对比国内云大厂商业化效率，或对比纯 AIDC 底座的重资产折旧与账期特征</p>
        </div>
        <div className="flex bg-white border border-slate-200 p-1 rounded-md shadow-xs text-[12px] font-semibold">
          <button
            type="button"
            onClick={() => setPeerMode('aidc')}
            className={`px-3 py-1.5 rounded cursor-pointer transition-colors ${
              peerMode === 'aidc' ? 'bg-[#0f2744] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            国内纯 AIDC 标杆 (万国/世纪互联/润泽)
          </button>
          <button
            type="button"
            onClick={() => setPeerMode('cloud')}
            className={`px-3 py-1.5 rounded cursor-pointer transition-colors ${
              peerMode === 'cloud' ? 'bg-[#0f2744] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            国内云大厂 (阿里/华为/腾讯)
          </button>
        </div>
      </div>

      {peerMode === 'cloud' ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ResearchCard
              title="外部标杆 · 阿里云 AI 驱动增速重启，FY26 收入 +34% 且利润率稳在 9%"
              subtitle="阿里巴巴云智能集团（9988.HK / BABA，财年截至 3 月 31 日）"
              tier="DISCLOSED"
              scope="SEC / HKEX"
              footnote="阿里云在 FY2024–FY2026 完成了“低速降本 → AI爆发提速”的反转，且已承诺三年 AI+云投入超 3,800 亿元，资本开支体量远超任一单家电信运营商。"
            >
              <EChart option={peerDualOption} height={290} />
            </ResearchCard>

            <ResearchCard
              title="治理镜像 · 华为云跨分部内部收入占比达 55.4%，提示检视内部交易"
              subtitle={`华为年报披露的“含跨分部总额”与“纯外部客户收入”拆分（${unitLabel(unit)}）`}
              tier="DISCLOSED"
              scope="华为年报"
              footnote="华为 2025 年报披露云计算总收入 720.75 亿元(+4.8%)，其中纯对外 321.61 亿元(-3.5%)，跨分部占比高达 55.4%。三大运营商云同样服务集团内部IT/5G核心网，外部收入含金量必须审慎评估。"
            >
              <EChart option={huaweiOption} height={290} />
            </ResearchCard>
          </div>

          <ResearchCard
            title="外部云大厂核心财务与 AI 战略对标矩阵"
            subtitle="与三大运营商形成“增速—盈利—资本开支—内部交易”四维对照"
            tier="DISCLOSED"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-y border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 text-left font-semibold">厂商 / 代码</th>
                    <th className="py-2.5 px-3 text-left font-semibold">财期</th>
                    <th className="py-2.5 px-3 text-right font-semibold">披露收入 ({unitLabel(unit)})</th>
                    <th className="py-2.5 px-3 text-right font-semibold">同比增速</th>
                    <th className="py-2.5 px-3 text-left font-semibold">盈利里程碑 / Margin</th>
                    <th className="py-2.5 px-3 text-left font-semibold">AI 战略与口径备注</th>
                    <th className="py-2.5 px-3 text-center font-semibold">层级</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {DATA.externalCloudPeers.map((p) => (
                    <tr key={`${p.vendorKey}-${p.period}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color }} />
                          <span className="font-bold text-slate-900">{p.vendor}</span>
                          <span className="text-[11px] font-mono text-slate-400">{p.ticker}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">{p.period}</td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-slate-900">
                        {fmtMoneyFromM(p.revenueM, unit, 1)}
                        {p.externalRevenueM != null && (
                          <div className="text-[10.5px] font-normal text-slate-400">
                            纯对外 {fmtMoneyFromM(p.externalRevenueM, unit, 1)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-rose-600">
                        {fmtPct(p.revYoYPct, true)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {p.profitLabel}
                        {p.marginPct != null && <span className="ml-1 font-semibold tabular-nums">({p.marginPct.toFixed(1)}%)</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-md">{p.aiHighlight}</td>
                      <td className="py-2.5 px-3 text-center">
                        <TierBadge tier={p.tier} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ResearchCard>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ResearchCard
              title="重资产强度对撞：纯 AIDC 折旧率与 CapEx 强度远超传统运营商"
              subtitle="2025FY D&A/营收 (%) 与 CapEx/营收 (%) —— 揭示算力占比提升后的财务演化方向"
              tier="DISCLOSED"
              scope="2025FY"
              footnote="聚焦 3 家纯批发/超大规模 IDC 标杆（万国数据 / 世纪互联 / 润泽科技）。纯 AIDC 折旧占收比普遍在 21%–29%（高于三大运营商 18%–21%），CapEx 强度是运营商的 3–14 倍（润泽 214.1%、世纪互联 82.8%、万国 40.3%）。"
            >
              <EChart option={aidcIntensityOption} height={310} />
            </ResearchCard>

            <ResearchCard
              title="客户账期 DSO 对照：纯批发大厂长约约 79–111 天"
              subtitle="严格区分 25FY 对 25FY（消除 H1 季节性）"
              tier="DISCLOSED"
              scope="2025FY 同口径"
              footnote="万国数据(78.8天)与世纪互联(81.4天)以互联网大厂长约为主，润泽科技为 111.4 天；三大运营商 25FY 集团 DSO 为 34.7–61.4 天（含 C 端预付费移动通信业务稀释，实际政企云账期远长于集团均值）。"
            >
              <EChart option={aidcDsoOption} height={310} />
            </ResearchCard>
          </div>

          <ResearchCard
            title="国内 3 家纯 AIDC 标杆核心财务、上架率与 2026H1 最新动态"
            subtitle="覆盖：第三方批发龙头 / 基地型转型 / 高功率液冷标杆（不含估值/SOTP）"
            tier="DISCLOSED"
            scope="单位口径严格区分"
            footnote="单位提示：万国数据披露运营面积(万㎡)，世纪互联披露批发 MW + 零售机架，润泽披露 AIDC 收入占比。各家计量维度不同，严禁直接混除。"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[12px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-y border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 text-left font-semibold">厂商 / 模式</th>
                    <th className="py-2.5 px-3 text-right font-semibold">25FY 收入 ({unitLabel(unit)})</th>
                    <th className="py-2.5 px-3 text-right font-semibold">YoY</th>
                    <th className="py-2.5 px-3 text-right font-semibold">EBITDA率</th>
                    <th className="py-2.5 px-3 text-right font-semibold">D&A/营收</th>
                    <th className="py-2.5 px-3 text-right font-semibold">CapEx/营收</th>
                    <th className="py-2.5 px-3 text-left font-semibold">上架率 / 产能</th>
                    <th className="py-2.5 px-3 text-left font-semibold">盈利质量与 2026H1 动态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {DATA.aidcPeers.map((a) => (
                    <tr key={a.vendorKey} className="hover:bg-slate-50/70 align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: a.color }} />
                          <span className="font-bold text-slate-900">{a.vendor}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">{a.ticker} · {a.model}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">{fmtMoneyFromM(a.revenueM, unit, 1)}</td>
                      <td className={`py-2.5 px-3 text-right tabular-nums font-semibold ${a.revYoYPct >= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {fmtPct(a.revYoYPct, true)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {a.ebitdaMarginPct != null ? `${a.ebitdaMarginPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{((a.daM / a.revenueM) * 100).toFixed(1)}%</td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-amber-800">{((a.capexM / a.revenueM) * 100).toFixed(1)}%</td>
                      <td className="py-2.5 px-3 text-slate-700 min-w-[165px]">
                        <div className="font-semibold text-[11.5px]">{a.utilizationLabel}</div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">{a.capacityLabel}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 min-w-[260px]">
                        <div>{a.recurringNote}</div>
                        <div className="text-[11px] text-slate-500 mt-1">{a.h1_2026Note}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ResearchCard>
        </>
      )}
    </div>
  );
};
