import React from 'react';
import type { DataTier } from '../types';

const TIER_STYLES: Record<DataTier, { label: string; cls: string }> = {
  DISCLOSED: { label: '法定披露', cls: 'bg-slate-900 text-white' },
  THIRD_PARTY: { label: 'IDC三方', cls: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200' },
  ESTIMATED: { label: '估算/倒算', cls: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200' },
  ILLUSTRATIVE: { label: '示意(隔离)', cls: 'bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200 italic' },
  MISSING: { label: '未披露', cls: 'bg-slate-100 text-slate-400' },
};

export const TierBadge: React.FC<{ tier: DataTier; label?: string }> = ({ tier, label }) => {
  const st = TIER_STYLES[tier];
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-tight whitespace-nowrap ${st.cls}`}>
      {label ?? st.label}
    </span>
  );
};

export const ScopeBadge: React.FC<{ text: string; tone?: 'navy' | 'amber' | 'rose' | 'emerald' }> = ({
  text,
  tone = 'navy',
}) => {
  const clsMap = {
    navy: 'bg-[#eef3f9] text-[#0f2744] ring-1 ring-inset ring-[#cdd9e8]',
    amber: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
    rose: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
    emerald: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-semibold whitespace-nowrap ${clsMap[tone]}`}>
      {text}
    </span>
  );
};
