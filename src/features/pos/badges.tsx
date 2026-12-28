import { getDaysToExpiry, getExpiryStatus } from '@/features/inventory';
import type { UnitBadgeType } from './sample-data';

export function RxBadge({ type }: { type: 'Rx' | 'OTC' }) {
  if (type === 'Rx') {
    return (
      <span className="inline-flex items-center rounded border border-[#0E7C86]/30 bg-[#E2F4F6] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#095A66]">
        Rx
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-600">
      OTC
    </span>
  );
}

export function UnitBadge({ unit }: { unit: UnitBadgeType }) {
  const styles: Record<UnitBadgeType, string> = {
    Tab: 'bg-sky-50 text-sky-700 border-sky-200',
    Box: 'bg-teal-50 text-teal-800 border-teal-200',
    Cap: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Bot: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${styles[unit]}`}
    >
      {unit}
    </span>
  );
}

export function ExpiryBadge({
  expiryDate,
  referenceDate,
}: {
  expiryDate: string;
  referenceDate: string;
}) {
  const status = getExpiryStatus(expiryDate, referenceDate);
  const days = getDaysToExpiry(expiryDate, referenceDate);
  const label = expiryDate.slice(0, 7);

  if (status === 'expired') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700"
        title={`Expired ${Math.abs(days)}d ago`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
        {label} · EXP
      </span>
    );
  }

  if (status === 'near') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
        title={`${days} days remaining`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        {label} · {days}d
      </span>
    );
  }

  if (status === 'mid') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
        title={`${days} days remaining`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
        {label}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
      title={`${days} days remaining`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      {label}
    </span>
  );
}

export function StockBadge({
  stockBaseUnits,
  reorderLevel,
  unitLabel,
}: {
  stockBaseUnits: number;
  reorderLevel: number;
  unitLabel: string;
}) {
  const isLow = stockBaseUnits <= reorderLevel;
  if (isLow) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-orange-800">
        {stockBaseUnits} {unitLabel} · Low
      </span>
    );
  }
  return (
    <span className="tabular-nums text-[12px] font-medium text-[#14313A]">
      {stockBaseUnits} <span className="text-[#527079]">{unitLabel}</span>
    </span>
  );
}
