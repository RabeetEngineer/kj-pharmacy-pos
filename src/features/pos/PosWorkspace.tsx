'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  History,
  LogOut,
  PauseCircle,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  calcChange,
  calcLineTotal,
  formatPaisa,
  toPaisa,
} from '@/lib/money';
import { formatStockBreakdown } from '@/lib/units';
import {
  REFERENCE_TODAY,
  SAMPLE_POS_ROWS,
  type PosSampleRow,
} from './sample-data';
import { ExpiryBadge, RxBadge, StockBadge, UnitBadge } from './badges';

type PaymentMode = 'Cash' | 'Card' | 'Udhaar';
type BillType = 'Sale' | 'Return';

const SHORTCUT_KEYS = [
  { key: 'F1', label: 'Search' },
  { key: 'F2', label: 'Qty' },
  { key: 'F3', label: 'Disc%' },
  { key: 'F4', label: 'Customer' },
  { key: 'F5', label: 'Batch' },
  { key: 'F6', label: 'Unit' },
  { key: 'F8', label: 'Return' },
  { key: 'F9', label: 'Hold' },
  { key: 'F11', label: 'Fullscr' },
  { key: 'F12', label: 'Save & Print' },
  { key: 'Alt+G', label: 'Substitutes' },
  { key: 'Esc', label: 'Cancel' },
] as const;

export function PosWorkspace() {
  const [rows, setRows] = useState<PosSampleRow[]>(SAMPLE_POS_ROWS);
  const [selectedId, setSelectedId] = useState<string>(SAMPLE_POS_ROWS[0]?.id ?? '');
  const [customerName, setCustomerName] = useState('Walk-in Patient');
  const [mobileNumber, setMobileNumber] = useState('');
  const [prescriberName, setPrescriberName] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [billType, setBillType] = useState<BillType>('Sale');
  const [cashReceivedInput, setCashReceivedInput] = useState('2000');
  const [entryCode, setEntryCode] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const rxDialogRef = useRef<HTMLDialogElement>(null);
  const entryInputRef = useRef<HTMLInputElement>(null);

  const lineResults = useMemo(() => {
    return rows.map((row) => ({
      id: row.id,
      calc: calcLineTotal({
        unitPricePaisa: row.ratePaisa,
        qty: row.qty,
        discountPercent: row.discountPercent,
        taxPercent: row.taxPercent,
      }),
    }));
  }, [rows]);

  const totals = useMemo(() => {
    let activeItems = 0;
    let totalQty = 0;
    let grossPaisa = 0;
    let discountPaisa = 0;
    let taxPaisa = 0;
    let netPaisa = 0;

    rows.forEach((row, idx) => {
      const calc = lineResults[idx]?.calc;
      if (!calc) return;
      if (row.qty > 0) activeItems += 1;
      totalQty += row.qty;
      grossPaisa += calc.grossPaisa;
      discountPaisa += calc.discountPaisa;
      taxPaisa += calc.taxPaisa;
      netPaisa += calc.netPaisa;
    });

    return { activeItems, totalQty, grossPaisa, discountPaisa, taxPaisa, netPaisa };
  }, [rows, lineResults]);

  const cashReceivedPaisa = useMemo(() => {
    const cleaned = cashReceivedInput.trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return toPaisa(parsed);
  }, [cashReceivedInput]);

  const changePaisa = useMemo(
    () => calcChange(totals.netPaisa, cashReceivedPaisa),
    [totals.netPaisa, cashReceivedPaisa],
  );

  const selectedRow = useMemo(
    () => rows.find((r) => r.id === selectedId) ?? rows[0] ?? null,
    [rows, selectedId],
  );

  const notify = (msg: string) => {
    setStatusNotice(msg);
  };

  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F1') {
        event.preventDefault();
        entryInputRef.current?.focus();
      } else if (event.key === 'F9') {
        event.preventDefault();
        notify('Invoice parked to Hold Queue (live persistence arrives in Phase 2).');
      } else if (event.key === 'F12') {
        event.preventDefault();
        notify(`Draft verified (${formatPaisa(totals.netPaisa)}). Live save & print activates in Phase 2.`);
      } else if (event.altKey && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        notify(
          selectedRow
            ? `Showing generic substitutes for: ${selectedRow.saltFormula}`
            : 'Select a medicine row to view substitutes.',
        );
      } else if (event.ctrlKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        notify('Draft saved locally (Supabase checkout lands in Phase 2).');
      } else if (event.ctrlKey && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        notify(
          selectedRow
            ? `Batch history lookup for ${selectedRow.medicineName} (${selectedRow.batchNumber}).`
            : 'Select a row to view batch history.',
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedRow, totals.netPaisa]);

  const updateRowField = (
    id: string,
    field: 'qty' | 'discountPercent',
    rawValue: string,
  ) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0) return;
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (field === 'qty') {
          if (row.isBlocked) return row;
          return { ...row, qty: Math.floor(num) };
        }
        return { ...row, discountPercent: Math.min(100, num) };
      }),
    );
  };

  const handleClearAll = () => {
    setRows(SAMPLE_POS_ROWS);
    setSelectedId(SAMPLE_POS_ROWS[0]?.id ?? '');
    setCustomerName('Walk-in Patient');
    setMobileNumber('');
    setPrescriberName('');
    setPaymentMode('Cash');
    setBillType('Sale');
    setCashReceivedInput('2000');
    notify('Sample POS grid reset.');
  };

  const handleEntryKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && entryCode.trim()) {
      event.preventDefault();
      notify(`Barcode / search "${entryCode.trim()}" queued — live catalog search lands in Phase 2.`);
      setEntryCode('');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      {/* TOP TEAL BAR */}
      <header className="bg-gradient-to-r from-[#095A66] to-[#0E7C86] text-white shadow-sm">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2">
          {/* Left: Brand & Branch + Quick Route Links */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white/15 text-sm font-black tracking-tight ring-1 ring-white/25">
                KJ
              </div>
              <div className="leading-tight">
                <div className="text-sm font-bold tracking-tight">KJ Pharmacy POS</div>
                <div className="text-[11px] text-teal-100">Main Branch · Lahore</div>
              </div>
            </div>

            <nav className="hidden items-center gap-1 border-l border-white/20 pl-3 md:flex" aria-label="Workspace navigation">
              <Link
                href="/pos"
                className="rounded bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                POS
              </Link>
              <Link
                href="/inventory"
                className="rounded px-2.5 py-1 text-[11px] font-medium text-teal-100 transition hover:bg-white/15 hover:text-white"
              >
                Inventory
              </Link>
              <Link
                href="/admin"
                className="rounded px-2.5 py-1 text-[11px] font-medium text-teal-100 transition hover:bg-white/15 hover:text-white"
              >
                Admin
              </Link>
            </nav>
          </div>

          {/* Center: Compact Status Pills & Quick Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold tabular-nums ring-1 ring-white/20">
              Today: PKR 84,650
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-medium text-teal-50 ring-1 ring-white/15">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Shift A · 08:00–17:00
            </span>
            <button
              type="button"
              onClick={() => notify('Cash Book drawer opens here in Phase 3.')}
              className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-medium transition hover:bg-white/25"
            >
              <Wallet className="h-3 w-3" aria-hidden="true" />
              Cash Book
            </button>
            <button
              type="button"
              onClick={() => notify('Recent Bills lookup opens here in Phase 2.')}
              className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-medium transition hover:bg-white/25"
            >
              <FileText className="h-3 w-3" aria-hidden="true" />
              Recent Bills
            </button>
          </div>

          {/* Right: Sync Pill, Counter, Cashier, Logout */}
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 ring-1 ring-emerald-300/40">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              Synced Online
            </span>
            <div className="hidden items-center gap-1.5 border-l border-white/20 pl-2 text-[11px] sm:flex">
              <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono font-semibold">C1</span>
              <span className="font-medium text-teal-50">Ali Raza</span>
            </div>
            <button
              type="button"
              onClick={() => notify('Auth & session logout arrives in Phase 2.')}
              className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-[#095A66]/60 px-2 py-1 text-[11px] font-semibold transition hover:bg-[#095A66]"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              F10 Logout
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-2 px-3 py-2.5">
        {/* Status Toast Strip */}
        {statusNotice && (
          <div
            role="status"
            className="flex items-center justify-between rounded-md border border-[#0E7C86]/30 bg-[#E2F4F6] px-3 py-1.5 text-xs font-medium text-[#095A66]"
          >
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="rounded p-0.5 hover:bg-[#0E7C86]/10"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* INVOICE STRIP + 2x2 ACTION CLUSTER */}
        <section
          aria-label="Invoice header details"
          className="rounded-lg border border-[#D5E2E6] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(15,43,51,0.04)]"
        >
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            {/* Left Fields */}
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Customer / Patient
                </span>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="h-8 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs font-medium text-[#14313A] outline-none transition focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/15"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Mobile #
                </span>
                <input
                  type="tel"
                  placeholder="03XX-XXXXXXX"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  className="h-8 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs font-medium tabular-nums text-[#14313A] outline-none transition focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/15"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Doctor / Prescriber
                </span>
                <input
                  type="text"
                  placeholder="Dr. Name (for Rx)"
                  value={prescriberName}
                  onChange={(e) => setPrescriberName(e.target.value)}
                  className="h-8 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs font-medium text-[#14313A] outline-none transition focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/15"
                />
              </label>

              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Payment Mode
                </span>
                <div className="grid h-8 grid-cols-3 overflow-hidden rounded border border-[#CBD9DE] bg-[#F8FBFC] text-[11px] font-semibold">
                  {(['Cash', 'Card', 'Udhaar'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMode(mode)}
                      className={`transition ${
                        paymentMode === mode
                          ? 'bg-[#0E7C86] text-white'
                          : 'text-[#14313A] hover:bg-[#E2F4F6]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Bill Type
                </span>
                <div className="grid h-8 grid-cols-2 overflow-hidden rounded border border-[#CBD9DE] bg-[#F8FBFC] text-[11px] font-semibold">
                  {(['Sale', 'Return'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setBillType(type)}
                      className={`transition ${
                        billType === type
                          ? type === 'Return'
                            ? 'bg-amber-600 text-white'
                            : 'bg-[#095A66] text-white'
                          : 'text-[#14313A] hover:bg-[#E2F4F6]'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Compact Right 2x2 Action Cluster */}
            <div className="grid shrink-0 grid-cols-2 gap-1.5 border-t border-[#E6EEF1] pt-2 lg:w-[238px] lg:border-l lg:border-t-0 lg:pl-2.5 lg:pt-0">
              <button
                type="button"
                onClick={() => rxDialogRef.current?.showModal()}
                className="inline-flex h-8 items-center justify-center gap-1 rounded bg-[#0E7C86] px-2 text-[11px] font-semibold text-white transition hover:bg-[#095A66]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                AI Scan Rx
              </button>
              <button
                type="button"
                onClick={() => notify('Invoice parked to Hold Queue (F9).')}
                className="inline-flex h-8 items-center justify-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] transition hover:bg-[#EEF4F6]"
              >
                <PauseCircle className="h-3.5 w-3.5 text-[#0E7C86]" aria-hidden="true" />
                Hold (F9)
              </button>
              <button
                type="button"
                onClick={() => notify('Manual sync queued — offline outbox sync arrives in Phase 4.')}
                className="inline-flex h-8 items-center justify-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] transition hover:bg-[#EEF4F6]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Sync
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex h-8 items-center justify-center gap-1 rounded border border-red-300 bg-white px-2 text-[11px] font-semibold text-red-700 transition hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear All
              </button>
            </div>
          </div>
        </section>

        {/* HIGH-DENSITY DATA GRID */}
        <section className="flex flex-1 flex-col overflow-hidden rounded-lg border border-[#D5E2E6] bg-white shadow-[0_1px_2px_rgba(15,43,51,0.04)]">
          <div
            tabIndex={0}
            role="region"
            aria-label="Active pharmacy bill items"
            className="flex-1 overflow-auto"
          >
            <table className="w-full min-w-[1080px] border-separate border-spacing-0 text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#F3F8F9] text-[10px] font-bold uppercase tracking-wider text-[#3F5D66]">
                <tr>
                  <th className="w-9 border-b border-[#D5E2E6] px-2 py-2 text-center">#</th>
                  <th className="w-28 border-b border-[#D5E2E6] px-2 py-2">Code/Scan</th>
                  <th className="border-b border-[#D5E2E6] px-2 py-2">Medicine Name</th>
                  <th className="w-16 border-b border-[#D5E2E6] px-2 py-2">Rack</th>
                  <th className="w-24 border-b border-[#D5E2E6] px-2 py-2">Batch #</th>
                  <th className="w-32 border-b border-[#D5E2E6] px-2 py-2">Expiry</th>
                  <th className="w-28 border-b border-[#D5E2E6] px-2 py-2">Stock</th>
                  <th className="w-16 border-b border-[#D5E2E6] px-2 py-2 text-center">Unit</th>
                  <th className="w-20 border-b border-[#D5E2E6] px-2 py-2 text-right">Qty</th>
                  <th className="w-24 border-b border-[#D5E2E6] px-2 py-2 text-right">MRP/Rate</th>
                  <th className="w-20 border-b border-[#D5E2E6] px-2 py-2 text-right">Disc%</th>
                  <th className="w-16 border-b border-[#D5E2E6] px-2 py-2 text-right">Tax%</th>
                  <th className="w-28 border-b border-[#D5E2E6] px-2 py-2 text-right">Net Amt</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const isActive = row.id === selectedRow?.id;
                  const calc = lineResults[idx]?.calc;

                  return (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedId(row.id)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#E2F4F6]'
                          : row.isBlocked
                            ? 'bg-red-50/40 hover:bg-red-50/70'
                            : 'hover:bg-[#F6FAFB]'
                      }`}
                    >
                      <td
                        className={`border-b border-[#E6EEF1] px-2 py-1.5 text-center font-mono text-[11px] text-[#527079] ${
                          isActive ? 'shadow-[inset_3px_0_0_#0E7C86]' : ''
                        }`}
                      >
                        {idx + 1}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 font-mono text-[11px] text-[#3F5D66]">
                        {row.code}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-[#14313A]">
                            {row.medicineName}
                          </span>
                          <RxBadge type={row.rxType} />
                          {row.isBlocked && (
                            <span className="rounded border border-red-300 bg-red-100 px-1 py-0.5 text-[9px] font-bold uppercase text-red-700">
                              Blocked
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 font-mono text-[11px] text-[#3F5D66]">
                        {row.rack}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 font-mono text-[11px] font-medium text-[#14313A]">
                        {row.batchNumber}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5">
                        <ExpiryBadge
                          expiryDate={row.expiryDate}
                          referenceDate={REFERENCE_TODAY}
                        />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5">
                        <StockBadge
                          stockBaseUnits={row.stockBaseUnits}
                          reorderLevel={row.reorderLevel}
                          unitLabel={row.unitConfig.baseUnit}
                        />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-center">
                        <UnitBadge unit={row.unitBadge} />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1 text-right">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          disabled={row.isBlocked}
                          aria-label={`Quantity for ${row.medicineName}`}
                          value={row.qty}
                          onChange={(e) => updateRowField(row.id, 'qty', e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="h-7 w-16 rounded border border-[#CBD9DE] bg-white px-1.5 text-right text-xs font-semibold tabular-nums text-[#14313A] outline-none focus:border-[#0E7C86] focus:ring-1 focus:ring-[#0E7C86] disabled:cursor-not-allowed disabled:bg-red-50 disabled:text-red-400"
                        />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-right font-medium tabular-nums text-[#14313A]">
                        {formatPaisa(row.ratePaisa, false)}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1 text-right">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          disabled={row.isBlocked}
                          aria-label={`Discount percent for ${row.medicineName}`}
                          value={row.discountPercent}
                          onChange={(e) =>
                            updateRowField(row.id, 'discountPercent', e.target.value)
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="h-7 w-14 rounded border border-[#CBD9DE] bg-white px-1.5 text-right text-xs tabular-nums text-[#14313A] outline-none focus:border-[#0E7C86] focus:ring-1 focus:ring-[#0E7C86] disabled:cursor-not-allowed disabled:bg-slate-100"
                        />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-right tabular-nums text-[#527079]">
                        {row.taxPercent}%
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-right font-bold tabular-nums text-[#0F2B33]">
                        {calc ? formatPaisa(calc.netPaisa, false) : '0.00'}
                      </td>
                    </tr>
                  );
                })}

                {/* Blank Active Entry Row at Bottom */}
                <tr className="bg-[#FAFDFE]">
                  <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-center font-mono text-[11px] text-[#0E7C86]">
                    +
                  </td>
                  <td className="border-b border-[#E6EEF1] px-2 py-1.5" colSpan={2}>
                    <div className="flex items-center gap-1.5">
                      <Search className="h-3.5 w-3.5 shrink-0 text-[#0E7C86]" aria-hidden="true" />
                      <input
                        ref={entryInputRef}
                        type="text"
                        value={entryCode}
                        onChange={(e) => setEntryCode(e.target.value)}
                        onKeyDown={handleEntryKeyDown}
                        placeholder="Scan barcode or type medicine name / salt (F1)..."
                        className="h-7 w-full rounded border border-[#0E7C86]/40 bg-white px-2 text-xs text-[#14313A] outline-none placeholder:text-[#78929A] focus:border-[#0E7C86] focus:ring-2 focus:ring-[#0E7C86]/20"
                      />
                    </div>
                  </td>
                  <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-[11px] text-[#78929A]" colSpan={10}>
                    Press Enter to add item · FEFO batch selected automatically
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* SELECTED-ROW INFO STRIP */}
          {selectedRow && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D5E2E6] bg-[#F3F8F9] px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <div>
                  <span className="font-semibold text-[#527079]">Salt/Formula: </span>
                  <span className="font-semibold text-[#14313A]">{selectedRow.saltFormula}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#527079]">Company: </span>
                  <span className="font-medium text-[#14313A]">{selectedRow.company}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#527079]">Avail.: </span>
                  <span className="font-semibold tabular-nums text-[#095A66]">
                    {formatStockBreakdown(selectedRow.stockBaseUnits, selectedRow.unitConfig)}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#527079]">Rack: </span>
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#14313A] ring-1 ring-[#D5E2E6]">
                    {selectedRow.rack}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    notify(`Substitutes with salt "${selectedRow.saltFormula}" (Phase 2).`)
                  }
                  className="inline-flex h-7 items-center gap-1 rounded border border-[#0E7C86]/35 bg-white px-2 text-[11px] font-semibold text-[#095A66] transition hover:bg-[#E2F4F6]"
                >
                  Alt+G Show Substitutes
                </button>
                <button
                  type="button"
                  onClick={() =>
                    notify(
                      `Price check: ${selectedRow.medicineName} — ${formatPaisa(selectedRow.ratePaisa)} / ${selectedRow.unitBadge}`,
                    )
                  }
                  className="inline-flex h-7 items-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] transition hover:bg-[#EEF4F6]"
                >
                  Alt+S Price Check
                </button>
                <button
                  type="button"
                  onClick={() =>
                    notify(
                      `Batch history for ${selectedRow.medicineName} (${selectedRow.batchNumber}).`,
                    )
                  }
                  className="inline-flex h-7 items-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] transition hover:bg-[#EEF4F6]"
                >
                  <History className="h-3 w-3 text-[#0E7C86]" aria-hidden="true" />
                  Ctrl+H Batch History
                </button>
              </div>
            </div>
          )}
        </section>

        {/* BOTTOM SETTLEMENT BAR */}
        <section
          aria-label="Invoice totals and settlement"
          className="rounded-lg border border-[#D5E2E6] bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,43,51,0.05)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Totals Summary */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Items / Qty
                </div>
                <div className="font-bold tabular-nums text-[#14313A]">
                  {totals.activeItems} / {totals.totalQty}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Gross
                </div>
                <div className="font-semibold tabular-nums text-[#14313A]">
                  {formatPaisa(totals.grossPaisa, false)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Discount
                </div>
                <div className="font-semibold tabular-nums text-amber-700">
                  -{formatPaisa(totals.discountPaisa, false)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  GST / Tax
                </div>
                <div className="font-semibold tabular-nums text-[#14313A]">
                  {formatPaisa(totals.taxPaisa, false)}
                </div>
              </div>
            </div>

            {/* Net Payable + Cash Received + Change + Action Buttons */}
            <div className="flex flex-wrap items-center gap-3">
              {/* High-Contrast Dark Slate-Navy NET PAYABLE Box */}
              <div className="flex items-baseline gap-3 rounded-lg bg-[#0F2B33] px-4 py-2 text-white shadow-inner">
                <span className="text-[10px] font-bold uppercase tracking-widest text-teal-200">
                  Net Payable
                </span>
                <span className="text-xl font-extrabold tabular-nums tracking-tight">
                  {formatPaisa(totals.netPaisa)}
                </span>
              </div>

              {/* Cash Received Input */}
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Cash Received
                </span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={cashReceivedInput}
                  onChange={(e) => setCashReceivedInput(e.target.value)}
                  className="h-9 w-28 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-right text-sm font-bold tabular-nums text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
                />
              </label>

              {/* Green Change Pill with generous spacing before action buttons */}
              <div className="mr-4 flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Change
                </span>
                <div className="inline-flex h-9 min-w-[116px] items-center justify-center rounded-full border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold tabular-nums text-emerald-800">
                  {formatPaisa(changePaisa)}
                </div>
              </div>

              {/* Settlement Buttons */}
              <div className="flex items-center gap-2 border-l border-[#E6EEF1] pl-4">
                <button
                  type="button"
                  onClick={() =>
                    notify(
                      `Save & Print preview ready (${formatPaisa(totals.netPaisa)}). Live printing arrives in Phase 2.`,
                    )
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#0D9488] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#0F766E]"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  F12 Save &amp; Print
                </button>
                <button
                  type="button"
                  onClick={() =>
                    notify('Draft saved locally (Supabase checkout lands in Phase 2).')
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#0E7C86] bg-white px-3.5 text-xs font-bold text-[#095A66] transition hover:bg-[#E2F4F6]"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Ctrl+S Save Only
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* BOTTOM FUNCTION-KEY BAR */}
      <footer className="bg-[#0F2B33] px-3 py-1.5 text-white">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {SHORTCUT_KEYS.map((item) => (
            <div key={item.key} className="inline-flex items-center gap-1 text-[11px]">
              <kbd className="rounded border border-white/25 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-200">
                {item.key}
              </kbd>
              <span className="text-slate-200">{item.label}</span>
            </div>
          ))}
        </div>
      </footer>

      {/* AI SCAN RX STUB MODAL (Native <dialog>) */}
      <dialog
        ref={rxDialogRef}
        aria-labelledby="ai-scan-rx-title"
        className="m-auto w-full max-w-md rounded-xl border border-[#D5E2E6] bg-white p-0 text-[#14313A] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#E6EEF1] bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-200" aria-hidden="true" />
            <h1 id="ai-scan-rx-title" className="text-sm font-bold">
              AI Scan Rx (Coming in Phase 5)
            </h1>
          </div>
          <form method="dialog">
            <button
              type="submit"
              aria-label="Close modal"
              className="rounded p-1 text-teal-100 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>

        <div className="space-y-3 p-4 text-xs">
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#0E7C86]/40 bg-[#F3F8F9] px-4 py-7 text-center">
            <Camera className="mb-2 h-8 w-8 text-[#0E7C86]" aria-hidden="true" />
            <p className="font-semibold text-[#14313A]">
              Prescription OCR &amp; Salt Matching Placeholder
            </p>
            <p className="mt-1 max-w-xs text-[11px] text-[#527079]">
              Snap or upload a doctor&apos;s prescription photo to auto-match brand names, generic
              salts, and FEFO stock directly into the POS grid.
            </p>
          </div>
          <div className="flex justify-end">
            <form method="dialog">
              <button
                type="submit"
                autoFocus
                className="rounded-md bg-[#0E7C86] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#095A66]"
              >
                Close
              </button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  );
}
