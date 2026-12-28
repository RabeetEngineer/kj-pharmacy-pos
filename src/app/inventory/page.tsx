import Link from 'next/link';
import { ArrowLeft, Boxes, PackagePlus, Search } from 'lucide-react';
import { formatPaisa } from '@/lib/money';
import { formatStockBreakdown } from '@/lib/units';
import { ExpiryBadge, RxBadge, StockBadge, UnitBadge } from '@/features/pos/badges';
import { REFERENCE_TODAY, SAMPLE_INVENTORY } from '@/features/pos/sample-data';

export default function InventoryPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      <header className="bg-gradient-to-r from-[#095A66] to-[#0E7C86] text-white shadow-sm">
        <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white/15 text-sm font-black ring-1 ring-white/25">
              KJ
            </div>
            <div className="leading-tight">
              <h1 className="text-sm font-bold tracking-tight">Inventory &amp; Batch Master</h1>
              <p className="text-[11px] text-teal-100">
                Phase 1 shell · Integer base-unit stock &amp; FEFO expiry visibility
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5" aria-label="Workspace navigation">
            <Link
              href="/pos"
              className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-teal-100 hover:bg-white/15 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              POS
            </Link>
            <Link
              href="/inventory"
              className="rounded bg-white/20 px-2.5 py-1 text-xs font-semibold text-white"
            >
              Inventory
            </Link>
            <Link
              href="/admin"
              className="rounded px-2.5 py-1 text-xs font-medium text-teal-100 hover:bg-white/15 hover:text-white"
            >
              Admin
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-[#527079]">
            <Boxes className="h-4 w-4 text-[#0E7C86]" aria-hidden="true" />
            <span>
              Showing <strong className="text-[#14313A]">{SAMPLE_INVENTORY.length}</strong> sample
              medicine batches (live Supabase CRUD connects in Phase 2).
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78929A]" />
              <input
                type="search"
                disabled
                placeholder="Search medicine / salt (Phase 2)"
                className="h-8 w-64 rounded border border-[#CBD9DE] bg-[#F8FBFC] pl-8 pr-2 text-xs text-[#14313A] placeholder:text-[#78929A]"
              />
            </div>
            <button
              type="button"
              disabled
              className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded bg-[#0E7C86]/60 px-3 text-xs font-semibold text-white"
            >
              <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Medicine
            </button>
          </div>
        </div>

        <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white shadow-[0_1px_2px_rgba(15,43,51,0.04)]">
          <div tabIndex={0} role="region" aria-label="Medicine and batch inventory" className="overflow-auto">
            <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-left text-xs">
              <thead className="sticky top-0 bg-[#F3F8F9] text-[10px] font-bold uppercase tracking-wider text-[#3F5D66]">
                <tr>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5">Medicine / Salt</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5">Company</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5">Rack</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5">Batch #</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5">Expiry</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5">Base Stock</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5">Pack Breakdown</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5 text-center">Unit</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5 text-right">Purchase</th>
                  <th className="border-b border-[#D5E2E6] px-3 py-2.5 text-right">Retail MRP</th>
                </tr>
              </thead>
              <tbody>
                {SAMPLE_INVENTORY.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F6FAFB]">
                    <td className="border-b border-[#E6EEF1] px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[#14313A]">{item.brandName}</span>
                        <RxBadge type={item.rxType} />
                      </div>
                      <div className="text-[11px] text-[#527079]">{item.saltFormula}</div>
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2 text-[#3F5D66]">
                      {item.company}
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2 font-mono text-[11px]">
                      {item.rack}
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2 font-mono text-[11px] font-semibold">
                      {item.batchNumber}
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2">
                      <ExpiryBadge expiryDate={item.expiryDate} referenceDate={REFERENCE_TODAY} />
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2">
                      <StockBadge
                        stockBaseUnits={item.stockBaseUnits}
                        reorderLevel={item.reorderLevel}
                        unitLabel={item.unitConfig.baseUnit}
                      />
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2 text-[11px] tabular-nums text-[#095A66]">
                      {formatStockBreakdown(item.stockBaseUnits, item.unitConfig)}
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2 text-center">
                      <UnitBadge unit={item.unitBadge} />
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2 text-right tabular-nums text-[#527079]">
                      {formatPaisa(item.purchasePricePaisa)}
                    </td>
                    <td className="border-b border-[#E6EEF1] px-3 py-2 text-right font-semibold tabular-nums text-[#0F2B33]">
                      {formatPaisa(item.retailPricePaisa)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
