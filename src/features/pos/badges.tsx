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

export function UnitBadge({ unit }: { unit: string }) {
  const styles: Record<string, string> = {
    Tab: 'bg-sky-50 text-sky-700 border-sky-200',
    Box: 'bg-teal-50 text-teal-800 border-teal-200',
    Strip: 'bg-slate-50 text-slate-700 border-slate-200',
    Cap: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Bot: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    Vial: 'bg-violet-50 text-violet-700 border-violet-200',
    Ml: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  };

  const badgeClass =
    styles[unit as UnitBadgeType] ?? 'bg-slate-50 text-slate-700 border-slate-200';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
    >
      {unit}
    </span>
  );
}

export function ExpiryBadge({
  expiryDate,
  referenceDate,
  isBlocked = false,
}: {
  expiryDate: string;
  referenceDate: string;
  isBlocked?: boolean;
}) {
  const status = getExpiryStatus(expiryDate, referenceDate);
  const days = getDaysToExpiry(expiryDate, referenceDate);
  const label = expiryDate.slice(0, 10);

  if (status === 'expired' || isBlocked) {
    return (
      <span
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700"
        title={status === 'expired' ? `Expired ${Math.abs(days)}d ago` : 'Manually blocked'}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />
        {label} · Blocked
      </span>
    );
  }

  if (status === 'critical') {
    return (
      <span
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700"
        title={`${days} days remaining (<=30d critical)`}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />
        {label} · {days}d Blocked
      </span>
    );
  }

  if (status === 'near') {
    return (
      <span
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
        title={`${days} days remaining (31-90d near expiry)`}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
        {label} · {days}d
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
      title={`${days} days remaining (>90d safe)`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
      {label}
    </span>
  );
}

export function StockBadge({
  stockBaseUnits,
  reorderLevel,
  unitLabel,
  packSummary,
}: {
  stockBaseUnits: number;
  reorderLevel: number;
  unitLabel: string;
  packSummary?: string;
}) {
  const isLow = stockBaseUnits <= reorderLevel;
  const suffix = packSummary ? ` (${packSummary})` : '';
  if (isLow) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-orange-800">
        {stockBaseUnits} {unitLabel}{suffix} · Low
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap tabular-nums text-[12px] font-medium text-[#14313A]">
      {stockBaseUnits} <span className="text-[#527079]">{unitLabel}{suffix}</span>
    </span>
  );
}
