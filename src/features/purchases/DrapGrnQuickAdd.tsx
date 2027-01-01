'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Loader2, PackagePlus, Search, X } from 'lucide-react';
import {
  listMasterMedicinesAction,
  type MasterMedicineRow,
} from '@/features/master-catalog/actions';
import {
  filterLocalMasterMatches,
  rankMasterMatches,
} from '@/features/master-catalog/search';
import { refreshPosCatalogAction } from '@/features/pos/actions';
import { cacheCatalogToIndexedDb } from '@/features/sync/worker';
import {
  cacheMasterMedicinesToDb,
  loadMasterMedicinesFromDb,
} from '@/features/sync/mirror';
import { calcAlignedGrnRates, parseDrapPackSize } from '@/lib/drap/pack-size';
import { type SupplierRow } from './index';
import {
  ensurePharmacyMedicineFromMasterAction,
  receivePurchaseInvoiceAction,
} from './actions';

export function DrapGrnQuickAdd({
  suppliers,
  supplierId,
  onChangeSupplier,
  invoiceNumber,
  purchaseDate,
  onSuccess,
  onError,
}: {
  suppliers: SupplierRow[];
  supplierId: string;
  onChangeSupplier: (id: string) => void;
  invoiceNumber: string;
  purchaseDate: string;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MasterMedicineRow[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [selected, setSelected] = useState<MasterMedicineRow | null>(null);
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [paidQty, setPaidQty] = useState('10');
  const [bonusQty, setBonusQty] = useState('0');
  const [tradeRate, setTradeRate] = useState('');
  const [discPct, setDiscPct] = useState('0');
  const [inlineStatus, setInlineStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const containerRef = useRef<HTMLDivElement>(null);
  const reqIdRef = useRef(0);
  const debounceRef = useRef<number | null>(null);
  // In-memory hot cache hydrated from Dexie for 0ms keystroke autocomplete
  const localCacheRef = useRef<MasterMedicineRow[]>([]);

  useEffect(() => {
    void loadMasterMedicinesFromDb().then((rows) => {
      if (rows.length > 0) {
        localCacheRef.current = rows;
      }
    });
  }, []);

  const parsedPack = selected
    ? parseDrapPackSize(selected.pack_size, selected.dosage_form)
    : { unitsPerStrip: 1, stripsPerBox: 1, totalUnitsPerPack: 1, baseUnit: 'Tab' };

  const rateCalc = calcAlignedGrnRates({
    paidPacks: Number(paidQty) || 0,
    bonusPacks: Number(bonusQty) || 0,
    unitsPerPack: parsedPack.totalUnitsPerPack,
    tradeRatePerPack: Number(tradeRate) || 0,
    tradeDiscountPct: Number(discPct) || 0,
    mrpPerPack: selected ? Number(selected.reference_mrp) || 0 : 0,
  });

  const mergeIntoLocalCache = (incoming: MasterMedicineRow[]) => {
    if (incoming.length === 0) return;
    const map = new Map(localCacheRef.current.map((r) => [r.id, r]));
    for (const r of incoming) map.set(r.id, r);
    localCacheRef.current = Array.from(map.values());
  };

  const closeDropdown = useCallback(() => {
    setIsOpen(false);
    setHighlightedIdx(-1);
  }, []);

  const clearSearch = useCallback(() => {
    reqIdRef.current += 1;
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setQuery('');
    setResults([]);
    setIsSearching(false);
    setHasSearched(false);
    setIsOpen(false);
    setHighlightedIdx(-1);
  }, []);

  const executeSearch = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) {
        reqIdRef.current += 1;
        setResults([]);
        setIsSearching(false);
        setHasSearched(false);
        setIsOpen(false);
        setHighlightedIdx(-1);
        return;
      }

      const currentReqId = ++reqIdRef.current;

      // 1. Immediate 0ms local hits from memory / Dexie cache
      const instantHits = filterLocalMasterMatches(localCacheRef.current, trimmed, 12);
      if (instantHits.length > 0) {
        setResults(instantHits);
        setHighlightedIdx(0);
      }

      setIsOpen(true);

      // If offline, stop at local cache hits without throwing network errors
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsSearching(false);
        setHasSearched(true);
        return;
      }

      setIsSearching(true);

      const res = await listMasterMedicinesAction(trimmed, 12);

      // Ignore stale in-flight responses from earlier keystrokes
      if (currentReqId !== reqIdRef.current) return;

      setIsSearching(false);
      setHasSearched(true);

      if (!res.ok) {
        if (instantHits.length === 0) {
          setResults([]);
          setHighlightedIdx(-1);
        }
        onError(res.error ?? 'Master catalog search unavailable (run migration 007).');
        return;
      }

      const fetched = rankMasterMatches(res.rows ?? [], trimmed);
      setResults(fetched);
      setHighlightedIdx(fetched.length > 0 ? 0 : -1);

      // Persist fetched rows into both hot memory cache & Dexie for instant repeat/offline search
      if (fetched.length > 0) {
        mergeIntoLocalCache(fetched);
        void cacheMasterMedicinesToDb(fetched);
      }
    },
    [onError],
  );

  // Instant as-you-type debounced search (120ms) when typing >= 2 chars
  useEffect(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const trimmed = query.trim();
    if (!trimmed) {
      reqIdRef.current += 1;
      setResults([]);
      setIsSearching(false);
      setHasSearched(false);
      setIsOpen(false);
      setHighlightedIdx(-1);
      return;
    }

    if (trimmed.length < 2) {
      return;
    }

    // Show instant cached hits synchronously before the 120ms network debounce fires
    const instantHits = filterLocalMasterMatches(localCacheRef.current, trimmed, 12);
    if (instantHits.length > 0) {
      setResults(instantHits);
      setIsOpen(true);
      setHighlightedIdx(0);
    }

    debounceRef.current = window.setTimeout(() => {
      void executeSearch(trimmed);
    }, 120);

    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [query, executeSearch]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeDropdown();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [closeDropdown]);

  const handleSelectMaster = (row: MasterMedicineRow) => {
    reqIdRef.current += 1;
    setSelected(row);
    setTradeRate(
      row.trade_price > 0
        ? String(row.trade_price)
        : String(Math.round(row.reference_mrp * 0.85 * 100) / 100),
    );
    clearSearch();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDropdown();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen && results.length > 0) {
        setIsOpen(true);
        setHighlightedIdx(0);
        return;
      }
      if (results.length > 0) {
        setHighlightedIdx((prev) => (prev + 1) % results.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setHighlightedIdx((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (isOpen && highlightedIdx >= 0 && results[highlightedIdx]) {
        handleSelectMaster(results[highlightedIdx]!);
        return;
      }
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      void executeSearch(query);
    }
  };

  const reportError = (msg: string) => {
    setInlineStatus({ type: 'error', text: msg });
    onError(msg);
  };

  const reportSuccess = (msg: string) => {
    setInlineStatus({ type: 'success', text: msg });
    onSuccess(msg);
  };

  const handleReceiveFromDrap = () => {
    setInlineStatus(null);
    if (!supplierId) {
      return reportError(
        suppliers.length === 0
          ? 'Add at least one Supplier in the Suppliers tab first before receiving stock.'
          : 'Select a Supplier before clicking Receive DRAP Stock.',
      );
    }
    if (!selected) return reportError('Search and select a DRAP medicine first.');
    if (!batchNumber.trim()) return reportError('Enter Batch #.');
    if (!expiryDate) return reportError('Enter Expiry Date.');
    if (rateCalc.totalBaseUnits <= 0) {
      return reportError('Paid Packs + Bonus Packs must be greater than 0.');
    }

    const paidNum = Math.max(0, Number(paidQty) || 0);
    const bonusNum = Math.max(0, Number(bonusQty) || 0);
    const discNum = Math.min(100, Math.max(0, Number(discPct) || 0));
    const receivedBrand = selected.brand_name;
    const savedBatch = batchNumber.trim().toUpperCase();
    const totalPacks = rateCalc.totalPacks;
    const totalBaseUnits = rateCalc.totalBaseUnits;
    const unitCost2dp = rateCalc.unitCost2dp;
    const unitRetail2dp = rateCalc.unitRetail2dp;
    const finalInvoiceNo = invoiceNumber.trim() || `DRAP-${Date.now().toString().slice(-6)}`;

    startTransition(async () => {
      try {
        const ensured = await ensurePharmacyMedicineFromMasterAction({
          masterMedicineId: selected.id,
          brandName: selected.brand_name,
          genericSalt: selected.generic_salt,
          manufacturer: selected.manufacturer,
          dosageForm: selected.dosage_form,
          packSize: selected.pack_size,
          barcode: selected.barcode,
          scheduleType: selected.schedule_type,
        });
        if (!ensured.ok || !ensured.medicineId) {
          reportError(`[Create Medicine] ${ensured.error ?? 'Could not create medicine from DRAP record.'}`);
          return;
        }

        const grnRes = await receivePurchaseInvoiceAction({
          supplierId,
          invoiceNumber: finalInvoiceNo,
          purchaseDate,
          paidAmount: 0,
          note: `DRAP Quick-GRN (${paidNum}+${bonusNum} packs × ${parsedPack.totalUnitsPerPack} = ${totalBaseUnits} ${parsedPack.baseUnit}, ${discNum}% disc)`,
          items: [
            {
              medicineId: ensured.medicineId,
              batchNumber: savedBatch,
              expiryDate,
              qtyBaseUnits: totalBaseUnits,
              unitLabel: parsedPack.baseUnit,
              purchaseRate: unitCost2dp,
              retailRate: unitRetail2dp,
              discountPercent: 0,
              taxPercent: Number(selected.gst_rate) || 0,
              bonusQty: bonusNum,
              tradeDiscountPct: discNum,
              effectiveUnitCost: unitCost2dp,
            },
          ],
        });

        if (!grnRes.ok) {
          reportError(`[Save GRN] ${grnRes.error ?? 'Could not save DRAP GRN to Supabase.'}`);
          return;
        }

        // Display exact DB-stored net_total returned by RPC (Rs. 0.00 variance vs ledger!)
        const exactStoredPayable = grnRes.netTotal ?? rateCalc.expectedServerTotal;

        // Immediately refresh Dexie v2 catalog mirror & Next.js server cache so /inventory and /pos update instantly
        const refreshed = await refreshPosCatalogAction();
        if (refreshed.ok && refreshed.medicines) {
          await cacheCatalogToIndexedDb(refreshed.medicines);
        }
        router.refresh();

        setSelected(null);
        setBatchNumber('');
        setExpiryDate('');
        setPaidQty('10');
        setBonusQty('0');
        setDiscPct('0');
        reportSuccess(
          `Saved GRN ${grnRes.invoiceNumber ?? finalInvoiceNo}: Batch ${savedBatch} · ${totalPacks} packs (${paidNum} paid + ${bonusNum} bonus = ${totalBaseUnits} ${parsedPack.baseUnit}) of ${receivedBrand} · Cost Rs. ${unitCost2dp.toFixed(2)}/${parsedPack.baseUnit} · Exact Payable Rs. ${exactStoredPayable.toFixed(2)}.`,
        );
      } catch (err) {
        reportError(err instanceof Error ? err.message : 'Unexpected error while saving DRAP stock.');
      }
    });
  };

  return (
    <div className="rounded-lg border border-[#0E7C86]/30 bg-[#F3F8F9] p-3 text-xs">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-[#095A66]">
            Quick Receive from DRAP Global Catalog (with Bonus Stock)
          </h3>
          <p className="text-[11px] text-[#527079]">
            Type 2+ characters for instant autocomplete — prefix matches ranked first, cached locally for 0ms repeat &amp; offline search.
          </p>
        </div>
      </div>

      <div ref={containerRef} className="relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78929A]" />
            <input
              type="text"
              role="combobox"
              aria-expanded={isOpen}
              aria-autocomplete="list"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => {
                if (results.length > 0 || (hasSearched && query.trim().length >= 2)) {
                  setIsOpen(true);
                }
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Search DRAP brand, salt, manufacturer, or barcode..."
              className="h-8 w-full rounded border border-[#CBD9DE] bg-white pl-8 pr-8 text-xs outline-none focus:border-[#0E7C86]"
            />
            {query && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear DRAP search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#78929A] hover:bg-[#EEF4F6] hover:text-[#14313A]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="button"
            title="Search DRAP global medicine catalog"
            aria-label="Search DRAP global medicine catalog"
            onClick={() => {
              if (debounceRef.current !== null) {
                window.clearTimeout(debounceRef.current);
                debounceRef.current = null;
              }
              void executeSearch(query);
            }}
            disabled={isPending || !query.trim()}
            className="h-8 shrink-0 rounded bg-[#095A66] px-3 text-xs font-semibold text-white hover:bg-[#0E7C86] disabled:opacity-60"
          >
            Search DRAP
          </button>
        </div>

        {isOpen && (
          <div
            role="listbox"
            className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-md border border-[#CBD9DE] bg-white shadow-lg"
          >
            {isSearching && results.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-3 text-xs text-[#527079]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0E7C86]" aria-hidden="true" />
                Searching...
              </div>
            ) : results.length === 0 ? (
              <div className="px-3 py-3 text-xs text-[#527079]">
                No matching DRAP medicine found
              </div>
            ) : (
              <>
                {isSearching && (
                  <div className="flex items-center gap-1.5 border-b border-[#EDF3F5] bg-[#F8FBFC] px-3 py-1 text-[10px] text-[#527079]">
                    <Loader2 className="h-3 w-3 animate-spin text-[#0E7C86]" aria-hidden="true" />
                    Refreshing from live catalog...
                  </div>
                )}
                {results.map((r, idx) => {
                  const active = idx === highlightedIdx;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onClick={() => handleSelectMaster(r)}
                      className={`flex w-full items-center justify-between border-b border-[#EDF3F5] px-3 py-2 text-left transition last:border-b-0 ${
                        active ? 'bg-[#E2F4F6]' : 'hover:bg-[#F3F8F9]'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-[#0F2B33]">{r.brand_name}</div>
                        <div className="text-[10px] text-[#527079]">
                          {r.generic_salt || '—'} · {r.manufacturer} · {r.pack_size}
                        </div>
                      </div>
                      <div className="ml-3 shrink-0 text-right font-mono text-[11px] font-semibold text-[#095A66]">
                        MRP Rs. {Number(r.reference_mrp).toFixed(2)}
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        )}
      </div>

      {selected && (
        <div className="mt-3 space-y-2 rounded border border-[#CBD9DE] bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF3F5] pb-2">
            <div>
              <div className="font-bold text-[#0F2B33]">{selected.brand_name}</div>
              <div className="text-[11px] text-[#527079]">
                {selected.generic_salt || '—'} · {selected.manufacturer} · {selected.pack_size}
              </div>
            </div>
            <span className="rounded bg-[#E2F4F6] px-2 py-0.5 font-mono text-[11px] font-bold text-[#095A66]">
              DRAP MRP: Rs. {Number(selected.reference_mrp).toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            <label className="space-y-0.5">
              <span className="text-[10px] font-semibold uppercase text-[#527079]">Batch # *</span>
              <input
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="B-2027A"
                className="h-8 w-full rounded border border-[#CBD9DE] px-2 font-mono uppercase"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] font-semibold uppercase text-[#527079]">Expiry *</span>
              <input
                required
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="h-8 w-full rounded border border-[#CBD9DE] px-2"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] font-semibold uppercase text-[#527079]">Paid Packs</span>
              <input
                type="number"
                min="0"
                value={paidQty}
                onChange={(e) => setPaidQty(e.target.value)}
                className="h-8 w-full rounded border border-[#CBD9DE] px-2 text-right tabular-nums"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] font-semibold uppercase text-[#095A66]">Bonus Packs</span>
              <input
                type="number"
                min="0"
                value={bonusQty}
                onChange={(e) => setBonusQty(e.target.value)}
                className="h-8 w-full rounded border border-[#0E7C86]/40 bg-[#F3F8F9] px-2 text-right tabular-nums"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] font-semibold uppercase text-[#527079]">Rate / Pack</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={tradeRate}
                onChange={(e) => setTradeRate(e.target.value)}
                className="h-8 w-full rounded border border-[#CBD9DE] px-2 text-right tabular-nums"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] font-semibold uppercase text-[#527079]">Disc %</span>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={discPct}
                onChange={(e) => setDiscPct(e.target.value)}
                className="h-8 w-full rounded border border-[#CBD9DE] px-2 text-right tabular-nums"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium tabular-nums">
              <label className="inline-flex items-center gap-1">
                <span className="text-[#527079]">Supplier:</span>
                <select
                  value={supplierId}
                  onChange={(e) => onChangeSupplier(e.target.value)}
                  className="h-7 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-1.5 text-[11px] font-semibold text-[#14313A]"
                >
                  <option value="">
                    {suppliers.length === 0 ? 'Add supplier first' : 'Select supplier...'}
                  </option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                Total Stock:{' '}
                <strong>
                  {rateCalc.totalPacks} pack(s) = {rateCalc.totalBaseUnits} {parsedPack.baseUnit}
                </strong>
              </span>
              <span>
                Payable (exact RPC):{' '}
                <strong>Rs. {rateCalc.expectedServerTotal.toFixed(2)}</strong>
              </span>
              <span className="text-[#095A66]">
                Cost / {parsedPack.baseUnit}:{' '}
                <strong>Rs. {rateCalc.unitCost2dp.toFixed(2)}</strong> · Retail / {parsedPack.baseUnit}:{' '}
                <strong>Rs. {rateCalc.unitRetail2dp.toFixed(2)}</strong>
              </span>
            </div>
            <button
              type="button"
              title="Save this DRAP medicine batch into Inventory, POS & Purchases ledger"
              aria-label="Receive DRAP stock and update inventory"
              onClick={handleReceiveFromDrap}
              disabled={isPending}
              className="inline-flex h-8 items-center gap-1.5 rounded bg-[#0D9488] px-3 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isPending ? 'Saving to Inventory...' : 'Receive DRAP Stock'}
            </button>
          </div>
        </div>
      )}

      {inlineStatus && (
        <div
          role={inlineStatus.type === 'error' ? 'alert' : 'status'}
          className={`mt-2 flex items-start gap-2 rounded-md border px-3 py-2 text-xs font-semibold ${
            inlineStatus.type === 'error'
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-emerald-300 bg-emerald-50 text-emerald-900'
          }`}
        >
          {inlineStatus.type === 'error' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          )}
          <span className="flex-1">{inlineStatus.text}</span>
          <button
            type="button"
            onClick={() => setInlineStatus(null)}
            aria-label="Dismiss status"
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
