'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  Plus,
  RotateCcw,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { OfflineBanner } from '@/components/OfflineBanner';
import { cacheSuppliersToDb } from '@/features/sync/mirror';
import { DrapGrnQuickAdd } from './DrapGrnQuickAdd';
import { formatPaisa, fromPaisa, toPaisa } from '@/lib/money';
import { toBaseUnits, type UnitLevel } from '@/lib/units';
import type { MedicineRow } from '@/features/inventory';
import {
  calcPurchaseTotals,
  type PurchaseReturnRow,
  type PurchaseRow,
  type SupplierRow,
} from './index';
import {
  processPurchaseReturnAction,
  receivePurchaseInvoiceAction,
  recordSupplierPaymentAction,
  saveSupplierAction,
} from './actions';

type TabKey = 'suppliers' | 'grn' | 'returns';

interface GrnLine {
  id: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  qty: number;
  unitLevel: UnitLevel;
  purchaseRate: string;
  retailRate: string;
  discountPercent: number;
  taxPercent: number;
}

export function PurchasesWorkspace({
  pharmacyName,
  branchName,
  userName,
  counterCode,
  initialTab,
  prefillBatchId,
  suppliers,
  medicines,
  purchases,
  returnsList,
}: {
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  initialTab: TabKey;
  prefillBatchId?: string;
  suppliers: SupplierRow[];
  medicines: MedicineRow[];
  purchases: PurchaseRow[];
  returnsList: PurchaseReturnRow[];
}) {
  const [tab, setTab] = useState<TabKey>(initialTab);

  useEffect(() => {
    void cacheSuppliersToDb(
      suppliers.map((s) => ({
        id: s.id,
        pharmacy_id: s.pharmacy_id,
        name: s.name,
        company: s.contact_person ?? null,
        phone: s.phone,
        current_payable: Number(s.current_payable ?? 0),
        is_active: s.is_active,
      })),
    );
  }, [suppliers]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Supplier form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supNtn, setSupNtn] = useState('');
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payAmount, setPayAmount] = useState('');

  // GRN form
  const [grnSupplierId, setGrnSupplierId] = useState(suppliers[0]?.id ?? '');
  const [grnInvoiceNo, setGrnInvoiceNo] = useState('');
  const [grnDate, setGrnDate] = useState(new Date().toISOString().slice(0, 10));
  const [grnPaidAmount, setGrnPaidAmount] = useState('0');
  const [grnNote, setGrnNote] = useState('');
  const [grnLines, setGrnLines] = useState<GrnLine[]>([
    {
      id: 'line-1',
      medicineId: medicines[0]?.id ?? '',
      batchNumber: '',
      expiryDate: '',
      qty: 1,
      unitLevel: 'box',
      purchaseRate: '',
      retailRate: '',
      discountPercent: 0,
      taxPercent: 0,
    },
  ]);

  // Return form
  const allBatches = useMemo(
    () =>
      medicines.flatMap((m) =>
        m.batches.map((b) => ({ medicine: m, batch: b })),
      ),
    [medicines],
  );
  const [retSupplierId, setRetSupplierId] = useState(suppliers[0]?.id ?? '');
  const [retBatchId, setRetBatchId] = useState(prefillBatchId || allBatches[0]?.batch.id || '');
  const [retQtyBase, setRetQtyBase] = useState('1');
  const [retDebitNote, setRetDebitNote] = useState(`DN-${Date.now().toString().slice(-5)}`);
  const [retReason, setRetReason] = useState('NEAR_EXPIRY');
  const [retNote, setRetNote] = useState('');

  // Keep controlled <select> IDs strictly synced when lists load or first item is added
  useEffect(() => {
    if (!grnSupplierId && suppliers[0]?.id) {
      setGrnSupplierId(suppliers[0].id);
    }
    if (!retSupplierId && suppliers[0]?.id) {
      setRetSupplierId(suppliers[0].id);
    }
  }, [suppliers, grnSupplierId, retSupplierId]);

  useEffect(() => {
    if (medicines[0]?.id) {
      setGrnLines((prev) =>
        prev.some((line) => !line.medicineId)
          ? prev.map((line) => (line.medicineId ? line : { ...line, medicineId: medicines[0]!.id }))
          : prev,
      );
    }
  }, [medicines]);

  // Sync tab when deep-link query params change (e.g. /expiry -> /purchases?tab=returns&batchId=...)
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (prefillBatchId && allBatches.some((b) => b.batch.id === prefillBatchId)) {
      setRetBatchId(prefillBatchId);
      return;
    }
    if (!retBatchId && allBatches[0]?.batch.id) {
      setRetBatchId(allBatches[0].batch.id);
    }
  }, [allBatches, prefillBatchId, retBatchId]);

  const showNotice = (type: 'success' | 'error', text: string) => setNotice({ type, text });

  const grnSummary = useMemo(() => {
    const calcLines = grnLines
      .map((line) => {
        const med = medicines.find((m) => m.id === line.medicineId);
        if (!med) return null;
        const qtyBase = toBaseUnits(Math.max(1, line.qty), line.unitLevel, {
          unitsPerStrip: med.units_per_strip,
          stripsPerBox: med.strips_per_box,
        });
        return {
          purchaseRatePaisa: line.purchaseRate ? toPaisa(line.purchaseRate) : 0,
          qtyBaseUnits: qtyBase,
          discountPercent: line.discountPercent,
          taxPercent: line.taxPercent,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    return calcPurchaseTotals(calcLines, grnPaidAmount ? toPaisa(grnPaidAmount) : 0);
  }, [grnLines, medicines, grnPaidAmount]);

  const handleAddSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveSupplierAction({
        name: supName,
        contactPerson: supContact,
        phone: supPhone,
        ntnStrn: supNtn,
      });
      if (!res.ok) return showNotice('error', res.error ?? 'Failed to add supplier.');
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupNtn('');
      showNotice('success', res.message ?? 'Supplier saved.');
    });
  };

  const handlePaySupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplierId) return;
    startTransition(async () => {
      const res = await recordSupplierPaymentAction({
        supplierId: paySupplierId,
        amount: Number(payAmount),
      });
      if (!res.ok) return showNotice('error', res.error ?? 'Payment failed.');
      setPaySupplierId('');
      setPayAmount('');
      showNotice('success', res.message ?? 'Payment recorded.');
    });
  };

  const handleSaveGrn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnSupplierId) return showNotice('error', 'Select a supplier.');
    const prepared = grnLines
      .map((line) => {
        const med = medicines.find((m) => m.id === line.medicineId);
        if (!med) return null;
        return {
          medicineId: med.id,
          batchNumber: line.batchNumber.trim(),
          expiryDate: line.expiryDate,
          qtyBaseUnits: toBaseUnits(Math.max(1, line.qty), line.unitLevel, {
            unitsPerStrip: med.units_per_strip,
            stripsPerBox: med.strips_per_box,
          }),
          unitLabel:
            line.unitLevel === 'box'
              ? med.pack_unit
              : line.unitLevel === 'strip'
                ? med.strip_unit
                : med.base_unit,
          purchaseRate: Number(line.purchaseRate),
          retailRate: Number(line.retailRate),
          discountPercent: line.discountPercent,
          taxPercent: line.taxPercent,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    startTransition(async () => {
      const res = await receivePurchaseInvoiceAction({
        supplierId: grnSupplierId,
        invoiceNumber: grnInvoiceNo,
        purchaseDate: grnDate,
        paidAmount: Number(grnPaidAmount) || 0,
        note: grnNote,
        items: prepared,
      });
      if (!res.ok) return showNotice('error', res.error ?? 'GRN failed.');
      setGrnInvoiceNo('');
      setGrnPaidAmount('0');
      setGrnNote('');
      showNotice('success', res.message ?? 'Purchase bill received.');
    });
  };

  const handleProcessReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!retSupplierId || !retBatchId) {
      return showNotice('error', 'Select both supplier and batch.');
    }
    startTransition(async () => {
      const res = await processPurchaseReturnAction({
        supplierId: retSupplierId,
        batchId: retBatchId,
        qtyBaseUnits: Math.max(1, Math.floor(Number(retQtyBase))),
        debitNoteNumber: retDebitNote,
        reason: retReason,
        note: retNote,
      });
      if (!res.ok) return showNotice('error', res.error ?? 'Return failed.');
      setRetDebitNote(`DN-${Date.now().toString().slice(-5)}`);
      setRetQtyBase('1');
      setRetNote('');
      showNotice('success', res.message ?? 'Distributor return processed.');
    });
  };

  const totalPayablePaisa = suppliers.reduce((sum, s) => sum + toPaisa(s.current_payable), 0);

  return (
    <AppShell
      pharmacyName={pharmacyName}
      branchName={branchName}
      userName={userName}
      counterCode={counterCode}
    >
      <OfflineBanner />
        {notice && (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium ${
              notice.type === 'error'
                ? 'border-red-300 bg-red-50 text-red-700'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {notice.type === 'error' ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {notice.text}
            </span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* KPI & Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#CBD9DE] bg-white p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('suppliers')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                tab === 'suppliers' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
              }`}
            >
              <Truck className="h-3.5 w-3.5" /> Suppliers ({suppliers.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('grn')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                tab === 'grn' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5" /> Receive Purchase Bill
            </button>
            <button
              type="button"
              onClick={() => setTab('returns')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                tab === 'returns' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Distributor Returns
            </button>
          </div>

          <div className="rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-1.5 text-xs">
            <span className="text-[#527079]">Total Supplier Payable: </span>
            <strong className="tabular-nums text-[#0F2B33]">{formatPaisa(totalPayablePaisa)}</strong>
          </div>
        </div>

        {/* TAB 1: SUPPLIERS */}
        {tab === 'suppliers' && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <section className="space-y-3 rounded-lg border border-[#D5E2E6] bg-white p-4 lg:col-span-4">
              <h2 className="text-sm font-bold text-[#0F2B33]">Add Supplier / Distributor</h2>
              <form onSubmit={handleAddSupplier} className="space-y-2.5 text-xs">
                <input
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="Distributor Name *"
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5"
                />
                <input
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                  placeholder="Contact Person"
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5"
                />
                <input
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  placeholder="Phone (03XX-XXXXXXX)"
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5"
                />
                <input
                  value={supNtn}
                  onChange={(e) => setSupNtn(e.target.value)}
                  placeholder="NTN / STRN (optional)"
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5"
                />
                <button
                  type="submit"
                  disabled={isPending}
                  className="h-9 w-full rounded-md bg-[#0D9488] font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
                >
                  Save Supplier
                </button>
              </form>

              {paySupplierId && (
                <form onSubmit={handlePaySupplier} className="space-y-2 border-t border-[#E6EEF1] pt-3 text-xs">
                  <div className="font-bold text-[#095A66]">Quick Payment to Supplier</div>
                  <input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Amount (PKR)"
                    className="h-9 w-full rounded border border-[#CBD9DE] px-2.5 text-right tabular-nums"
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={isPending} className="flex-1 rounded bg-[#0E7C86] py-1.5 font-bold text-white">
                      Record Payment
                    </button>
                    <button type="button" onClick={() => setPaySupplierId('')} className="rounded border px-3 py-1.5">
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </section>

            <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white lg:col-span-8">
              <div className="border-b border-[#E6EEF1] px-3.5 py-2.5 text-xs font-bold text-[#0F2B33]">
                Suppliers Directory
              </div>
              <div tabIndex={0} role="region" aria-label="Suppliers list" className="overflow-auto">
                <table className="w-full border-separate border-spacing-0 text-left text-xs">
                  <thead className="bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
                    <tr>
                      <th className="border-b px-3 py-2">Supplier</th>
                      <th className="border-b px-3 py-2">Phone</th>
                      <th className="border-b px-3 py-2">NTN/STRN</th>
                      <th className="border-b px-3 py-2 text-right">Payable</th>
                      <th className="border-b px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-[#527079]">
                          No suppliers yet. Add your first distributor on the left.
                        </td>
                      </tr>
                    ) : (
                      suppliers.map((s) => (
                        <tr key={s.id} className="hover:bg-[#F6FAFB]">
                          <td className="border-b px-3 py-2 font-semibold">{s.name}</td>
                          <td className="border-b px-3 py-2 tabular-nums text-[#527079]">{s.phone || '—'}</td>
                          <td className="border-b px-3 py-2 font-mono text-[11px]">{s.ntn_strn || '—'}</td>
                          <td className="border-b px-3 py-2 text-right font-bold tabular-nums text-[#0F2B33]">
                            {formatPaisa(toPaisa(s.current_payable))}
                          </td>
                          <td className="border-b px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setPaySupplierId(s.id)}
                              className="rounded border border-[#0E7C86]/40 px-2 py-0.5 text-[11px] font-semibold text-[#095A66] hover:bg-[#E2F4F6]"
                            >
                              Pay
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: RECEIVE PURCHASE BILL (GRN) */}
        {tab === 'grn' && (
          <div className="space-y-3">
            <DrapGrnQuickAdd
              suppliers={suppliers}
              supplierId={grnSupplierId}
              onChangeSupplier={setGrnSupplierId}
              invoiceNumber={grnInvoiceNo}
              purchaseDate={grnDate}
              onSuccess={(msg) => showNotice('success', msg)}
              onError={(msg) => showNotice('error', msg)}
            />

            <form onSubmit={handleSaveGrn} className="space-y-3 rounded-lg border border-[#D5E2E6] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Supplier *</span>
                  <select
                    required
                    value={grnSupplierId}
                    onChange={(e) => setGrnSupplierId(e.target.value)}
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2"
                  >
                    <option value="" disabled>
                      {suppliers.length === 0 ? 'Add a supplier first' : 'Select supplier...'}
                    </option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Distributor Invoice # *</span>
                  <input
                    required
                    value={grnInvoiceNo}
                    onChange={(e) => setGrnInvoiceNo(e.target.value)}
                    placeholder="INV-2026-881"
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 font-mono uppercase"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Purchase Date</span>
                  <input
                    type="date"
                    value={grnDate}
                    onChange={(e) => setGrnDate(e.target.value)}
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Cash Paid (PKR)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={grnPaidAmount}
                    onChange={(e) => setGrnPaidAmount(e.target.value)}
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right tabular-nums"
                  />
                </label>
              </div>

              <div className="overflow-auto rounded border border-[#E6EEF1]">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead className="bg-[#F3F8F9] text-[10px] uppercase text-[#3F5D66]">
                    <tr>
                      <th className="px-2 py-2">Medicine</th>
                      <th className="px-2 py-2">Batch #</th>
                      <th className="px-2 py-2">Expiry</th>
                      <th className="px-2 py-2">Qty</th>
                      <th className="px-2 py-2">Unit</th>
                      <th className="px-2 py-2">Cost / Base</th>
                      <th className="px-2 py-2">Retail / Base</th>
                      <th className="px-2 py-2">Disc%</th>
                      <th className="px-2 py-2">Tax%</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {grnLines.map((line) => (
                      <tr key={line.id} className="border-t border-[#E6EEF1]">
                        <td className="p-1.5">
                          <select
                            required
                            value={line.medicineId}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) => (l.id === line.id ? { ...l, medicineId: e.target.value } : l)),
                              )
                            }
                            className="h-8 w-full rounded border border-[#CBD9DE] px-1.5"
                          >
                            <option value="" disabled>
                              {medicines.length === 0 ? 'Add a medicine first' : 'Select medicine...'}
                            </option>
                            {medicines.map((m) => (
                              <option key={m.id} value={m.id}>{m.brand_name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5">
                          <input
                            required
                            value={line.batchNumber}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) => (l.id === line.id ? { ...l, batchNumber: e.target.value } : l)),
                              )
                            }
                            placeholder="BATCH"
                            className="h-8 w-24 rounded border border-[#CBD9DE] px-1.5 font-mono uppercase"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            required
                            type="date"
                            value={line.expiryDate}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) => (l.id === line.id ? { ...l, expiryDate: e.target.value } : l)),
                              )
                            }
                            className="h-8 rounded border border-[#CBD9DE] px-1.5"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            required
                            type="number"
                            min={1}
                            value={line.qty}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id ? { ...l, qty: Math.max(1, Number(e.target.value) || 1) } : l,
                                ),
                              )
                            }
                            className="h-8 w-16 rounded border border-[#CBD9DE] px-1.5 text-right tabular-nums"
                          />
                        </td>
                        <td className="p-1.5">
                          <select
                            value={line.unitLevel}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id ? { ...l, unitLevel: e.target.value as UnitLevel } : l,
                                ),
                              )
                            }
                            className="h-8 rounded border border-[#CBD9DE] px-1"
                          >
                            <option value="box">Box</option>
                            <option value="strip">Strip</option>
                            <option value="base">Base</option>
                          </select>
                        </td>
                        <td className="p-1.5">
                          <input
                            required
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.purchaseRate}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) => (l.id === line.id ? { ...l, purchaseRate: e.target.value } : l)),
                              )
                            }
                            placeholder="0.00"
                            className="h-8 w-20 rounded border border-[#CBD9DE] px-1.5 text-right tabular-nums"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            required
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.retailRate}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) => (l.id === line.id ? { ...l, retailRate: e.target.value } : l)),
                              )
                            }
                            placeholder="0.00"
                            className="h-8 w-20 rounded border border-[#CBD9DE] px-1.5 text-right tabular-nums"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={line.discountPercent}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id ? { ...l, discountPercent: Number(e.target.value) || 0 } : l,
                                ),
                              )
                            }
                            className="h-8 w-14 rounded border border-[#CBD9DE] px-1.5 text-right tabular-nums"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={line.taxPercent}
                            onChange={(e) =>
                              setGrnLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id ? { ...l, taxPercent: Number(e.target.value) || 0 } : l,
                                ),
                              )
                            }
                            className="h-8 w-14 rounded border border-[#CBD9DE] px-1.5 text-right tabular-nums"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          {grnLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setGrnLines((prev) => prev.filter((l) => l.id !== line.id))}
                              className="rounded p-1 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setGrnLines((prev) => [
                      ...prev,
                      {
                        id: `line-${Date.now()}`,
                        medicineId: medicines[0]?.id ?? '',
                        batchNumber: '',
                        expiryDate: '',
                        qty: 1,
                        unitLevel: 'box',
                        purchaseRate: '',
                        retailRate: '',
                        discountPercent: 0,
                        taxPercent: 0,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded border border-[#0E7C86]/40 px-3 py-1.5 text-xs font-semibold text-[#095A66] hover:bg-[#E2F4F6]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Line
                </button>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span>Net Total: <strong className="tabular-nums">{formatPaisa(grnSummary.netTotalPaisa)}</strong></span>
                  <span>Due: <strong className="tabular-nums text-amber-700">{formatPaisa(grnSummary.duePaisa)}</strong></span>
                  <span className="rounded-full border px-2 py-0.5 text-[10px] font-bold">{grnSummary.status}</span>
                  <button
                    type="submit"
                    disabled={isPending || suppliers.length === 0 || medicines.length === 0}
                    className="rounded-md bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
                  >
                    Receive Invoice &amp; Update Stock
                  </button>
                </div>
              </div>
            </form>

            {/* Recent Purchase Invoices */}
            <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white">
              <div className="border-b border-[#E6EEF1] px-3.5 py-2 text-xs font-bold">Recent Purchase Bills (GRN)</div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F3F8F9] text-[10px] uppercase text-[#3F5D66]">
                  <tr>
                    <th className="px-3 py-2">Invoice #</th>
                    <th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2 text-right">Net Total</th>
                    <th className="px-3 py-2 text-right">Due</th>
                    <th className="px-3 py-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((p) => (
                    <tr key={p.id} className="border-t border-[#E6EEF1]">
                      <td className="px-3 py-2 font-mono font-semibold">{p.invoice_number}</td>
                      <td className="px-3 py-2">{p.suppliers?.name ?? '—'}</td>
                      <td className="px-3 py-2">{p.purchase_date}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatPaisa(toPaisa(p.net_total))}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatPaisa(toPaisa(p.due_amount))}</td>
                      <td className="px-3 py-2 text-center">
                        <span className="rounded-full border px-2 py-0.5 text-[10px] font-bold">{p.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 3: DISTRIBUTOR RETURNS */}
        {tab === 'returns' && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <form onSubmit={handleProcessReturn} className="space-y-3 rounded-lg border border-[#D5E2E6] bg-white p-4 text-xs lg:col-span-5">
              <h2 className="text-sm font-bold text-[#0F2B33]">Process Batch Return (Debit Note)</h2>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Supplier *</span>
                <select required value={retSupplierId} onChange={(e) => setRetSupplierId(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] px-2">
                  <option value="" disabled>
                    {suppliers.length === 0 ? 'Add a supplier first' : 'Select supplier...'}
                  </option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Batch *</span>
                <select required value={retBatchId} onChange={(e) => setRetBatchId(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] px-2">
                  <option value="" disabled>
                    {allBatches.length === 0 ? 'No batches available' : 'Select batch...'}
                  </option>
                  {allBatches.map(({ medicine, batch }) => (
                    <option key={batch.id} value={batch.id}>
                      {medicine.brand_name} — {batch.batch_number} (Exp: {batch.expiry_date}, Qty: {batch.qty_base_units})
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Return Qty (Base Units)</span>
                  <input required type="number" min={1} value={retQtyBase} onChange={(e) => setRetQtyBase(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] px-2 text-right tabular-nums" />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Debit Note #</span>
                  <input required value={retDebitNote} onChange={(e) => setRetDebitNote(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] px-2 font-mono uppercase" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Reason</span>
                <select value={retReason} onChange={(e) => setRetReason(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] px-2">
                  <option value="NEAR_EXPIRY">Near Expiry</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="DAMAGED">Damaged</option>
                  <option value="RECALL">DRAP Recall</option>
                </select>
              </label>
              <input value={retNote} onChange={(e) => setRetNote(e.target.value)} placeholder="Optional note..." className="h-9 w-full rounded border border-[#CBD9DE] px-2" />
              <button type="submit" disabled={isPending} className="h-9 w-full rounded-md bg-amber-600 font-bold text-white hover:bg-amber-700 disabled:opacity-60">
                Process Debit Note &amp; Deduct Stock
              </button>
            </form>

            <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white lg:col-span-7">
              <div className="border-b border-[#E6EEF1] px-3.5 py-2.5 text-xs font-bold">Return Debit Notes</div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F3F8F9] text-[10px] uppercase text-[#3F5D66]">
                  <tr>
                    <th className="px-3 py-2">Debit Note</th>
                    <th className="px-3 py-2">Medicine / Batch</th>
                    <th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Claim</th>
                  </tr>
                </thead>
                <tbody>
                  {returnsList.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-[#527079]">No distributor returns logged yet.</td></tr>
                  ) : (
                    returnsList.map((r) => (
                      <tr key={r.id} className="border-t border-[#E6EEF1]">
                        <td className="px-3 py-2 font-mono font-semibold">{r.debit_note_number}</td>
                        <td className="px-3 py-2">{r.medicines?.brand_name ?? '—'} · <span className="font-mono text-[11px]">{r.batches?.batch_number ?? '—'}</span></td>
                        <td className="px-3 py-2">{r.suppliers?.name ?? '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.qty_base_units}</td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{formatPaisa(fromPaisa(toPaisa(r.total_amount)) * 100)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}
      </AppShell>
  );
}
