import React from 'react';
import { DATA } from '../data';
import type { CarrierKey, UnitMode } from '../types';

interface TopBarProps {
  pageTitle: string;
  pageDesc: string;
  selectedCarriers: CarrierKey[];
  onToggleCarrier: (c: CarrierKey) => void;
  unit: UnitMode;
  onChangeUnit: (u: UnitMode) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  pageTitle,
  pageDesc,
  selectedCarriers,
  onToggleCarrier,
  unit,
  onChangeUnit,
}) => {
  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-4 flex-wrap">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-[17px] font-bold text-slate-900 leading-tight">{pageTitle}</h2>
          <span className="px-1.5 py-0.5 rounded bg-[#0f2744] text-white text-[10px] font-semibold tracking-wide">
            仅港股口径 · IFRS
          </span>
        </div>
        <p className="text-[12px] text-slate-500 mt-0.5 truncate">{pageDesc}</p>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        {/* Carrier multi-select pills */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md">
          {DATA.meta.carriers.map((c) => {
            const active = selectedCarriers.includes(c.key);
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => onToggleCarrier(c.key)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-semibold transition-all cursor-pointer ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full transition-opacity"
                  style={{ background: c.color, opacity: active ? 1 : 0.3 }}
                />
                <span>{c.name.replace('中国', '')}</span>
              </button>
            );
          })}
        </div>

        {/* Unit toggle */}
        <div className="flex items-center bg-slate-100 p-1 rounded-md text-[11.5px] font-semibold">
          <button
            type="button"
            onClick={() => onChangeUnit('yi')}
            className={`px-2 py-1 rounded cursor-pointer transition-colors ${
              unit === 'yi' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            亿元
          </button>
          <button
            type="button"
            onClick={() => onChangeUnit('million')}
            className={`px-2 py-1 rounded cursor-pointer transition-colors ${
              unit === 'million' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            百万
          </button>
        </div>
      </div>
    </header>
  );
};
