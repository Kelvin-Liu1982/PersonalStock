import React from 'react';
import {
  LayoutDashboard,
  Cloud,
  Cpu,
  TrendingDown,
  ShieldAlert,
  CheckCircle2,
  Database,
} from 'lucide-react';
import { DATA } from '../data';

export type ViewKey = 'overview' | 'cloud' | 'compute' | 'financial' | 'quality';

export const NAV_ITEMS: { key: ViewKey; label: string; sub: string; icon: React.FC<{ className?: string }> }[] = [
  { key: 'overview', label: '执行摘要', sub: 'Thesis & Signals', icon: LayoutDashboard },
  { key: 'cloud', label: '云业务与外部对标', sub: 'Cloud & IDC Peers', icon: Cloud },
  { key: 'compute', label: 'AI 算力与 UE 2.0', sub: 'Compute · CapEx · UE', icon: Cpu },
  { key: 'financial', label: '三表传导与归因', sub: 'P&L · D&A · Tax', icon: TrendingDown },
  { key: 'quality', label: '资产质量与现金流', sub: 'DSO · Broad AR · FCF', icon: ShieldAlert },
];

interface SidebarProps {
  active: ViewKey;
  onSelect: (v: ViewKey) => void;
  onOpenGovernance: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect, onOpenGovernance }) => {
  const { passed, total, failed } = DATA.validationSummary;
  return (
    <aside className="w-[240px] shrink-0 bg-[#0f2744] text-slate-200 flex flex-col border-r border-[#1a395f] h-screen sticky top-0">
      <div className="px-5 pt-5 pb-4 border-b border-white/10">
        <div className="flex items-center gap-2 mb-1">
          <div className="flex h-3 w-5 overflow-hidden rounded-[2px] shrink-0">
            <span className="flex-1 bg-[#1A6FD4]" />
            <span className="flex-1 bg-[#16A36A]" />
            <span className="flex-1 bg-[#E0241B]" />
          </div>
          <span className="text-[11px] font-semibold tracking-wider text-sky-200 uppercase">
            HKEX Research
          </span>
        </div>
        <h1 className="text-[15px] font-bold text-white leading-snug">
          三大运营商云与智算业务
        </h1>
        <p className="text-[11px] text-slate-400 mt-0.5">0728.HK · 0941.HK · 0762.HK</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelect(item.key)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-all cursor-pointer ${
                isActive
                  ? 'bg-white/12 text-white shadow-sm ring-1 ring-white/15'
                  : 'text-slate-300 hover:bg-white/6 hover:text-white'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-300' : 'text-slate-400'}`} />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold leading-tight truncate">{item.label}</div>
                <div className={`text-[10px] mt-0.5 truncate ${isActive ? 'text-sky-200/80' : 'text-slate-500'}`}>
                  {item.sub}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10">
        <button
          type="button"
          onClick={onOpenGovernance}
          className="w-full rounded-md bg-white/8 hover:bg-white/14 p-3 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-300">
              <Database className="w-3 h-3" /> 口径与校验抽屉
            </span>
            <CheckCircle2 className={`w-3.5 h-3.5 ${failed === 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[18px] font-bold text-white tabular-nums">
              {passed}/{total}
            </span>
            <span className={`text-[11px] font-semibold ${failed === 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
              {failed === 0 ? '全部通过' : `${failed} 项异常`}
            </span>
          </div>
          <div className="mt-1 text-[10px] text-slate-400">
            点击查看日志 · 字典 · 隔离区
          </div>
        </button>
      </div>
    </aside>
  );
};
