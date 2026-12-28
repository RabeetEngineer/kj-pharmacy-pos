'use client';

import { useState, useTransition } from 'react';
import { Download, Printer } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { formatPaisa } from '@/lib/money';
import type { ProfitLossSummary } from './index';
import { fetchProfitLossReportAction } from './actions';

export function ReportsWorkspace({
  pharmacyName,
  branchName,
  userName,
  counterCode,
  initialFrom,
  initialTo,
  initialSummary,
}: {
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  initialFrom: string;
  initialTo: string;
  initialSummary: ProfitLossSummary;
}) {
  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo);
  const [summary, setSummary] = useState<ProfitLossSummary>(initialSummary);
  const [isPending, startTransition] = useTransition();

  const applyRange = (from: string, to: string) => {
    setFromDate(from);
    setToDate(to);
    startTransition(async () => {
      const res = await fetchProfitLossReportAction(from, to);
      if (res.ok && res.summary) setSummary(res.summary);
    });
  };

  const pickPreset = (preset: 'today' | 'week' | 'month') => {
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    if (preset === 'today') return applyRange(to, to);
    if (preset === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return applyRange(d.toISOString().slice(0, 10), to);
    }
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return applyRange(startOfMonth.toISOString().slice(0, 10), to);
  };

  const exportCsv = () => {
    const lines = [
      ['Metric', 'Value (PKR)'],
      ['Date Range', `${fromDate} to ${toDate}`],
      ['Invoices', String(summary.invoiceCount)],
      ['Gross Sales', formatPaisa(summary.grossSalesPaisa, false)],
      ['Discounts', formatPaisa(summary.discountsPaisa, false)],
      ['Net Sales', formatPaisa(summary.netSalesPaisa, false)],
      ['COGS', formatPaisa(summary.cogsPaisa, false)],
      ['Gross Profit', formatPaisa(summary.grossProfitPaisa, false)],
      ['Margin %', `${summary.marginPercent}%`],
      ['Cash Sales', formatPaisa(summary.cashPaisa, false)],
      ['Card Sales', formatPaisa(summary.cardPaisa, false)],
      ['Udhaar Sales', formatPaisa(summary.udhaarPaisa, false)],
      ['Exempt Sales', formatPaisa(summary.exemptSalesPaisa, false)],
      ['Taxed Sales', formatPaisa(summary.taxedSalesPaisa, false)],
      ['Total GST', formatPaisa(summary.totalTaxPaisa, false)],
    ];
    const csv = lines.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profit-loss-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      <div className="no-print">
        <AppHeader
          pharmacyName={pharmacyName}
          branchName={branchName}
          userName={userName}
          counterCode={counterCode}
          subtitle="Profit, Loss & Tax Reports"
        />
      </div>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => pickPreset('today')} className="rounded border border-[#CBD9DE] px-2.5 py-1 font-semibold hover:bg-[#E2F4F6]">Today</button>
            <button type="button" onClick={() => pickPreset('week')} className="rounded border border-[#CBD9DE] px-2.5 py-1 font-semibold hover:bg-[#E2F4F6]">Last 7 Days</button>
            <button type="button" onClick={() => pickPreset('month')} className="rounded border border-[#CBD9DE] px-2.5 py-1 font-semibold hover:bg-[#E2F4F6]">This Month</button>
            <input type="date" value={fromDate} onChange={(e) => applyRange(e.target.value, toDate)} className="h-8 rounded border border-[#CBD9DE] px-2" />
            <span>to</span>
            <input type="date" value={toDate} onChange={(e) => applyRange(fromDate, e.target.value)} className="h-8 rounded border border-[#CBD9DE] px-2" />
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={exportCsv} className="inline-flex h-8 items-center gap-1 rounded border border-[#CBD9DE] px-3 font-semibold hover:bg-[#EEF4F6]">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex h-8 items-center gap-1 rounded bg-[#0E7C86] px-3 font-semibold text-white hover:bg-[#095A66]">
              <Printer className="h-3.5 w-3.5" /> Print A4
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <section className={`grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-6 ${isPending ? 'opacity-60' : ''}`}>
          <div className="rounded-lg border border-[#D5E2E6] bg-white p-3.5">
            <div className="text-[10px] font-bold uppercase text-[#527079]">Gross Sales</div>
            <div className="mt-1 text-lg font-extrabold tabular-nums">{formatPaisa(summary.grossSalesPaisa)}</div>
          </div>
          <div className="rounded-lg border border-[#D5E2E6] bg-white p-3.5">
            <div className="text-[10px] font-bold uppercase text-[#527079]">Discounts</div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-amber-700">-{formatPaisa(summary.discountsPaisa)}</div>
          </div>
          <div className="rounded-lg border border-[#D5E2E6] bg-white p-3.5">
            <div className="text-[10px] font-bold uppercase text-[#527079]">Net Sales</div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-[#095A66]">{formatPaisa(summary.netSalesPaisa)}</div>
          </div>
          <div className="rounded-lg border border-[#D5E2E6] bg-white p-3.5">
            <div className="text-[10px] font-bold uppercase text-[#527079]">COGS (Batch Cost)</div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-[#14313A]">{formatPaisa(summary.cogsPaisa)}</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
            <div className="text-[10px] font-bold uppercase text-emerald-800">Gross Profit</div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-emerald-800">{formatPaisa(summary.grossProfitPaisa)}</div>
          </div>
          <div className="rounded-lg border border-[#0F2B33] bg-[#0F2B33] p-3.5 text-white">
            <div className="text-[10px] font-bold uppercase text-teal-200">Gross Margin %</div>
            <div className="mt-1 text-lg font-extrabold tabular-nums">{summary.marginPercent}%</div>
          </div>
        </section>

        {/* Payment & Tax Breakdown */}
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-[#D5E2E6] bg-white p-4 text-xs">
            <h2 className="mb-2 text-sm font-bold text-[#0F2B33]">Payment Mode Breakdown</h2>
            <div className="space-y-1.5">
              <div className="flex justify-between"><span>Cash</span><strong className="tabular-nums">{formatPaisa(summary.cashPaisa)}</strong></div>
              <div className="flex justify-between"><span>Card</span><strong className="tabular-nums">{formatPaisa(summary.cardPaisa)}</strong></div>
              <div className="flex justify-between"><span>Udhaar (Credit)</span><strong className="tabular-nums">{formatPaisa(summary.udhaarPaisa)}</strong></div>
            </div>
          </div>
          <div className="rounded-lg border border-[#D5E2E6] bg-white p-4 text-xs">
            <h2 className="mb-2 text-sm font-bold text-[#0F2B33]">Item-Level Tax Summary</h2>
            <div className="space-y-1.5">
              <div className="flex justify-between"><span>Exempt (6th Schedule Medicines)</span><strong className="tabular-nums">{formatPaisa(summary.exemptSalesPaisa)}</strong></div>
              <div className="flex justify-between"><span>Taxed (Cosmetics / OTC)</span><strong className="tabular-nums">{formatPaisa(summary.taxedSalesPaisa)}</strong></div>
              <div className="flex justify-between border-t pt-1.5"><span>Total GST Collected</span><strong className="tabular-nums text-[#095A66]">{formatPaisa(summary.totalTaxPaisa)}</strong></div>
            </div>
          </div>
        </section>

        {/* Top 10 Selling Medicines */}
        <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white">
          <div className="border-b border-[#E6EEF1] px-4 py-2.5 text-sm font-bold text-[#0F2B33]">
            Top 10 Selling Medicines ({fromDate} to {toDate})
          </div>
          <div tabIndex={0} role="region" aria-label="Top selling medicines" className="overflow-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
                <tr>
                  <th className="border-b px-4 py-2">#</th>
                  <th className="border-b px-4 py-2">Medicine</th>
                  <th className="border-b px-4 py-2 text-right">Qty Sold (Base)</th>
                  <th className="border-b px-4 py-2 text-right">Revenue</th>
                  <th className="border-b px-4 py-2 text-right">Gross Profit</th>
                </tr>
              </thead>
              <tbody>
                {summary.topMedicines.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-[#527079]">No sales recorded in this date range.</td></tr>
                ) : (
                  summary.topMedicines.map((m, idx) => (
                    <tr key={m.medicineName} className="border-b border-[#EEF4F6]">
                      <td className="px-4 py-2 font-mono">{idx + 1}</td>
                      <td className="px-4 py-2 font-semibold">{m.medicineName}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{m.qtySold}</td>
                      <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatPaisa(m.revenuePaisa)}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-emerald-700">{formatPaisa(m.profitPaisa)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
