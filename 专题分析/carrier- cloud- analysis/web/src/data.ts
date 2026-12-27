import raw from '@data/carrier_cloud_hkex.json';
import type { CarrierKey, UnitMode, WorkbenchDataset } from './types';

export const DATA = raw as unknown as WorkbenchDataset;

export const CARRIER_MAP = Object.fromEntries(
  DATA.meta.carriers.map((c) => [c.key, c])
) as Record<CarrierKey, (typeof DATA.meta.carriers)[number]>;

export const CARRIER_ORDER: CarrierKey[] = ['telecom', 'mobile', 'unicom'];

export function fmtMoneyFromM(valueM: number | null | undefined, unit: UnitMode, digits = 1): string {
  if (valueM == null || Number.isNaN(valueM)) return '—';
  if (unit === 'yi') {
    const val = valueM / 100;
    return val.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  return valueM.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
}

export function fmtMoneyVal(valueM: number, unit: UnitMode): number {
  return unit === 'yi' ? Number((valueM / 100).toFixed(2)) : valueM;
}

export function unitLabel(unit: UnitMode): string {
  return unit === 'yi' ? '亿元' : '百万元';
}

export function fmtPct(val: number | null | undefined, signed = false, digits = 1): string {
  if (val == null || Number.isNaN(val)) return '—';
  const prefix = signed && val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(digits)}%`;
}

/**
 * 统一采用红涨绿跌模式（red = 上涨/正向增厚, green = 下跌/负向侵蚀）
 */
export function deltaColorClass(val: number): string {
  if (val === 0) return 'text-slate-500';
  return val > 0 ? 'text-rose-600' : 'text-emerald-600';
}

export function deltaBgClass(val: number): string {
  if (val === 0) return 'bg-slate-100 text-slate-600';
  return val > 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700';
}
