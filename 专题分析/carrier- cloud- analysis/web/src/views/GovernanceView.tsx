import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { CARRIER_MAP, DATA } from '../data';
import { ResearchCard } from '../components/Card';
import { ScopeBadge, TierBadge } from '../components/Badge';

export const GovernanceView: React.FC = () => {
  const [tab, setTab] = useState<'checks' | 'fixes' | 'quarantine' | 'dict'>('checks');

  return (
    <div className="space-y-5">
      {/* Summary Header Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] text-slate-500">自动化勾稽校验</div>
          <div className="text-[22px] font-bold text-emerald-700 tabular-nums mt-1">
            {DATA.validationSummary.passed} / {DATA.validationSummary.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">失败项：{DATA.validationSummary.failed}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] text-slate-500">P0 口径修复项</div>
          <div className="text-[22px] font-bold text-slate-900 tabular-nums mt-1">{DATA.reconciliationLog.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">含 4 项 CRITICAL 修复</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] text-slate-500">隔离的非实测示意项</div>
          <div className="text-[22px] font-bold text-amber-700 tabular-nums mt-1">{DATA.quarantinedLegacy.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">已物理移出主图表</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] text-slate-500">主数据源版本</div>
          <div className="text-[16px] font-bold text-[#0f2744] mt-1">{DATA.meta.version}</div>
          <div className="text-[10.5px] text-slate-500 mt-1">{DATA.meta.generatedAt}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2 flex-wrap">
          {[
            { k: 'checks', label: `实时校验灯 (${DATA.validationSummary.total})` },
            { k: 'fixes', label: `P0 修复对账 (${DATA.reconciliationLog.length})` },
            { k: 'quarantine', label: `示意数据隔离区 (${DATA.quarantinedLegacy.length})` },
            { k: 'dict', label: `指标口径字典 (${DATA.dataDictionary.length})` },
          ].map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => setTab(t.k as typeof tab)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold cursor-pointer transition-colors ${
                tab === t.k ? 'bg-[#0f2744] text-white' : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4 overflow-x-auto">
          {tab === 'checks' && (
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 px-3">校验项</th>
                  <th className="py-2 px-3 text-center">状态</th>
                  <th className="py-2 px-3 text-center">级别</th>
                  <th className="py-2 px-3">明细</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {DATA.auditChecks.map((c) => (
                  <tr key={c.name} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3 font-mono text-[11.5px] text-slate-800 whitespace-nowrap">{c.name}</td>
                    <td className="py-2 px-3 text-center">
                      {c.status === 'PASS' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                          <XCircle className="w-3.5 h-3.5" /> FAIL
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <ScopeBadge text={c.severity} tone={c.severity === 'ERROR' ? 'navy' : 'amber'} />
                    </td>
                    <td className="py-2 px-3 text-slate-600 font-mono text-[11px]">{c.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'fixes' && (
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 px-3">ID</th>
                  <th className="py-2 px-3">级别</th>
                  <th className="py-2 px-3">对象</th>
                  <th className="py-2 px-3">修复前</th>
                  <th className="py-2 px-3">修复后</th>
                  <th className="py-2 px-3">证据</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {DATA.reconciliationLog.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800 whitespace-nowrap">{l.id}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <ScopeBadge text={l.severity} tone={l.severity === 'CRITICAL' ? 'rose' : l.severity === 'MAJOR' ? 'amber' : 'navy'} />
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">{l.target}</td>
                    <td className="py-2.5 px-3 text-rose-700/90">{l.before}</td>
                    <td className="py-2.5 px-3 text-emerald-800">{l.after}</td>
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{l.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'quarantine' && (
            <div className="space-y-3">
              <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-[12px] text-amber-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                以下原原型中的数据或图表因缺乏法定披露/权威三方锚点，已从投研主视图物理隔离，严禁与审计财报等权混排。
              </div>
              <table className="w-full text-[12px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 text-left">
                    <th className="py-2 px-3">被隔离项</th>
                    <th className="py-2 px-3">隔离原因</th>
                    <th className="py-2 px-3">后续建议</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {DATA.quarantinedLegacy.map((q) => (
                    <tr key={q.item} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">{q.item}</td>
                      <td className="py-2.5 px-3 text-slate-600">{q.reason}</td>
                      <td className="py-2.5 px-3 text-slate-700">{q.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'dict' && (
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-left">
                  <th className="py-2 px-3">模块</th>
                  <th className="py-2 px-3">字段 Key</th>
                  <th className="py-2 px-3">指标名</th>
                  <th className="py-2 px-3">单位</th>
                  <th className="py-2 px-3">口径定义</th>
                  <th className="py-2 px-3">来源</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {DATA.dataDictionary.map((d) => (
                  <tr key={d.key} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3 font-medium text-slate-700 whitespace-nowrap">{d.module}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[#0f2744] whitespace-nowrap">{d.key}</td>
                    <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">{d.label}</td>
                    <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{d.unit}</td>
                    <td className="py-2 px-3 text-slate-600">{d.definition}</td>
                    <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{d.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Organization & Governance Timeline (Fact-only) */}
      <ResearchCard
        title="组织机制与重大事件时间线（仅保留可溯源事实节点）"
        subtitle="替代原 SVG 两侧被裁切的时间轴"
        tier="DISCLOSED"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {DATA.timeline.map((it, idx) => {
            const meta = CARRIER_MAP[it.carrier];
            return (
              <div key={idx} className="border border-slate-200 rounded-md p-3 bg-slate-50/50">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold tabular-nums" style={{ color: meta.color }}>
                    {it.year}
                  </span>
                  <TierBadge tier={it.tier} label={meta.name.replace('中国', '')} />
                </div>
                <p className="text-[12px] text-slate-700 mt-1.5 leading-snug">{it.event}</p>
              </div>
            );
          })}
        </div>
      </ResearchCard>
    </div>
  );
};
