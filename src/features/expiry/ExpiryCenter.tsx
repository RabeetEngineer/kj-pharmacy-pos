'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { calcGross, formatPaisa, toPaisa } from '@/lib/money';
import { getDaysToExpiry } from '@/features/inventory';
import { ExpiryBadge, RxBadge } from '@/features/pos/badges';

export interface ExpiryBatchItem {
  batchId: string;
  medicineId: string;
  brandName: string;
  manufacturer: string;
  rxType: 'Rx' | 'OTC';
  rack: string;
  baseUnit: string;
  batchNumber: string;
  expiryDate: string;
  qtyBaseUnits: number;
  purchasePrice: number | string;
  retailPrice: number | string;
  isBlocked: boolean;
}

type FilterBucket = 'expired' | 'd30' | 'd60' | 'd90';

export function ExpiryCenter({
  pharmacyName,
  branchName,
  userName,
  counterCode,
  referenceDate,
  items,
}: {
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  referenceDate: string;
  items: ExpiryBatchItem[];
}) {
  const [bucket, setBucket] = useState<FilterBucket>('expired');
  const [mfgFilter, setMfgFilter] = useState<string>('ALL');

  const manufacturers = useMemo(() => {
    const unique = Array.from(new Set(items.map((i) => i.manufacturer))).sort();
    return unique;
  }, [items]);

  const bucketed = useMemo(() => {
    const groups: Record<FilterBucket, ExpiryBatchItem[]> = {
      expired: [],
      d30: [],
      d60: [],
      d90: [],
    };
    for (const item of items) {
      if (mfgFilter !== 'ALL' && item.manufacturer !== mfgFilter) continue;
      const days = getDaysToExpiry(item.expiryDate, referenceDate);
      if (days < 0 || item.isBlocked) groups.expired.push(item);
      else if (days <= 30) groups.d30.push(item);
      else if (days <= 60) groups.d60.push(item);
      else if (days <= 90) groups.d90.push(item);
    }
    return groups;
  }, [items, mfgFilter, referenceDate]);

  const calcRiskValuePaisa = (list: ExpiryBatchItem[]) =>
    list.reduce((sum, i) => sum + calcGross(toPaisa(i.purchasePrice), i.qtyBaseUnits), 0);

  const activeList = bucketed[bucket];

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      <AppHeader
        pharmacyName={pharmacyName}
        branchName={branchName}
        userName={userName}
        counterCode={counterCode}
        subtitle="30 / 60 / 90-Day Expiry Control Center"
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        {/* Value-at-Risk KPI Cards */}
        <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-lg border border-red-200 bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase text-red-700">Expired / Blocked</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-red-700">
              {bucketed.expired.length} <span className="text-xs font-medium">batches</span>
            </div>
            <div className="text-[11px] tabular-nums text-[#527079]">
              Risk: {formatPaisa(calcRiskValuePaisa(bucketed.expired))}
            </div>
          </div>

          <div className="rounded-lg border border-red-200 bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase text-red-600">&le; 30 Days</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-red-600">
              {bucketed.d30.length} <span className="text-xs font-medium">batches</span>
            </div>
            <div className="text-[11px] tabular-nums text-[#527079]">
              Risk: {formatPaisa(calcRiskValuePaisa(bucketed.d30))}
            </div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase text-amber-700">31–60 Days</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-amber-700">
              {bucketed.d60.length} <span className="text-xs font-medium">batches</span>
            </div>
            <div className="text-[11px] tabular-nums text-[#527079]">
              Risk: {formatPaisa(calcRiskValuePaisa(bucketed.d60))}
            </div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase text-amber-600">61–90 Days</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#095A66]">
              {bucketed.d90.length} <span className="text-xs font-medium">batches</span>
            </div>
            <div className="text-[11px] tabular-nums text-[#527079]">
              Risk: {formatPaisa(calcRiskValuePaisa(bucketed.d90))}
            </div>
          </div>
        </section>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#CBD9DE] bg-white p-1 text-xs font-semibold">
            {(
              [
                ['expired', `Expired (Blocked) (${bucketed.expired.length})`],
                ['d30', `<= 30 Days (${bucketed.d30.length})`],
                ['d60', `31–60 Days (${bucketed.d60.length})`],
                ['d90', `61–90 Days (${bucketed.d90.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBucket(key)}
                className={`rounded-md px-3 py-1.5 transition ${
                  bucket === key ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={mfgFilter}
            onChange={(e) => setMfgFilter(e.target.value)}
            aria-label="Filter by manufacturer or distributor"
            className="h-9 rounded-lg border border-[#CBD9DE] bg-white px-3 text-xs font-medium"
          >
            <option value="ALL">All Manufacturers / Companies</option>
            {manufacturers.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {/* Batches Table */}
        <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white">
          <div tabIndex={0} role="region" aria-label="Expiring batches" className="overflow-auto">
            <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left text-xs">
              <thead className="sticky top-0 bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
                <tr>
                  <th className="border-b px-3 py-2">Medicine</th>
                  <th className="border-b px-3 py-2">Company</th>
                  <th className="border-b px-3 py-2">Rack</th>
                  <th className="border-b px-3 py-2">Batch #</th>
                  <th className="border-b px-3 py-2">Expiry</th>
                  <th className="border-b px-3 py-2 text-right">Qty</th>
                  <th className="border-b px-3 py-2 text-right">Cost at Risk</th>
                  <th className="border-b px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {activeList.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[#527079]">
                      <AlertTriangle className="mx-auto mb-1 h-5 w-5 text-emerald-600" />
                      No batches in this expiry window.
                    </td>
                  </tr>
                ) : (
                  activeList.map((item) => {
                    const riskPaisa = calcGross(toPaisa(item.purchasePrice), item.qtyBaseUnits);
                    return (
                      <tr key={item.batchId} className="hover:bg-[#F6FAFB]">
                        <td className="border-b px-3 py-2">
                          <div className="flex items-center gap-1.5 font-semibold">
                            {item.brandName} <RxBadge type={item.rxType} />
                          </div>
                        </td>
                        <td className="border-b px-3 py-2 text-[#527079]">{item.manufacturer}</td>
                        <td className="border-b px-3 py-2 font-mono text-[11px]">{item.rack}</td>
                        <td className="border-b px-3 py-2 font-mono text-[11px] font-semibold">
                          {item.batchNumber}
                        </td>
                        <td className="border-b px-3 py-2">
                          <ExpiryBadge
                            expiryDate={item.expiryDate}
                            referenceDate={referenceDate}
                            isBlocked={item.isBlocked}
                          />
                        </td>
                        <td className="border-b px-3 py-2 text-right tabular-nums font-semibold">
                          {item.qtyBaseUnits} {item.baseUnit}
                        </td>
                        <td className="border-b px-3 py-2 text-right tabular-nums font-bold text-red-700">
                          {formatPaisa(riskPaisa)}
                        </td>
                        <td className="border-b px-3 py-2 text-right">
                          <Link
                            href={`/purchases?tab=returns&batchId=${item.batchId}`}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Return to Distributor
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
