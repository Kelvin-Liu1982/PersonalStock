import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { DataTier } from '../types';
import { ScopeBadge, TierBadge } from './Badge';

interface CardProps {
  title: string;
  subtitle?: string;
  tier?: DataTier;
  scope?: string;
  footnote?: string;
  rightSlot?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export const ResearchCard: React.FC<CardProps> = ({
  title,
  subtitle,
  tier,
  scope,
  footnote,
  rightSlot,
  className = '',
  children,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className={`bg-white border border-slate-200/90 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col ${className}`}>
      <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[14px] font-bold text-slate-900 leading-snug">{title}</h3>
            {tier && <TierBadge tier={tier} />}
            {scope && <ScopeBadge text={scope} />}
          </div>
          {subtitle && <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">{subtitle}</p>}
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
      <div className="px-5 py-4 flex-1 min-w-0">{children}</div>
      {footnote && (
        <div className="px-5 py-2.5 bg-slate-50/70 border-t border-slate-100 rounded-b-lg">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{open ? '收起口径与来源说明' : '口径与来源说明'}</span>
          </button>
          {open && <p className="mt-1.5 text-[11.5px] text-slate-600 leading-relaxed">{footnote}</p>}
        </div>
      )}
    </div>
  );
};
