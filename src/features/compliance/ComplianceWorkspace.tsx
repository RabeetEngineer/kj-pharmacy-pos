'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  Download,
  FileSpreadsheet,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { formatPaisa } from '@/lib/money';
import type { DrugLicenseType } from './index';
import { traceBatchRecallAction, type RecallTraceResult } from './actions';

export interface RxRegisterRow {
  id: string;
  dispensedAt: string;
  medicineName: string;
  batchNumber: string;
  manufacturer: string;
  prescriberName: string;
  patientName: string;
  patientPhone: string | null;
  qtyBaseUnits: number;
  balanceAfter: number;
  qualifiedPersonName: string;
}

export interface TaxSummaryStats {
  exemptSalesPaisa: number;
  taxedSalesPaisa: number;
  totalGstPaisa: number;
  totalInvoices: number;
}

type TabKey = 'register' | 'recall' | 'fbr';

export function ComplianceWorkspace({
  pharmacyName,
  branchName,
  userName,
  counterCode,
  drugLicenseType,
  fbrEnabled,
  fbrPosId,
  registerRows,
  taxStats,
}: {
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  drugLicenseType: DrugLicenseType;
  fbrEnabled: boolean;
  fbrPosId: string | null;
  registerRows: RxRegisterRow[];
  taxStats: TaxSummaryStats;
}) {
  const [tab, setTab] = useState<TabKey>('register');
  const [filterText, setFilterText] = useState('');
  const [recallQuery, setRecallQuery] = useState('');
  const [recallResult, setRecallResult] = useState<RecallTraceResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const filteredRegister = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return registerRows;
    return registerRows.filter(
      (r) =>
        r.medicineName.toLowerCase().includes(q) ||
        r.patientName.toLowerCase().includes(q) ||
        r.prescriberName.toLowerCase().includes(q) ||
        r.batchNumber.toLowerCase().includes(q),
    );
  }, [registerRows, filterText]);

  const exportCsv = () => {
    const headers = [
      'Date',
      'Medicine',
      'Batch',
      'Manufacturer',
      'Prescriber',
      'Patient',
      'Phone',
      'Qty',
      'Balance After',
      'Qualified Person',
    ];
    const rows = filteredRegister.map((r) => [
      r.dispensedAt.slice(0, 10),
      r.medicineName,
      r.batchNumber,
      r.manufacturer,
      r.prescriberName,
      r.patientName,
      r.patientPhone ?? '',
      String(r.qtyBaseUnits),
      String(r.balanceAfter),
      r.qualifiedPersonName,
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schedule-bd-register-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRecallSearch = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await traceBatchRecallAction(recallQuery);
      setRecallResult(res);
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      <AppHeader
        pharmacyName={pharmacyName}
        branchName={branchName}
        userName={userName}
        counterCode={counterCode}
        subtitle={`Compliance, DRAP Recall & FBR Readiness · License: ${drugLicenseType}`}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        {/* License Mode Banner */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${
            drugLicenseType === 'MEDICAL_STORE'
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span className="flex items-center gap-2 font-semibold">
            {drugLicenseType === 'MEDICAL_STORE' ? (
              <ShieldAlert className="h-4 w-4 text-amber-700" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
            )}
            License Type: {drugLicenseType}{' '}
            {drugLicenseType === 'MEDICAL_STORE'
              ? '— Schedule G drugs are automatically blocked at /pos.'
              : '— Full Schedule G dispensing permitted.'}
          </span>
          <span className="rounded-full border border-current/25 px-2 py-0.5 text-[10px] font-bold">
            FBR Tier-1: {fbrEnabled ? `Enabled (${fbrPosId ?? 'ID Pending'})` : 'Not Configured'}
          </span>
        </div>

        {/* Tabs */}
        <div className="inline-flex w-fit flex-wrap rounded-lg border border-[#CBD9DE] bg-white p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('register')}
            className={`rounded-md px-3 py-1.5 ${
              tab === 'register' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
            }`}
          >
            Schedule B &amp; D Register ({registerRows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('recall')}
            className={`rounded-md px-3 py-1.5 ${
              tab === 'recall' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
            }`}
          >
            Batch Recall Traceability
          </button>
          <button
            type="button"
            onClick={() => setTab('fbr')}
            className={`rounded-md px-3 py-1.5 ${
              tab === 'fbr' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
            }`}
          >
            Tax &amp; FBR Readiness
          </button>
        </div>

        {/* TAB 1: SCHEDULE B & D REGISTER */}
        {tab === 'register' && (
          <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EEF1] px-3 py-2">
              <div className="relative w-full max-w-sm">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78929A]" />
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter by medicine, batch, patient, or doctor..."
                  className="h-8 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] pl-8 pr-2 text-xs"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex h-8 items-center gap-1 rounded border border-[#CBD9DE] bg-white px-3 text-xs font-semibold hover:bg-[#EEF4F6]"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-8 items-center gap-1 rounded bg-[#0E7C86] px-3 text-xs font-semibold text-white hover:bg-[#095A66]"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Audit
                </button>
              </div>
            </div>

            <div tabIndex={0} role="region" aria-label="Prescription register" className="overflow-auto">
              <table className="w-full min-w-[920px] border-separate border-spacing-0 text-left text-xs">
                <thead className="bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
                  <tr>
                    <th className="border-b px-3 py-2">Date</th>
                    <th className="border-b px-3 py-2">Medicine / Batch</th>
                    <th className="border-b px-3 py-2">Prescriber</th>
                    <th className="border-b px-3 py-2">Patient</th>
                    <th className="border-b px-3 py-2 text-right">Qty</th>
                    <th className="border-b px-3 py-2 text-right">Balance</th>
                    <th className="border-b px-3 py-2">Qualified Person</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRegister.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[#527079]">
                        No Schedule B/D prescription register entries logged yet.
                      </td>
                    </tr>
                  ) : (
                    filteredRegister.map((row) => (
                      <tr key={row.id} className="hover:bg-[#F6FAFB]">
                        <td className="border-b px-3 py-2">{row.dispensedAt.slice(0, 10)}</td>
                        <td className="border-b px-3 py-2">
                          <div className="font-semibold">{row.medicineName}</div>
                          <div className="font-mono text-[10px] text-[#527079]">
                            {row.batchNumber} · {row.manufacturer}
                          </div>
                        </td>
                        <td className="border-b px-3 py-2">{row.prescriberName}</td>
                        <td className="border-b px-3 py-2">
                          <div>{row.patientName}</div>
                          {row.patientPhone && (
                            <div className="text-[10px] text-[#527079]">{row.patientPhone}</div>
                          )}
                        </td>
                        <td className="border-b px-3 py-2 text-right font-bold tabular-nums">
                          {row.qtyBaseUnits}
                        </td>
                        <td className="border-b px-3 py-2 text-right tabular-nums text-[#527079]">
                          {row.balanceAfter}
                        </td>
                        <td className="border-b px-3 py-2">{row.qualifiedPersonName}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: BATCH RECALL TRACEABILITY */}
        {tab === 'recall' && (
          <section className="space-y-3 rounded-lg border border-[#D5E2E6] bg-white p-4">
            <form onSubmit={handleRecallSearch} className="flex flex-wrap items-center gap-2">
              <input
                required
                value={recallQuery}
                onChange={(e) => setRecallQuery(e.target.value)}
                placeholder="Enter Batch # (e.g., AG-27C) to trace every invoice & shelf qty..."
                className="h-9 flex-1 min-w-[240px] max-w-md rounded border border-[#CBD9DE] bg-[#F8FBFC] px-3 font-mono text-xs uppercase"
              />
              <button
                type="submit"
                disabled={isPending}
                className="h-9 rounded-md bg-[#0D9488] px-4 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
              >
                {isPending ? 'Tracing...' : 'Trace Batch'}
              </button>
            </form>

            {recallResult && (
              <div className="space-y-3 pt-2 text-xs">
                {recallResult.error && (
                  <div className="rounded border border-red-200 bg-red-50 p-2 text-red-700">
                    {recallResult.error}
                  </div>
                )}

                <div className="rounded-lg border border-[#E6EEF1] bg-[#F8FBFC] p-3">
                  <div className="mb-1.5 font-bold text-[#0F2B33]">
                    Remaining Shelf Stock for Batch {recallResult.batchNumber}
                  </div>
                  {recallResult.remainingBatches.length === 0 ? (
                    <p className="text-[#527079]">No matching batches found in inventory.</p>
                  ) : (
                    recallResult.remainingBatches.map((b, i) => (
                      <div key={i} className="flex justify-between py-1">
                        <span>
                          <strong>{b.medicineName}</strong> · Exp {b.expiryDate}
                          {b.isBlocked && (
                            <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                              BLOCKED
                            </span>
                          )}
                        </span>
                        <strong className="tabular-nums">{b.qtyBaseUnits} base units left</strong>
                      </div>
                    ))
                  )}
                </div>

                <div className="overflow-auto rounded-lg border border-[#E6EEF1]">
                  <table className="w-full text-left">
                    <thead className="bg-[#F3F8F9] text-[10px] uppercase text-[#3F5D66]">
                      <tr>
                        <th className="px-3 py-2">Invoice #</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Customer / Phone</th>
                        <th className="px-3 py-2">Medicine</th>
                        <th className="px-3 py-2 text-right">Dispensed Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recallResult.dispensedSales.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-[#527079]">
                            No sales found for this batch.
                          </td>
                        </tr>
                      ) : (
                        recallResult.dispensedSales.map((s, idx) => (
                          <tr key={idx} className="border-t border-[#EEF4F6]">
                            <td className="px-3 py-2 font-mono font-semibold">{s.invoiceNumber}</td>
                            <td className="px-3 py-2">{s.soldAt.slice(0, 10)}</td>
                            <td className="px-3 py-2">
                              {s.customerName} {s.customerPhone ? `· ${s.customerPhone}` : ''}
                            </td>
                            <td className="px-3 py-2">{s.medicineName}</td>
                            <td className="px-3 py-2 text-right font-bold tabular-nums">{s.qtyBaseUnits}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: TAX & FBR READINESS */}
        {tab === 'fbr' && (
          <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-[#D5E2E6] bg-white p-4">
              <div className="text-[10px] font-bold uppercase text-[#527079]">
                Exempt Sales (6th Schedule Medicines)
              </div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#095A66]">
                {formatPaisa(taxStats.exemptSalesPaisa)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D5E2E6] bg-white p-4">
              <div className="text-[10px] font-bold uppercase text-[#527079]">
                Taxed Sales (Cosmetics / OTC)
              </div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#14313A]">
                {formatPaisa(taxStats.taxedSalesPaisa)}
              </div>
            </div>
            <div className="rounded-lg border border-[#D5E2E6] bg-white p-4">
              <div className="text-[10px] font-bold uppercase text-[#527079]">
                Total GST Collected ({taxStats.totalInvoices} bills)
              </div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#0F2B33]">
                {formatPaisa(taxStats.totalGstPaisa)}
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-lg border border-[#D5E2E6] bg-white p-4 md:col-span-3">
              <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-[#0E7C86]" />
              <div className="text-xs text-[#527079]">
                <strong className="text-[#14313A]">FBR Tier-1 Digital Invoicing Hook:</strong>{' '}
                Table <code>public.fbr_invoice_logs</code> and pharmacy flags (
                <code>fbr_enabled</code>, <code>fbr_pos_id</code>) are live in schema{' '}
                <code>004_phase5_compliance.sql</code>. Status is currently{' '}
                <strong>{fbrEnabled ? 'Enabled' : 'Not Configured'}</strong> — ready to plug in
                PRAL / licensed integrator API credentials when required.
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
