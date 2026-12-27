import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Sidebar, type ViewKey } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { OverviewView } from './views/OverviewView';
import { CloudPeersView } from './views/CloudPeersView';
import { AiComputeView } from './views/AiComputeView';
import { FinancialImpactView } from './views/FinancialImpactView';
import { QualityReturnsView } from './views/QualityReturnsView';
import { GovernanceView } from './views/GovernanceView';
import type { CarrierKey, UnitMode } from './types';

const VIEW_META: Record<ViewKey, { title: string; desc: string }> = {
  overview: {
    title: '执行摘要 · 核心结论与 2026H1 关键信号',
    desc: '聚焦中国电信(0728.HK)、中国移动(0941.HK)、中国联通(0762.HK)港股云与智算业务及其财务传导。',
  },
  cloud: {
    title: '云业务发展、IDC 格局与外部对标',
    desc: '涵盖 2021–2025 收入轨迹、2026H1 进展、IDC 细分赛道与纯 AIDC/云大厂对标。',
  },
  compute: {
    title: 'AI 算力底座、CapEx 节奏与 UE 2.0 测算器',
    desc: '严格区分自有/合作/未拆分智算规模，内置租价衰减、分层折旧与电费/PUE 敏感性模拟。',
  },
  financial: {
    title: '财务三表传导：集团利润桥、全口径折旧与税改还原',
    desc: '明确区分集团合并口径噪音（税改/人工/终端）与算力折旧会计政策变动。',
  },
  quality: {
    title: '资产质量与真实自由现金流（去季节性）',
    desc: 'FY 与 H1 同口径拆分 DSO、广义应收（AR+合同资产）与扣除 IFRS 16 租赁后的真实 FCF。',
  },
};

export function App() {
  const [view, setView] = useState<ViewKey>('overview');
  const [selectedCarriers, setSelectedCarriers] = useState<CarrierKey[]>(['telecom', 'mobile', 'unicom']);
  const [unit, setUnit] = useState<UnitMode>('yi');
  const [govOpen, setGovOpen] = useState<boolean>(false);

  const handleToggleCarrier = (c: CarrierKey) => {
    setSelectedCarriers((prev) => {
      if (prev.includes(c)) {
        if (prev.length === 1) return prev;
        return prev.filter((x) => x !== c);
      }
      const order: CarrierKey[] = ['telecom', 'mobile', 'unicom'];
      return order.filter((x) => prev.includes(x) || x === c);
    });
  };

  const meta = VIEW_META[view];

  return (
    <div className="flex min-h-screen bg-[#f4f6fa] text-slate-900">
      <Sidebar active={view} onSelect={setView} onOpenGovernance={() => setGovOpen(true)} />
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          pageTitle={meta.title}
          pageDesc={meta.desc}
          selectedCarriers={selectedCarriers}
          onToggleCarrier={handleToggleCarrier}
          unit={unit}
          onChangeUnit={setUnit}
        />
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {view === 'overview' && (
            <OverviewView selectedCarriers={selectedCarriers} unit={unit} onNavigate={setView} />
          )}
          {view === 'cloud' && <CloudPeersView selectedCarriers={selectedCarriers} unit={unit} />}
          {view === 'compute' && <AiComputeView selectedCarriers={selectedCarriers} />}
          {view === 'financial' && <FinancialImpactView selectedCarriers={selectedCarriers} unit={unit} />}
          {view === 'quality' && <QualityReturnsView selectedCarriers={selectedCarriers} unit={unit} />}
        </main>
        <footer className="px-6 py-4 border-t border-slate-200 bg-white/60 text-[11px] text-slate-500 flex items-center justify-between flex-wrap gap-2">
          <span>
            单一数据源：<code className="text-slate-700">data/carrier_cloud_hkex.json</code> ｜ 主口径：HKFRS / IFRS 港股合并报表
          </span>
          <button
            type="button"
            onClick={() => setGovOpen(true)}
            className="text-[#0f2744] hover:underline font-semibold cursor-pointer"
          >
            打开数据校验与口径抽屉
          </button>
        </footer>
      </div>

      {/* Slide-over Governance Drawer (replaces 1/6 top-level tab) */}
      {govOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={() => setGovOpen(false)} />
          <div className="relative w-full max-w-[960px] h-full bg-[#f4f6fa] shadow-2xl flex flex-col">
            <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-[16px] font-bold text-slate-900">数据口径治理、勾稽校验灯与隔离区</h2>
                <p className="text-[12px] text-slate-500 mt-0.5">QA / 数据管道审计面板（不占用一级分析导航）</p>
              </div>
              <button
                type="button"
                onClick={() => setGovOpen(false)}
                className="p-2 rounded-md hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="关闭抽屉"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <GovernanceView />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
