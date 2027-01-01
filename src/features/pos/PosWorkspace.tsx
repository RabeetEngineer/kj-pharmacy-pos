'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  History,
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
import { AppHeader } from '@/components/AppHeader';
import { OfflineBanner } from '@/components/OfflineBanner';
import { saveOfflineSessionMeta } from '@/lib/offline/session-meta';
import {
  calcChange,
  calcLineTotal,
  formatPaisa,
  fromPaisa,
  toPaisa,
} from '@/lib/money';
import {
  breakdownBaseUnits,
  formatStockBreakdown,
  isBatchBlockedForSale,
  toBaseUnits,
  type UnitLevel,
} from '@/lib/units';
import { doesBarcodeMatchGtin, parseGs1Barcode } from '@/lib/barcode/gs1';
import { canDispenseForLicense, type DrugLicenseType } from '@/features/compliance';
import type { BatchRow, MedicineRow } from '@/features/inventory';
import type { CustomerRow } from '@/features/khata';
import {
  cacheCatalogToIndexedDb,
  listPendingSales,
  queueOfflineSale,
  removeSyncedSale,
  replayPendingSales,
} from '@/features/sync/worker';
import {
  applyPendingSalesToMedicines,
  cacheCustomersToDb,
  cacheDemandBookToDb,
  cacheRecentBillsToDb,
  loadCatalogFromDb,
  loadCustomersFromDb,
  loadDemandBookFromDb,
  queuePendingMutation,
  replayPendingMutations,
} from '@/features/sync/mirror';
import type { PendingSaleRecord } from '@/features/sync/queue';
import {
  fetchCashBookAction,
  fetchMedicineBatchesAction,
  fetchRecentBillsAction,
  refreshPosCatalogAction,
  type CashBookSummary,
  type RecentBillRow,
} from './actions';
import {
  addDemandBookDbAction,
  deleteDemandBookDbAction,
  fetchDemandBookAction,
} from './demand-actions';
import {
  addDemandEntry,
  addHeldBill,
  calcUnitRatePaisa,
  cycleUnitLevel,
  generateClientTxId,
  isBelowCostOverride,
  loadDemandBook,
  loadHeldBills,
  parseQuickEntry,
  removeDemandEntry,
  removeHeldBill,
  saveDemandBook,
  saveHeldBills,
  splitCartFefoLines,
  type DemandBookEntry,
  type HeldBillRecord,
  type PosCartItemSnapshot,
} from './helpers';
import { ReceiptPrintModal, type ReceiptData } from './ReceiptPrintModal';
import { ExpiryBadge, RxBadge, StockBadge, UnitBadge } from './badges';

type PaymentMode = 'CASH' | 'CARD' | 'UDHAAR';
type BillType = 'SALE' | 'RETURN';

const SHORTCUT_KEYS = [
  { key: 'F1', label: 'Search' },
  { key: 'F3', label: 'Batch' },
  { key: 'F4', label: 'Disc%' },
  { key: 'F6', label: 'Demand' },
  { key: 'F8', label: 'Return' },
  { key: 'F9', label: 'Hold' },
  { key: 'F11', label: 'Held Bills' },
  { key: 'F12', label: 'Save & Print' },
  { key: 'Tab', label: 'Unit' },
  { key: 'Alt+G', label: 'Substitutes' },
  { key: 'Ctrl+S', label: 'Save Only' },
  { key: 'Esc', label: 'Cancel' },
] as const;

export interface PosWorkspaceProps {
  pharmacyId?: string;
  drugLicenseType?: DrugLicenseType;
  pharmacyName: string;
  branchName: string;
  licenseNumber: string | null;
  phone: string | null;
  address: string | null;
  cashierName: string;
  counterCode: string;
  referenceDate: string;
  initialMedicines: MedicineRow[];
  initialCustomers?: CustomerRow[];
  initialTodaySalesPaisa: number;
}

function getUnitLabelForLevel(level: UnitLevel, config: MedicineRow): string {
  if (level === 'box') return config.pack_unit;
  if (level === 'strip') return config.strip_unit;
  return config.base_unit;
}

function getAvailableStockForBatch(
  medicines: MedicineRow[],
  medicineId: string,
  batchId: string,
): number {
  const med = medicines.find((m) => m.id === medicineId);
  const batch = med?.batches.find((b) => b.id === batchId);
  return batch?.qty_base_units ?? 0;
}

export function PosWorkspace({
  pharmacyId = '',
  drugLicenseType = 'PHARMACY',
  pharmacyName,
  branchName,
  licenseNumber,
  phone,
  address,
  cashierName,
  counterCode,
  referenceDate,
  initialMedicines,
  initialCustomers = [],
  initialTodaySalesPaisa,
}: PosWorkspaceProps) {
  const [medicines, setMedicines] = useState<MedicineRow[]>(initialMedicines);
  const [customers, setCustomers] = useState<CustomerRow[]>(initialCustomers);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [todaySalesPaisa, setTodaySalesPaisa] = useState<number>(initialTodaySalesPaisa);
  const [cart, setCart] = useState<PosCartItemSnapshot[]>([]);
  const [selectedRowId, setSelectedRowId] = useState<string>('');
  const [customerName, setCustomerName] = useState('Walk-in Patient');
  const [mobileNumber, setMobileNumber] = useState('');
  const [prescriberName, setPrescriberName] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [billType, setBillType] = useState<BillType>('SALE');
  const [cashReceivedInput, setCashReceivedInput] = useState('');
  const [pendingClientTxId, setPendingClientTxId] = useState<string>(() => generateClientTxId());

  // Search / quick-entry state (purely local in-memory!)
  const [entryInput, setEntryInput] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  // LocalStorage-backed Hold & Demand Book
  const [heldBills, setHeldBills] = useState<HeldBillRecord[]>([]);
  const [demandEntries, setDemandEntries] = useState<DemandBookEntry[]>([]);
  const [newDemandName, setNewDemandName] = useState('');
  const [newDemandNote, setNewDemandNote] = useState('');
  const [newDemandQty, setNewDemandQty] = useState('1');

  // Cash book & Recent bills (fetched only on dialog open)
  const [cashBook, setCashBook] = useState<CashBookSummary | null>(null);
  const [recentBills, setRecentBills] = useState<RecentBillRow[]>([]);

  // Receipt modal & toast
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  // Offline-first Dexie sync state
  const [isOnline, setIsOnline] = useState(true);
  const [pendingQueue, setPendingQueue] = useState<PendingSaleRecord[]>([]);
  const syncDialogRef = useRef<HTMLDialogElement>(null);

  // Refs for focus & native <dialog> modals
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const entryInputRef = useRef<HTMLInputElement>(null);
  const discInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rxDialogRef = useRef<HTMLDialogElement>(null);
  const batchDialogRef = useRef<HTMLDialogElement>(null);
  const subDialogRef = useRef<HTMLDialogElement>(null);
  const heldDialogRef = useRef<HTMLDialogElement>(null);
  const demandDialogRef = useRef<HTMLDialogElement>(null);
  const cashBookDialogRef = useRef<HTMLDialogElement>(null);
  const recentBillsDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setHeldBills(loadHeldBills());
    setDemandEntries(loadDemandBook());
    void fetchDemandBookAction().then((res) => {
      if (res.ok && res.entries) {
        const mapped: DemandBookEntry[] = res.entries.map((d) => ({
          id: d.id,
          medicineName: d.medicine_name,
          note: d.note ?? '',
          requestedQty: d.requested_qty,
          createdAt: d.created_at,
        }));
        setDemandEntries(mapped);
        saveDemandBook(mapped);
      }
    });
    void listPendingSales().then(async (queued) => {
      setPendingQueue(queued);
      const sourceMeds =
        initialMedicines.length > 0 ? initialMedicines : await loadCatalogFromDb(pharmacyId);
      setMedicines(applyPendingSalesToMedicines(sourceMeds, queued));
    });
    void cacheCatalogToIndexedDb(initialMedicines);
    void cacheCustomersToDb(
      initialCustomers.map((c) => ({
        id: c.id,
        pharmacy_id: c.pharmacy_id,
        name: c.name,
        phone: c.phone,
        address: c.address,
        credit_limit: Number(c.credit_limit ?? 0),
        current_balance: Number(c.current_balance ?? 0),
        is_active: c.is_active,
      })),
    );
    if (initialCustomers.length === 0) {
      void loadCustomersFromDb().then((cached) => {
        if (cached.length > 0) {
          setCustomers(
            cached.map((c) => ({
              ...c,
              created_at: new Date().toISOString(),
            })),
          );
        }
      });
    }
    void loadDemandBookFromDb().then((cached) => {
      if (cached.length > 0 && demandEntries.length === 0) {
        setDemandEntries(
          cached.map((d) => ({
            id: d.id,
            medicineName: d.medicine_name,
            note: d.note,
            requestedQty: d.requested_qty,
            createdAt: d.created_at,
          })),
        );
      }
    });
    saveOfflineSessionMeta({
      pharmacyId,
      pharmacyName,
      branchName,
      userName: cashierName,
      counterCode,
      role: 'cashier',
    });
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    const handleOnline = () => {
      setIsOnline(true);
      void replayPendingSales().then(({ synced, failed, records }) => {
        setPendingQueue(records);
        if (synced > 0 || failed > 0) {
          notify(
            failed > 0 ? 'error' : 'success',
            `Auto-sync finished: ${synced} synced, ${failed} failed.`,
          );
        }
      });
      void replayPendingMutations({
        onKhataPayment: async () => ({ ok: true }),
        onDemandAdd: async (payload) => {
          const res = await addDemandBookDbAction({
            medicineName: String(payload.medicineName ?? ''),
            requestedQty: Number(payload.requestedQty ?? 1),
            note: String(payload.note ?? ''),
          });
          return { ok: res.ok, error: res.error };
        },
      }).then(async ({ synced }) => {
        if (synced > 0) {
          const refreshed = await fetchDemandBookAction();
          if (refreshed.ok && refreshed.entries) {
            const mapped = refreshed.entries.map((d) => ({
              id: d.id,
              medicineName: d.medicine_name,
              note: d.note ?? '',
              requestedQty: d.requested_qty,
              createdAt: d.created_at,
            }));
            setDemandEntries(mapped);
            saveDemandBook(mapped);
            void cacheDemandBookToDb(
              refreshed.entries.map((d) => ({
                id: d.id,
                medicine_name: d.medicine_name,
                note: d.note ?? '',
                requested_qty: d.requested_qty,
                created_at: d.created_at,
              })),
            );
          }
        }
      });
    };
    const handleOffline = () => setIsOnline(false);

    const handleOutsideClick = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [initialMedicines]);

  const notify = (type: 'success' | 'error' | 'info', text: string) => {
    setNotice({ type, text });
  };

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Fast in-memory search & 5*panadol parsing (zero DB hits per keystroke!)
  const parsedEntry = useMemo(() => parseQuickEntry(entryInput), [entryInput]);

  const searchResults = useMemo(() => {
    const q = parsedEntry.query.toLowerCase();
    if (!q) return medicines.slice(0, 8);
    return medicines
      .filter((m) => {
        const salt = `${m.generic_salts?.name ?? ''} ${m.generic_salts?.strength ?? ''}`.toLowerCase();
        return (
          m.brand_name.toLowerCase().includes(q) ||
          salt.includes(q) ||
          (m.barcode ?? '').toLowerCase().includes(q) ||
          m.batches.some((b) => b.batch_number.toLowerCase().includes(q))
        );
      })
      .slice(0, 10);
  }, [medicines, parsedEntry.query]);

  // Compute exact integer-paisa line calculations
  const lineResults = useMemo(() => {
    return cart.map((row) => {
      const ratePaisa = calcUnitRatePaisa(row.baseRetailPricePaisa, row.unitLevel, row.unitConfig);
      return {
        rowId: row.rowId,
        ratePaisa,
        calc: calcLineTotal({
          unitPricePaisa: ratePaisa,
          qty: row.qty,
          discountPercent: row.discountPercent,
          taxPercent: row.taxPercent,
        }),
      };
    });
  }, [cart]);

  const totals = useMemo(() => {
    let totalQty = 0;
    let grossPaisa = 0;
    let discountPaisa = 0;
    let taxPaisa = 0;
    let netPaisa = 0;

    cart.forEach((row, idx) => {
      const calc = lineResults[idx]?.calc;
      if (!calc) return;
      totalQty += row.qty;
      grossPaisa += calc.grossPaisa;
      discountPaisa += calc.discountPaisa;
      taxPaisa += calc.taxPaisa;
      netPaisa += calc.netPaisa;
    });

    return { itemsCount: cart.length, totalQty, grossPaisa, discountPaisa, taxPaisa, netPaisa };
  }, [cart, lineResults]);

  const cashReceivedPaisa = useMemo(() => {
    const trimmed = cashReceivedInput.trim();
    if (!trimmed) return 0;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return toPaisa(parsed);
  }, [cashReceivedInput]);

  const changePaisa = useMemo(
    () => calcChange(totals.netPaisa, cashReceivedPaisa),
    [totals.netPaisa, cashReceivedPaisa],
  );

  const selectedRow = useMemo(
    () => cart.find((r) => r.rowId === selectedRowId) ?? cart[0] ?? null,
    [cart, selectedRowId],
  );

  const selectedMedicine = useMemo(
    () => (selectedRow ? medicines.find((m) => m.id === selectedRow.medicineId) ?? null : null),
    [medicines, selectedRow],
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId],
  );

  const udhaarBlockReason = useMemo(() => {
    if (paymentMode !== 'UDHAAR') return null;
    if (!selectedCustomerId || !selectedCustomer) {
      return 'Select a Khata customer before saving an Udhaar bill.';
    }
    if (billType === 'SALE') {
      const limitPaisa = toPaisa(selectedCustomer.credit_limit);
      const balPaisa = toPaisa(selectedCustomer.current_balance);
      if (limitPaisa > 0 && balPaisa + totals.netPaisa > limitPaisa) {
        return `Credit limit exceeded for ${selectedCustomer.name} (Balance ${formatPaisa(balPaisa)} + Bill ${formatPaisa(totals.netPaisa)} > Limit ${formatPaisa(limitPaisa)}).`;
      }
    }
    return null;
  }, [paymentMode, selectedCustomerId, selectedCustomer, billType, totals.netPaisa]);

  // Any cart row whose batch is manually blocked, expired, or <=30d critical expiry
  const blockedCartItems = useMemo(() => {
    if (billType !== 'SALE') return [];
    return cart.filter((row) => {
      const med = medicines.find((m) => m.id === row.medicineId);
      const liveBatch = med?.batches.find((b) => b.id === row.batchId);
      return isBatchBlockedForSale(
        row.expiryDate,
        referenceDate,
        Boolean(liveBatch?.is_blocked),
        30,
      );
    });
  }, [cart, medicines, billType, referenceDate]);

  const substitutes = useMemo(() => {
    if (!selectedMedicine?.salt_id) return [];
    return medicines
      .filter((m) => m.id !== selectedMedicine.id && m.salt_id === selectedMedicine.salt_id)
      .map((m) => {
        const validStock = m.batches
          .filter((b) => !isBatchBlockedForSale(b.expiry_date, referenceDate, b.is_blocked, 30))
          .reduce((sum, b) => sum + b.qty_base_units, 0);
        return { medicine: m, validStock };
      });
  }, [medicines, selectedMedicine, referenceDate]);

  // Add medicine using FEFO allocation (strictly blocking expired, blocked, & Schedule G for MEDICAL_STORE)
  const addMedicineToCart = (med: MedicineRow, requestedQty = 1, preferredBatchNumber?: string) => {
    const licenseCheck = canDispenseForLicense(drugLicenseType, med.schedule_type);
    if (!licenseCheck.allowed) {
      notify('error', licenseCheck.reason ?? 'Blocked by DRAP license rule.');
      return;
    }

    if (med.batches.length === 0) {
      notify('error', `${med.brand_name} has no batches in stock. Receive stock in /inventory.`);
      return;
    }

    if (preferredBatchNumber) {
      const exactBatch = med.batches.find(
        (b) => b.batch_number.toUpperCase() === preferredBatchNumber.toUpperCase(),
      );
      if (exactBatch) {
        if (
          billType === 'SALE' &&
          isBatchBlockedForSale(exactBatch.expiry_date, referenceDate, exactBatch.is_blocked, 30)
        ) {
          notify(
            'error',
            `BLOCKED: Scanned batch ${exactBatch.batch_number} is expired, blocked, or within 30 days of expiry.`,
          );
          return;
        }
        const row: PosCartItemSnapshot = {
          rowId: generateClientTxId(),
          medicineId: med.id,
          batchId: exactBatch.id,
          code: med.barcode || exactBatch.batch_number,
          medicineName: med.brand_name,
          saltId: med.salt_id,
          saltFormula: med.generic_salts
            ? `${med.generic_salts.name}${med.generic_salts.strength ? ` ${med.generic_salts.strength}` : ''}`
            : 'No salt linked',
          company: med.manufacturer,
          rxType: med.rx_type,
          rack: med.rack_location,
          batchNumber: exactBatch.batch_number,
          expiryDate: exactBatch.expiry_date,
          unitLevel: 'base',
          qty: requestedQty,
          discountPercent: 0,
          taxPercent: Number(med.tax_rate) || 0,
          baseRetailPricePaisa: toPaisa(exactBatch.retail_price),
          baseCostPricePaisa: toPaisa(exactBatch.purchase_price),
          unitConfig: {
            packUnit: med.pack_unit,
            stripUnit: med.strip_unit,
            baseUnit: med.base_unit,
            unitsPerStrip: med.units_per_strip,
            stripsPerBox: med.strips_per_box,
          },
        };
        setCart((prev) => [...prev, row]);
        setSelectedRowId(row.rowId);
        setEntryInput('');
        setShowDropdown(false);
        notify('success', `GS1 matched ${med.brand_name} (Batch ${exactBatch.batch_number}).`);
        return;
      }
    }

    if (billType === 'RETURN') {
      const firstBatch = med.batches[0];
      if (!firstBatch) return;
      const newRow: PosCartItemSnapshot = {
        rowId: generateClientTxId(),
        medicineId: med.id,
        batchId: firstBatch.id,
        code: med.barcode || firstBatch.batch_number,
        medicineName: med.brand_name,
        saltId: med.salt_id,
        saltFormula: med.generic_salts
          ? `${med.generic_salts.name}${med.generic_salts.strength ? ` ${med.generic_salts.strength}` : ''}`
          : 'No salt linked',
        company: med.manufacturer,
        rxType: med.rx_type,
        rack: med.rack_location,
        batchNumber: firstBatch.batch_number,
        expiryDate: firstBatch.expiry_date,
        unitLevel: 'base',
        qty: requestedQty,
        discountPercent: 0,
        taxPercent: Number(med.tax_rate) || 0,
        baseRetailPricePaisa: toPaisa(firstBatch.retail_price),
        baseCostPricePaisa: toPaisa(firstBatch.purchase_price),
        unitConfig: {
          packUnit: med.pack_unit,
          stripUnit: med.strip_unit,
          baseUnit: med.base_unit,
          unitsPerStrip: med.units_per_strip,
          stripsPerBox: med.strips_per_box,
        },
      };
      setCart((prev) => [...prev, newRow]);
      setSelectedRowId(newRow.rowId);
      setEntryInput('');
      setShowDropdown(false);
      return;
    }

    const fefo = splitCartFefoLines(med.batches, requestedQty, referenceDate);

    if (fefo.allocations.length === 0) {
      if (fefo.skippedExpiredBatchIds.length > 0) {
        notify(
          'error',
          `BLOCKED: All available batches for ${med.brand_name} are expired or blocked.`,
        );
      } else {
        notify('error', `BLOCKED: ${med.brand_name} has no valid sellable stock left.`);
      }
      return;
    }

    const newRows: PosCartItemSnapshot[] = fefo.allocations.map((alloc) => ({
      rowId: generateClientTxId(),
      medicineId: med.id,
      batchId: alloc.batchId,
      code: med.barcode || alloc.batchNumber,
      medicineName: med.brand_name,
      saltId: med.salt_id,
      saltFormula: med.generic_salts
        ? `${med.generic_salts.name}${med.generic_salts.strength ? ` ${med.generic_salts.strength}` : ''}`
        : 'No salt linked',
      company: med.manufacturer,
      rxType: med.rx_type,
      rack: med.rack_location,
      batchNumber: alloc.batchNumber,
      expiryDate: alloc.expiryDate,
      unitLevel: 'base',
      qty: alloc.allocatedBaseUnits,
      discountPercent: 0,
      taxPercent: Number(med.tax_rate) || 0,
      baseRetailPricePaisa: alloc.unitPricePaisa,
      baseCostPricePaisa: alloc.costPriceSnapshotPaisa,
      unitConfig: {
        packUnit: med.pack_unit,
        stripUnit: med.strip_unit,
        baseUnit: med.base_unit,
        unitsPerStrip: med.units_per_strip,
        stripsPerBox: med.strips_per_box,
      },
    }));

    setCart((prev) => [...prev, ...newRows]);
    setSelectedRowId(newRows[0]?.rowId ?? '');
    setEntryInput('');
    setShowDropdown(false);
    setHighlightedIdx(0);

    if (fefo.shortageBaseUnits > 0) {
      notify(
        'error',
        `Partial stock for ${med.brand_name}: added ${fefo.fulfilledBaseUnits}, short by ${fefo.shortageBaseUnits} base unit(s).`,
      );
    } else if (fefo.allocations.length > 1) {
      notify(
        'info',
        `FEFO split ${med.brand_name} across ${fefo.allocations.length} batches (earliest expiry first).`,
      );
    }
  };

  const resetCart = (keepFocusAway = false) => {
    setCart([]);
    setSelectedRowId('');
    setCustomerName('Walk-in Patient');
    setSelectedCustomerId('');
    setMobileNumber('');
    setPrescriberName('');
    setPaymentMode('CASH');
    setBillType('SALE');
    setCashReceivedInput('');
    setEntryInput('');
    setShowDropdown(false);
    setPendingClientTxId(generateClientTxId());
    if (!keepFocusAway) {
      entryInputRef.current?.focus();
    }
  };

  const handleHoldBill = () => {
    if (cart.length === 0) {
      notify('info', 'Cart is empty — nothing to hold.');
      return;
    }
    const bill: HeldBillRecord = {
      id: generateClientTxId(),
      heldAt: new Date().toISOString(),
      customerName,
      mobileNumber,
      prescriberName,
      paymentMode,
      billType,
      items: cart,
      netPayablePaisa: totals.netPaisa,
    };
    const next = addHeldBill(heldBills, bill);
    setHeldBills(next);
    saveHeldBills(next);
    resetCart();
    notify('success', `Bill parked to Held Bills (F11 to recall).`);
  };

  const handleRecallBill = (bill: HeldBillRecord) => {
    setCart(bill.items);
    setSelectedRowId(bill.items[0]?.rowId ?? '');
    setCustomerName(bill.customerName);
    setMobileNumber(bill.mobileNumber);
    setPrescriberName(bill.prescriberName);
    setPaymentMode(bill.paymentMode);
    setBillType(bill.billType);
    const next = removeHeldBill(heldBills, bill.id);
    setHeldBills(next);
    saveHeldBills(next);
    heldDialogRef.current?.close();
    notify('info', `Recalled held bill for ${bill.customerName}.`);
  };

  const handleDeleteHeldBill = (id: string) => {
    const next = removeHeldBill(heldBills, id);
    setHeldBills(next);
    saveHeldBills(next);
  };

  const handleAddDemand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDemandName.trim()) return;
    const medName = newDemandName.trim();
    const noteText = newDemandNote.trim();
    const reqQty = Math.max(1, Number(newDemandQty) || 1);
    setNewDemandName('');
    setNewDemandNote('');
    setNewDemandQty('1');

    const localId = generateClientTxId();
    const fallback: DemandBookEntry = {
      id: localId,
      medicineName: medName,
      note: noteText,
      requestedQty: reqQty,
      createdAt: new Date().toISOString(),
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const next = addDemandEntry(demandEntries, fallback);
      setDemandEntries(next);
      saveDemandBook(next);
      void queuePendingMutation({
        clientMutationId: localId,
        kind: 'DEMAND_ADD',
        pharmacyId,
        label: `Demand: ${medName} (x${reqQty})`,
        payload: { medicineName: medName, requestedQty: reqQty, note: noteText },
      });
      void cacheDemandBookToDb(
        next.map((d) => ({
          id: d.id,
          medicine_name: d.medicineName,
          note: d.note,
          requested_qty: d.requestedQty,
          created_at: d.createdAt,
        })),
      );
      notify('info', `Offline: "${medName}" queued in Demand Book — will auto-sync on reconnect.`);
      return;
    }

    startTransition(async () => {
      const res = await addDemandBookDbAction({
        medicineName: medName,
        requestedQty: reqQty,
        note: noteText,
      });
      if (res.ok && res.entry) {
        const entry: DemandBookEntry = {
          id: res.entry.id,
          medicineName: res.entry.medicine_name,
          note: res.entry.note ?? '',
          requestedQty: res.entry.requested_qty,
          createdAt: res.entry.created_at,
        };
        const next = addDemandEntry(demandEntries, entry);
        setDemandEntries(next);
        saveDemandBook(next);
        void cacheDemandBookToDb(
          next.map((d) => ({
            id: d.id,
            medicine_name: d.medicineName,
            note: d.note,
            requested_qty: d.requestedQty,
            created_at: d.createdAt,
          })),
        );
        notify('success', `Logged "${medName}" in Demand Book.`);
      } else {
        const next = addDemandEntry(demandEntries, fallback);
        setDemandEntries(next);
        saveDemandBook(next);
        void queuePendingMutation({
          clientMutationId: localId,
          kind: 'DEMAND_ADD',
          pharmacyId,
          label: `Demand: ${medName} (x${reqQty})`,
          payload: { medicineName: medName, requestedQty: reqQty, note: noteText },
        });
        notify('info', `Saved "${medName}" locally — queued for sync.`);
      }
    });
  };

  const handleManualSync = () => {
    startTransition(async () => {
      const replay = await replayPendingSales();
      setPendingQueue(replay.records);
      const res = await refreshPosCatalogAction();
      if (!res.ok || !res.medicines) {
        notify('error', res.error ?? 'Sync failed (offline).');
        return;
      }
      setMedicines(res.medicines);
      void cacheCatalogToIndexedDb(res.medicines);
      if (typeof res.todaySalesPaisa === 'number') {
        setTodaySalesPaisa(res.todaySalesPaisa);
      }
      notify(
        replay.failed > 0 ? 'error' : 'success',
        `Synced ${res.medicines.length} medicines · Queue: ${replay.synced} sent, ${replay.failed} failed.`,
      );
    });
  };

  const handleOpenCashBook = () => {
    cashBookDialogRef.current?.showModal();
    startTransition(async () => {
      const res = await fetchCashBookAction();
      if (res.ok && res.summary) {
        setCashBook(res.summary);
      } else {
        notify('error', res.error ?? 'Failed to load Cash Book.');
      }
    });
  };

  const handleOpenRecentBills = () => {
    recentBillsDialogRef.current?.showModal();
    startTransition(async () => {
      const res = await fetchRecentBillsAction();
      if (res.ok && res.bills) {
        setRecentBills(res.bills);
        void cacheRecentBillsToDb(
          res.bills.map((b) => ({
            id: b.id,
            invoice_number: b.invoiceNumber,
            bill_type: b.billType,
            payment_mode: b.paymentMode,
            customer_name: b.customerName,
            net_payable: b.netPayablePaisa / 100,
            created_at: b.createdAt,
          })),
        );
      } else {
        notify('error', res.error ?? 'Failed to load recent bills.');
      }
    });
  };

  const handleSaveSale = (openPrint: boolean) => {
    if (cart.length === 0) {
      notify('error', 'Add at least one medicine before saving.');
      return;
    }

    if (udhaarBlockReason) {
      notify('error', udhaarBlockReason);
      return;
    }

    // Close search dropdown immediately on save attempt
    setShowDropdown(false);
    setEntryInput('');

    // Synchronous local safety checks (<5ms, zero network round-trip)
    for (const row of cart) {
      const baseQty = toBaseUnits(row.qty, row.unitLevel, row.unitConfig);
      if (baseQty <= 0) {
        notify('error', `Quantity for ${row.medicineName} must be greater than 0.`);
        return;
      }
      if (billType === 'SALE') {
        const med = medicines.find((m) => m.id === row.medicineId);
        if (med) {
          const licenseCheck = canDispenseForLicense(drugLicenseType, med.schedule_type);
          if (!licenseCheck.allowed) {
            notify('error', licenseCheck.reason ?? `${row.medicineName} is restricted under your license.`);
            return;
          }
        }
        const liveBatch = med?.batches.find((b) => b.id === row.batchId);
        if (
          isBatchBlockedForSale(
            row.expiryDate,
            referenceDate,
            Boolean(liveBatch?.is_blocked),
            30,
          )
        ) {
          notify(
            'error',
            `BLOCKED: ${row.medicineName} (Batch ${row.batchNumber}) cannot be sold. Switch to a valid batch with F3 or remove it.`,
          );
          return;
        }
        const avail = getAvailableStockForBatch(medicines, row.medicineId, row.batchId);
        if (baseQty > avail) {
          notify(
            'error',
            `Insufficient stock for ${row.medicineName} (${row.batchNumber}): need ${baseQty}, have ${avail}.`,
          );
          return;
        }
      }
    }

    const effectiveCashPaisa =
      paymentMode === 'CASH' && cashReceivedInput.trim() === ''
        ? totals.netPaisa
        : cashReceivedPaisa;

    const saleNetPaisa = totals.netPaisa;
    const saleGrossPaisa = totals.grossPaisa;
    const saleDiscountPaisa = totals.discountPaisa;
    const saleTaxPaisa = totals.taxPaisa;
    const saleBillType = billType;
    const salePaymentMode = paymentMode;
    const saleCustomerId = paymentMode === 'UDHAAR' ? selectedCustomerId : '';
    const saleCustomerName =
      paymentMode === 'UDHAAR' && selectedCustomer
        ? selectedCustomer.name
        : customerName.trim() || 'Walk-in Patient';
    const saleCustomerPhone =
      paymentMode === 'UDHAAR' && selectedCustomer?.phone
        ? selectedCustomer.phone
        : mobileNumber.trim() || undefined;
    const salePrescriberName = prescriberName.trim() || undefined;
    const saleCreatedAt = new Date().toISOString();

    const receiptItemsSnapshot = cart.map((row, idx) => {
      const line = lineResults[idx];
      const med = medicines.find((m) => m.id === row.medicineId);
      const unitLabel = med ? getUnitLabelForLevel(row.unitLevel, med) : row.unitLevel;
      return {
        medicineName: row.medicineName,
        batchNumber: row.batchNumber,
        expiryDate: row.expiryDate,
        unitLabel,
        qty: row.qty,
        ratePaisa: line?.ratePaisa ?? row.baseRetailPricePaisa,
        discountPercent: row.discountPercent,
        lineTotalPaisa: line?.calc.netPaisa ?? 0,
      };
    });

    const salePayload = {
      clientTxId: pendingClientTxId,
      counterCode,
      billType: saleBillType,
      paymentMode: salePaymentMode,
      customerId: saleCustomerId || undefined,
      customerName: saleCustomerName,
      customerPhone: saleCustomerPhone,
      prescriberName: salePrescriberName,
      cashReceived: fromPaisa(effectiveCashPaisa),
      items: cart.map((row) => {
        const med = medicines.find((m) => m.id === row.medicineId);
        return {
          medicineId: row.medicineId,
          batchId: row.batchId,
          qtyBaseUnits: toBaseUnits(row.qty, row.unitLevel, row.unitConfig),
          unitLabel: med ? getUnitLabelForLevel(row.unitLevel, med) : row.unitLevel,
          unitPrice: fromPaisa(row.baseRetailPricePaisa),
          discountPercent: row.discountPercent,
          taxPercent: row.taxPercent,
        };
      }),
    };

    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const invoicePreview = `${browserOnline ? 'LOC' : 'OFF'}-${counterCode}-${salePayload.clientTxId.slice(0, 4).toUpperCase()}`;

    const optimisticRecord: PendingSaleRecord = {
      clientTxId: salePayload.clientTxId,
      pharmacyId,
      invoicePreview,
      netPayablePaisa: saleNetPaisa,
      payload: salePayload,
      status: 'PENDING',
      attempts: 0,
      lastError: null,
      syncedInvoiceNumber: null,
      createdAt: saleCreatedAt,
    };

    // 1. Optimistic in-memory updates (0ms — zero await!)
    setMedicines((prev) =>
      prev.map((m) => ({
        ...m,
        batches: m.batches.map((b) => {
          const match = salePayload.items.find((it) => it.batchId === b.id);
          if (!match) return b;
          const delta = saleBillType === 'RETURN' ? match.qtyBaseUnits : -match.qtyBaseUnits;
          return { ...b, qty_base_units: Math.max(0, b.qty_base_units + delta) };
        }),
      })),
    );
    setTodaySalesPaisa((prev) =>
      saleBillType === 'RETURN' ? prev - saleNetPaisa : prev + saleNetPaisa,
    );
    if (salePaymentMode === 'UDHAAR' && saleCustomerId) {
      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id !== saleCustomerId) return c;
          const current = toPaisa(c.current_balance);
          const next =
            saleBillType === 'RETURN'
              ? Math.max(0, current - saleNetPaisa)
              : current + saleNetPaisa;
          return { ...c, current_balance: fromPaisa(next) };
        }),
      );
    }
    setPendingQueue((prev) => [optimisticRecord, ...prev]);

    // 2. Open receipt immediately on F12
    if (openPrint) {
      setReceipt({
        pharmacyName,
        branchName,
        licenseNumber,
        phone,
        address,
        invoiceNumber: browserOnline ? invoicePreview : `${invoicePreview} (OFFLINE)`,
        billType: saleBillType,
        paymentMode: salePaymentMode,
        cashierName,
        customerName: saleCustomerName,
        prescriberName: salePrescriberName ?? null,
        createdAt: saleCreatedAt,
        grossPaisa: saleGrossPaisa,
        discountPaisa: saleDiscountPaisa,
        taxPaisa: saleTaxPaisa,
        netPayablePaisa: saleNetPaisa,
        cashReceivedPaisa: effectiveCashPaisa,
        changeAmountPaisa: calcChange(saleNetPaisa, effectiveCashPaisa),
        items: receiptItemsSnapshot,
      });
    }

    // 3. Reset cart & return keyboard focus to F1 search bar immediately
    resetCart(openPrint);
    notify(
      browserOnline ? 'success' : 'info',
      browserOnline
        ? `Saved ${invoicePreview} (${formatPaisa(saleNetPaisa)}) — syncing in background.`
        : `Offline: ${invoicePreview} queued in IndexedDB — will auto-sync when online.`,
    );

    // 4. Persist to Dexie IndexedDB & trigger silent background Supabase sync
    void (async () => {
      try {
        await queueOfflineSale({
          pharmacyId,
          netPayablePaisa: saleNetPaisa,
          payload: salePayload,
          invoicePreview,
        });
        setPendingQueue(await listPendingSales());

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return;
        }

        const { records } = await replayPendingSales();
        setPendingQueue(records);

        const settled = records.find((r) => r.clientTxId === salePayload.clientTxId);
        if (settled?.status === 'FAILED') {
          notify(
            'error',
            `Sync issue for ${settled.invoicePreview}: ${settled.lastError ?? 'Queued for retry.'}`,
          );
          const affectedMedId = salePayload.items[0]?.medicineId;
          if (affectedMedId && /stock|blocked|expired/i.test(settled.lastError ?? '')) {
            const fresh = await fetchMedicineBatchesAction(affectedMedId);
            if (fresh.ok && fresh.batches) {
              setMedicines((prev) =>
                prev.map((m) =>
                  m.id === affectedMedId ? { ...m, batches: fresh.batches! } : m,
                ),
              );
            }
          }
        }
      } catch (err) {
        notify(
          'error',
          `Local queue warning: ${err instanceof Error ? err.message : 'Could not persist sale.'}`,
        );
      }
    })();
  };

  const updateRow = (
    rowId: string,
    updater: (row: PosCartItemSnapshot) => PosCartItemSnapshot,
  ) => {
    setCart((prev) => prev.map((r) => (r.rowId === rowId ? updater(r) : r)));
  };

  const switchUnitLevel = (row: PosCartItemSnapshot) => {
    const nextLevel = cycleUnitLevel(row.unitLevel);
    const neededBase = toBaseUnits(row.qty, nextLevel, row.unitConfig);
    const avail = getAvailableStockForBatch(medicines, row.medicineId, row.batchId);
    if (billType === 'SALE' && neededBase > avail) {
      notify(
        'error',
        `Cannot switch to ${nextLevel}: need ${neededBase} base unit(s), batch has ${avail}.`,
      );
      return;
    }
    updateRow(row.rowId, (r) => ({ ...r, unitLevel: nextLevel }));
  };

  const selectBatchForActiveRow = (batch: BatchRow) => {
    if (!selectedRow) return;
    if (
      billType === 'SALE' &&
      isBatchBlockedForSale(batch.expiry_date, referenceDate, batch.is_blocked, 30)
    ) {
      notify(
        'error',
        `Batch ${batch.batch_number} is expired, blocked, or within 30 days of expiry and cannot be selected.`,
      );
      return;
    }
    updateRow(selectedRow.rowId, (r) => ({
      ...r,
      batchId: batch.id,
      batchNumber: batch.batch_number,
      expiryDate: batch.expiry_date,
      baseRetailPricePaisa: toPaisa(batch.retail_price),
      baseCostPricePaisa: toPaisa(batch.purchase_price),
    }));
    batchDialogRef.current?.close();
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F1') {
        event.preventDefault();
        entryInputRef.current?.focus();
        setShowDropdown(true);
      } else if (event.key === 'F3') {
        event.preventDefault();
        if (selectedRow) batchDialogRef.current?.showModal();
      } else if (event.key === 'F4') {
        event.preventDefault();
        if (selectedRow) discInputRefs.current[selectedRow.rowId]?.focus();
      } else if (event.key === 'F6') {
        event.preventDefault();
        demandDialogRef.current?.showModal();
      } else if (event.key === 'F8') {
        event.preventDefault();
        setBillType((prev) => (prev === 'SALE' ? 'RETURN' : 'SALE'));
      } else if (event.key === 'F9') {
        event.preventDefault();
        handleHoldBill();
      } else if (event.key === 'F11') {
        event.preventDefault();
        heldDialogRef.current?.showModal();
      } else if (event.key === 'F12') {
        event.preventDefault();
        handleSaveSale(true);
      } else if (event.altKey && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        if (selectedRow) subDialogRef.current?.showModal();
      } else if (event.ctrlKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        handleSaveSale(false);
      } else if (event.key === 'Escape') {
        setShowDropdown(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleEntryKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setShowDropdown(true);
      setHighlightedIdx((prev) => Math.min(prev + 1, Math.max(0, searchResults.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIdx((prev) => Math.max(prev - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const gs1 = parseGs1Barcode(entryInput);
      if (gs1.isGs1 && gs1.gtin) {
        const matched = medicines.find((m) => doesBarcodeMatchGtin(m.barcode, gs1.gtin!));
        if (matched) {
          addMedicineToCart(matched, 1, gs1.batchNumber);
          return;
        }
        notify('error', `GS1 GTIN ${gs1.gtin} not found in catalog.`);
        return;
      }
      const target = searchResults[highlightedIdx] ?? searchResults[0];
      if (target) {
        addMedicineToCart(target, parsedEntry.qty);
      } else if (parsedEntry.query) {
        notify('error', `No medicine found for "${parsedEntry.query}". Press F6 to log in Demand Book.`);
      }
    }
  };

  const openReceiptFromRecent = (bill: RecentBillRow) => {
    recentBillsDialogRef.current?.close();
    setReceipt({
      pharmacyName,
      branchName,
      licenseNumber,
      phone,
      address,
      invoiceNumber: bill.invoiceNumber,
      billType: bill.billType,
      paymentMode: bill.paymentMode,
      cashierName,
      customerName: bill.customerName,
      prescriberName: bill.prescriberName,
      createdAt: bill.createdAt,
      grossPaisa: bill.grossPaisa,
      discountPaisa: bill.discountPaisa,
      taxPaisa: bill.taxPaisa,
      netPayablePaisa: bill.netPayablePaisa,
      cashReceivedPaisa: bill.cashReceivedPaisa,
      changeAmountPaisa: bill.changeAmountPaisa,
      items: bill.items.map((it) => ({
        medicineName: it.medicineName,
        batchNumber: it.batchNumber,
        expiryDate: it.expiryDate,
        unitLabel: it.unitLabel,
        qty: it.qtyBaseUnits,
        ratePaisa: it.unitPricePaisa,
        discountPercent: it.discountPercent,
        lineTotalPaisa: it.lineTotalPaisa,
      })),
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A] text-sm">
      <AppHeader
        pharmacyName={pharmacyName}
        branchName={branchName}
        userName={cashierName}
        counterCode={counterCode}
        isOnline={isOnline}
        pendingSyncCount={pendingQueue.filter((p) => p.status !== 'SYNCED').length}
        onSyncStatusClick={() => syncDialogRef.current?.showModal()}
      />

      {/* MAIN CONTENT */}
      <main className="no-print mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        <OfflineBanner />
        {/* POS Page Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2 shadow-[0_1px_2px_rgba(15,43,51,0.03)]">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#E2F4F6] px-2.5 text-xs font-semibold tabular-nums text-[#095A66]"
              title="Today's net sales total (Cash + Card + Udhaar minus Returns). Click Cash for cash-in-drawer."
            >
              <span className="font-normal text-[#527079]">Today&apos;s Sales:</span>
              {formatPaisa(todaySalesPaisa)}
            </span>
            <span className="inline-flex h-8 items-center gap-1 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs font-medium text-[#14313A]">
              <Clock className="h-3.5 w-3.5 text-[#0E7C86]" aria-hidden="true" />
              Shift A
            </span>
            <button
              type="button"
              onClick={() => syncDialogRef.current?.showModal()}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold tabular-nums transition ${
                pendingQueue.some((p) => p.status === 'FAILED')
                  ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                  : pendingQueue.some((p) => p.status === 'PENDING' || p.status === 'SYNCING')
                    ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              }`}
              title="Open background sync queue"
            >
              {pendingQueue.some((p) => p.status === 'FAILED') ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  Failed: {pendingQueue.filter((p) => p.status === 'FAILED').length}
                </>
              ) : pendingQueue.some((p) => p.status === 'PENDING' || p.status === 'SYNCING') ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Pending: {pendingQueue.filter((p) => p.status === 'PENDING' || p.status === 'SYNCING').length}
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Synced: {pendingQueue.filter((p) => p.status === 'SYNCED').length}
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenCashBook}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs font-semibold text-[#14313A] transition hover:border-[#0E7C86] hover:bg-[#E2F4F6]"
              title="Today's Cash Book"
            >
              <Wallet className="h-3.5 w-3.5 text-[#0E7C86]" aria-hidden="true" />
              Cash Book
            </button>
            <button
              type="button"
              onClick={handleOpenRecentBills}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs font-semibold text-[#14313A] transition hover:border-[#0E7C86] hover:bg-[#E2F4F6]"
              title="Recent Bills"
            >
              <FileText className="h-3.5 w-3.5 text-[#0E7C86]" aria-hidden="true" />
              Recent Bills
            </button>
            <button
              type="button"
              onClick={() => demandDialogRef.current?.showModal()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs font-semibold text-[#14313A] transition hover:border-[#0E7C86] hover:bg-[#E2F4F6]"
              title="Demand Book (F6)"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#0E7C86]" aria-hidden="true" />
              Demand ({demandEntries.length})
            </button>
          </div>
        </div>

        {notice && (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between rounded-md border px-3 py-1.5 text-xs font-medium ${
              notice.type === 'error'
                ? 'border-red-300 bg-red-50 text-red-700'
                : notice.type === 'success'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-[#0E7C86]/30 bg-[#E2F4F6] text-[#095A66]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {notice.type === 'error' && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
              {notice.text}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded p-0.5 hover:bg-black/5"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {medicines.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <span>
              <strong>No medicines in your catalog yet.</strong> Receive stock from Purchases (GRN)
              using the DRAP catalog, or add medicines from Inventory before billing.
            </span>
            <div className="flex items-center gap-2">
              <Link
                href="/purchases"
                className="rounded-md bg-[#0E7C86] px-3 py-1 text-xs font-semibold text-white hover:bg-[#095A66]"
              >
                Go to Purchases
              </Link>
              <Link
                href="/inventory"
                className="rounded-md border border-[#0E7C86] bg-white px-3 py-1 text-xs font-semibold text-[#095A66] hover:bg-[#E2F4F6]"
              >
                Go to Inventory
              </Link>
            </div>
          </div>
        )}

        {/* INVOICE STRIP + 2x2 ACTION CLUSTER */}
        <section className="rounded-lg border border-[#D5E2E6] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(15,43,51,0.04)]">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  {paymentMode === 'UDHAAR' ? 'Khata Customer *' : 'Customer / Patient'}
                </span>
                {paymentMode === 'UDHAAR' ? (
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setSelectedCustomerId(cid);
                      const found = customers.find((c) => c.id === cid);
                      if (found) {
                        setCustomerName(found.name);
                        setMobileNumber(found.phone ?? '');
                      }
                    }}
                    className={`h-8 rounded border px-2 text-xs font-medium text-[#14313A] outline-none ${
                      !selectedCustomerId
                        ? 'border-amber-400 bg-amber-50'
                        : 'border-[#0E7C86] bg-[#E2F4F6]/50'
                    }`}
                  >
                    <option value="">Select Khata customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `· ${c.phone}` : ''} (Due: {formatPaisa(toPaisa(c.current_balance), false)} / Lim: {formatPaisa(toPaisa(c.credit_limit), false)})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="h-8 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs font-medium text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                  />
                )}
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
                  className="h-8 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs font-medium tabular-nums outline-none focus:border-[#0E7C86] focus:bg-white"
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
                  className="h-8 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs font-medium outline-none focus:border-[#0E7C86] focus:bg-white"
                />
              </label>

              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Payment Mode
                </span>
                <div className="grid h-8 grid-cols-3 overflow-hidden rounded border border-[#CBD9DE] bg-[#F8FBFC] text-[11px] font-semibold">
                  {(['CASH', 'CARD', 'UDHAAR'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMode(mode)}
                      className={
                        paymentMode === mode
                          ? 'bg-[#0E7C86] text-white'
                          : 'text-[#14313A] hover:bg-[#E2F4F6]'
                      }
                    >
                      {mode === 'CASH' ? 'Cash' : mode === 'CARD' ? 'Card' : 'Udhaar'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Bill Type (F8)
                </span>
                <div className="grid h-8 grid-cols-2 overflow-hidden rounded border border-[#CBD9DE] bg-[#F8FBFC] text-[11px] font-semibold">
                  {(['SALE', 'RETURN'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setBillType(type)}
                      className={
                        billType === type
                          ? type === 'RETURN'
                            ? 'bg-amber-600 text-white'
                            : 'bg-[#095A66] text-white'
                          : 'text-[#14313A] hover:bg-[#E2F4F6]'
                      }
                    >
                      {type === 'SALE' ? 'Sale' : 'Return'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-1.5 border-t border-[#E6EEF1] pt-2 lg:w-[238px] lg:border-l lg:border-t-0 lg:pl-2.5 lg:pt-0">
              <button
                type="button"
                onClick={() => rxDialogRef.current?.showModal()}
                className="inline-flex h-8 items-center justify-center gap-1 rounded bg-[#0E7C86] px-2 text-[11px] font-semibold text-white hover:bg-[#095A66]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                AI Scan Rx
              </button>
              <button
                type="button"
                onClick={handleHoldBill}
                className="inline-flex h-8 items-center justify-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] hover:bg-[#EEF4F6]"
              >
                <PauseCircle className="h-3.5 w-3.5 text-[#0E7C86]" aria-hidden="true" />
                Hold (F9)
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleManualSync}
                className="inline-flex h-8 items-center justify-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] hover:bg-[#EEF4F6] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-emerald-600 ${isPending ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Sync
              </button>
              <button
                type="button"
                onClick={() => resetCart()}
                className="inline-flex h-8 items-center justify-center gap-1 rounded border border-red-300 bg-white px-2 text-[11px] font-semibold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear All
              </button>
            </div>
          </div>
        </section>

        {/* PINNED SEARCH BAR ABOVE CART TABLE (never shifts downward) */}
        <section
          aria-label="Medicine barcode and name search"
          className="relative z-20 rounded-lg border border-[#0E7C86]/35 bg-white px-3 py-2 shadow-[0_1px_2px_rgba(15,43,51,0.04)]"
        >
          <div
            ref={searchContainerRef}
            className="relative"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setShowDropdown(false);
              }
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[260px] flex-1 items-center gap-2">
                <Search className="h-4 w-4 shrink-0 text-[#0E7C86]" aria-hidden="true" />
                <input
                  ref={entryInputRef}
                  type="text"
                  value={entryInput}
                  onFocus={() => setShowDropdown(true)}
                  onChange={(e) => {
                    setEntryInput(e.target.value);
                    setShowDropdown(true);
                    setHighlightedIdx(0);
                  }}
                  onKeyDown={handleEntryKeyDown}
                  placeholder="F1 Search brand / salt / barcode (supports 5*panadol & DRAP GS1 2D scan)..."
                  className="h-9 w-full rounded-md border border-[#0E7C86]/45 bg-[#FAFDFE] px-3 text-xs font-medium outline-none placeholder:text-[#78929A] focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
                />
                {showDropdown && (
                  <button
                    type="button"
                    onClick={() => setShowDropdown(false)}
                    aria-label="Close search list"
                    className="rounded border border-[#CBD9DE] bg-white p-1.5 text-[#527079] hover:bg-[#EEF4F6]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <span className="hidden whitespace-nowrap text-[11px] font-medium text-[#527079] lg:inline">
                Enter adds earliest valid FEFO batch ·{' '}
                {parsedEntry.qty > 1 ? (
                  <strong className="text-[#095A66]">Quick Qty: {parsedEntry.qty}×</strong>
                ) : (
                  'Tip: type 5*panadol'
                )}
              </span>
            </div>

            {showDropdown && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-64 overflow-auto rounded-lg border border-[#CBD9DE] bg-white shadow-2xl">
                {searchResults.map((med, idx) => {
                  const validStock = med.batches
                    .filter((b) => !isBatchBlockedForSale(b.expiry_date, referenceDate, b.is_blocked, 30))
                    .reduce((s, b) => s + b.qty_base_units, 0);
                  return (
                    <div
                      key={med.id}
                      className={`flex w-full items-center justify-between gap-2 border-b border-[#EEF4F6] px-3 py-2 text-left text-xs ${
                        idx === highlightedIdx ? 'bg-[#E2F4F6]' : 'hover:bg-[#F6FAFB]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => addMedicineToCart(med, parsedEntry.qty)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-[#14313A]">
                          <span className="truncate">{med.brand_name}</span>
                          <RxBadge type={med.rx_type} />
                        </div>
                        <div className="truncate text-[11px] text-[#527079]">
                          {med.generic_salts?.name ?? '—'} · Rack {med.rack_location}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-2 text-right text-[11px]">
                        {validStock > 0 ? (
                          <button
                            type="button"
                            onClick={() => addMedicineToCart(med, parsedEntry.qty)}
                            className="text-right"
                          >
                            <div className="font-bold text-emerald-700">
                              {validStock} {med.base_unit} valid
                            </div>
                            <div className="text-[#527079]">+ Add {parsedEntry.qty}</div>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-red-600">0 valid stock</span>
                            <Link
                              href="/inventory"
                              className="rounded border border-[#0E7C86]/40 bg-[#E2F4F6] px-2 py-0.5 text-[10px] font-bold text-[#095A66] hover:bg-[#0E7C86] hover:text-white"
                            >
                              + Add Stock
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* UDHAAR CUSTOMER / CREDIT LIMIT WARNING */}
        {udhaarBlockReason && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              {udhaarBlockReason}
            </span>
            <Link href="/khata" className="underline hover:text-[#095A66]">
              Open /khata
            </Link>
          </div>
        )}

        {/* BLOCKED BATCH ALERT STRIP */}
        {blockedCartItems.length > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              Checkout Blocked: {blockedCartItems.map((i) => `${i.medicineName} (${i.batchNumber})`).join(', ')}{' '}
              is expired, blocked, or within 30 days of expiry. Press F3 to switch to a valid batch or remove the row.
            </span>
          </div>
        )}

        {/* HIGH-DENSITY DATA GRID */}
        <section className="flex flex-1 flex-col overflow-hidden rounded-lg border border-[#D5E2E6] bg-white shadow-[0_1px_2px_rgba(15,43,51,0.04)]">
          <div tabIndex={0} role="region" aria-label="Active pharmacy bill items" className="max-h-[420px] flex-1 overflow-auto">
            <table className="w-full min-w-[1140px] border-separate border-spacing-0 text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#F3F8F9] text-[10px] font-bold uppercase tracking-wider text-[#3F5D66]">
                <tr>
                  <th className="w-9 border-b border-[#D5E2E6] px-2 py-2 text-center">#</th>
                  <th className="w-28 border-b border-[#D5E2E6] px-2 py-2">Code/Scan</th>
                  <th className="border-b border-[#D5E2E6] px-2 py-2">Medicine Name</th>
                  <th className="w-16 border-b border-[#D5E2E6] px-2 py-2">Rack</th>
                  <th className="w-24 border-b border-[#D5E2E6] px-2 py-2">Batch #</th>
                  <th className="w-40 border-b border-[#D5E2E6] px-2 py-2 whitespace-nowrap">Expiry</th>
                  <th className="w-36 border-b border-[#D5E2E6] px-2 py-2 whitespace-nowrap">Stock</th>
                  <th className="w-16 border-b border-[#D5E2E6] px-2 py-2 text-center">Unit</th>
                  <th className="w-20 border-b border-[#D5E2E6] px-2 py-2 text-right">Qty</th>
                  <th className="w-24 border-b border-[#D5E2E6] px-2 py-2 text-right">MRP/Rate</th>
                  <th className="w-20 border-b border-[#D5E2E6] px-2 py-2 text-right">Disc%</th>
                  <th className="w-16 border-b border-[#D5E2E6] px-2 py-2 text-right">Tax%</th>
                  <th className="w-28 border-b border-[#D5E2E6] px-2 py-2 text-right">Net Amt</th>
                  <th className="w-9 border-b border-[#D5E2E6] px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {cart.length === 0 && (
                  <tr>
                    <td colSpan={14} className="px-4 py-10 text-center text-xs text-[#527079]">
                      Cart is empty. Use the pinned search bar above (or press <kbd className="rounded border bg-[#F3F8F9] px-1.5 py-0.5 font-mono text-[10px]">F1</kbd>) to scan or search medicines.
                    </td>
                  </tr>
                )}
                {cart.map((row, idx) => {
                  const isActive = row.rowId === selectedRow?.rowId;
                  const line = lineResults[idx];
                  const med = medicines.find((m) => m.id === row.medicineId);
                  const batchAvail = getAvailableStockForBatch(medicines, row.medicineId, row.batchId);
                  const unitLabel = med ? getUnitLabelForLevel(row.unitLevel, med) : row.unitLevel;
                  const belowCost = isBelowCostOverride(
                    row.baseRetailPricePaisa,
                    row.baseCostPricePaisa,
                  );

                  const bd = breakdownBaseUnits(batchAvail, row.unitConfig);
                  const packSummary =
                    bd.boxes > 0 ? `${bd.boxes} ${row.unitConfig.packUnit}` : undefined;
                  const liveBatch = med?.batches.find((b) => b.id === row.batchId);
                  const rowBlocked =
                    billType === 'SALE' &&
                    isBatchBlockedForSale(
                      row.expiryDate,
                      referenceDate,
                      Boolean(liveBatch?.is_blocked),
                      30,
                    );

                  return (
                    <tr
                      key={row.rowId}
                      onClick={() => setSelectedRowId(row.rowId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab' && isActive) {
                          e.preventDefault();
                          switchUnitLevel(row);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        rowBlocked
                          ? 'bg-red-50/70 hover:bg-red-50'
                          : isActive
                            ? 'bg-[#D8EFF2]'
                            : 'hover:bg-[#F3F9FA]'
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
                          {belowCost && (
                            <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                              &lt;Cost
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 font-mono text-[11px] text-[#3F5D66]">
                        {row.rack}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 font-mono text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRowId(row.rowId);
                            batchDialogRef.current?.showModal();
                          }}
                          className="underline decoration-[#0E7C86]/40 underline-offset-2 hover:text-[#095A66]"
                        >
                          {row.batchNumber}
                        </button>
                      </td>
                      <td className="whitespace-nowrap border-b border-[#E6EEF1] px-2 py-1.5">
                        <ExpiryBadge
                          expiryDate={row.expiryDate}
                          referenceDate={referenceDate}
                          isBlocked={Boolean(liveBatch?.is_blocked)}
                        />
                      </td>
                      <td className="whitespace-nowrap border-b border-[#E6EEF1] px-2 py-1.5">
                        <StockBadge
                          stockBaseUnits={batchAvail}
                          reorderLevel={med?.reorder_level ?? 20}
                          unitLabel={row.unitConfig.baseUnit}
                          packSummary={packSummary}
                        />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            switchUnitLevel(row);
                          }}
                          title="Click or press Tab to switch Box / Strip / Base Unit"
                        >
                          <UnitBadge unit={unitLabel} />
                        </button>
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1 text-right">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={row.qty}
                          onChange={(e) => {
                            const nextQty = Math.max(1, Math.floor(Number(e.target.value) || 1));
                            updateRow(row.rowId, (r) => ({ ...r, qty: nextQty }));
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="h-7 w-16 rounded border border-[#CBD9DE] bg-white px-1.5 text-right text-xs font-semibold tabular-nums outline-none focus:border-[#0E7C86]"
                        />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-right font-medium tabular-nums">
                        {line ? formatPaisa(line.ratePaisa, false) : '0.00'}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1 text-right">
                        <input
                          ref={(el) => {
                            discInputRefs.current[row.rowId] = el;
                          }}
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={row.discountPercent}
                          onChange={(e) => {
                            const nextDisc = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                            updateRow(row.rowId, (r) => ({ ...r, discountPercent: nextDisc }));
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="h-7 w-14 rounded border border-[#CBD9DE] bg-white px-1.5 text-right text-xs tabular-nums outline-none focus:border-[#0E7C86]"
                        />
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-right tabular-nums text-[#527079]">
                        {row.taxPercent}%
                      </td>
                      <td className="border-b border-[#E6EEF1] px-2 py-1.5 text-right font-bold tabular-nums text-[#0F2B33]">
                        {line ? formatPaisa(line.calc.netPaisa, false) : '0.00'}
                      </td>
                      <td className="border-b border-[#E6EEF1] px-1 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCart((prev) => prev.filter((r) => r.rowId !== row.rowId));
                          }}
                          aria-label={`Remove ${row.medicineName}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}

              </tbody>
            </table>
          </div>

          {/* SELECTED-ROW INFO STRIP */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D5E2E6] bg-[#F3F8F9] px-3 py-2 text-xs">
            {selectedRow && selectedMedicine ? (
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
                    {formatStockBreakdown(
                      getAvailableStockForBatch(
                        medicines,
                        selectedRow.medicineId,
                        selectedRow.batchId,
                      ),
                      selectedRow.unitConfig,
                    )}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#527079]">Rack: </span>
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold ring-1 ring-[#D5E2E6]">
                    {selectedRow.rack}
                  </span>
                </div>
              </div>
            ) : (
              <span className="text-[#527079]">
                In-memory catalog loaded: <strong>{medicines.length}</strong> medicines (zero keystroke DB hits)
              </span>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                title="Show same generic-salt substitutes (Alt+G)"
                aria-label="Show generic-salt substitutes"
                disabled={!selectedRow}
                onClick={() => subDialogRef.current?.showModal()}
                className="inline-flex h-7 items-center gap-1 rounded border border-[#0E7C86]/35 bg-white px-2 text-[11px] font-semibold text-[#095A66] hover:bg-[#E2F4F6] disabled:opacity-50"
              >
                Alt+G Show Substitutes
              </button>
              <button
                type="button"
                title="Switch batch for selected item (F3)"
                aria-label="Switch batch"
                disabled={!selectedRow}
                onClick={() => batchDialogRef.current?.showModal()}
                className="inline-flex h-7 items-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] hover:bg-[#EEF4F6] disabled:opacity-50"
              >
                <History className="h-3 w-3 text-[#0E7C86]" aria-hidden="true" />
                F3 Switch Batch
              </button>
              <button
                type="button"
                onClick={() => heldDialogRef.current?.showModal()}
                className="inline-flex h-7 items-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 text-[11px] font-semibold text-[#14313A] hover:bg-[#EEF4F6]"
              >
                F11 Held ({heldBills.length})
              </button>
            </div>
          </div>
        </section>

        {/* BOTTOM SETTLEMENT BAR */}
        <section className="rounded-lg border border-[#D5E2E6] bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,43,51,0.05)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Items / Qty
                </div>
                <div className="font-bold tabular-nums text-[#14313A]">
                  {totals.itemsCount} / {totals.totalQty}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Gross
                </div>
                <div className="font-semibold tabular-nums">{formatPaisa(totals.grossPaisa, false)}</div>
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
                <div className="font-semibold tabular-nums">{formatPaisa(totals.taxPaisa, false)}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-baseline gap-3 rounded-lg bg-[#0F2B33] px-4 py-2 text-white shadow-inner">
                <span className="text-[10px] font-bold uppercase tracking-widest text-teal-200">
                  {billType === 'RETURN' ? 'Net Refund' : 'Net Payable'}
                </span>
                <span className="text-xl font-extrabold tabular-nums tracking-tight">
                  {formatPaisa(totals.netPaisa)}
                </span>
              </div>

              <label className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Cash Received
                </span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  placeholder="Exact"
                  value={cashReceivedInput}
                  onChange={(e) => setCashReceivedInput(e.target.value)}
                  className="h-9 w-28 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-right text-sm font-bold tabular-nums outline-none focus:border-[#0E7C86] focus:bg-white"
                />
              </label>

              <div className="mr-4 flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Change
                </span>
                <div className="inline-flex h-9 min-w-[116px] items-center justify-center rounded-full border border-emerald-300 bg-emerald-50 px-3.5 text-sm font-bold tabular-nums text-emerald-800">
                  {formatPaisa(changePaisa)}
                </div>
              </div>

              <div className="flex items-center gap-2 border-l border-[#E6EEF1] pl-4">
                <button
                  type="button"
                  title="Save bill immediately and open thermal receipt print (F12)"
                  aria-label="Save and print bill"
                  disabled={isPending || cart.length === 0 || blockedCartItems.length > 0 || Boolean(udhaarBlockReason)}
                  onClick={() => handleSaveSale(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#0D9488] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#0F766E] disabled:opacity-60"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  F12 Save &amp; Print
                </button>
                <button
                  type="button"
                  title="Save bill immediately without printing (Ctrl+S)"
                  aria-label="Save bill only"
                  disabled={isPending || cart.length === 0 || blockedCartItems.length > 0 || Boolean(udhaarBlockReason)}
                  onClick={() => handleSaveSale(false)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#0E7C86] bg-white px-3.5 text-xs font-bold text-[#095A66] hover:bg-[#E2F4F6] disabled:opacity-60"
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
      <footer className="no-print bg-[#0F2B33] px-3 py-1.5 text-white">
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

      {/* 80MM RECEIPT PRINT MODAL */}
      <ReceiptPrintModal receipt={receipt} onClose={() => setReceipt(null)} />

      {/* OFFLINE SYNC QUEUE DIALOG */}
      <dialog ref={syncDialogRef} className="no-print m-auto w-full max-w-xl rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">Offline Sync Queue ({pendingQueue.length})</span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="space-y-2 p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#527079]">
              Connection: <strong>{isOnline ? 'Online' : 'Offline'}</strong>
            </span>
            <button
              type="button"
              disabled={isPending}
              onClick={handleManualSync}
              className="rounded bg-[#0D9488] px-3 py-1 font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50"
            >
              Replay Pending Now
            </button>
          </div>
          {pendingQueue.length === 0 ? (
            <p className="py-6 text-center text-[#527079]">All sales synced cleanly.</p>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-auto">
              {pendingQueue.map((item) => (
                <div key={item.clientTxId} className="rounded border border-[#D5E2E6] p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold">
                      {item.syncedInvoiceNumber ?? item.invoicePreview}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.status === 'SYNCED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'FAILED'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <div className="mt-0.5 flex justify-between text-[11px] text-[#527079]">
                    <span>{item.payload.customerName} · {formatPaisa(item.netPayablePaisa)}</span>
                    {item.status === 'SYNCED' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await removeSyncedSale(item.clientTxId);
                          setPendingQueue(await listPendingSales());
                        }}
                        className="text-[#095A66] hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {item.lastError && (
                    <div className="mt-1 rounded bg-red-50 px-2 py-1 text-[10px] text-red-700">
                      {item.lastError}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </dialog>

      {/* AI SCAN RX STUB */}
      <dialog ref={rxDialogRef} className="no-print m-auto w-full max-w-md rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4 text-teal-200" /> AI Scan Rx (Phase 5)
          </span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="space-y-3 p-4 text-center text-xs">
          <Camera className="mx-auto h-8 w-8 text-[#0E7C86]" />
          <p className="font-semibold">Prescription OCR &amp; Auto Salt Matching Coming in Phase 5</p>
          <form method="dialog">
            <button type="submit" className="rounded-md bg-[#0E7C86] px-4 py-1.5 font-semibold text-white">
              Close
            </button>
          </form>
        </div>
      </dialog>

      {/* F3 BATCH PICKER DIALOG */}
      <dialog ref={batchDialogRef} className="no-print m-auto w-full max-w-xl rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">
            Select Batch — {selectedMedicine?.brand_name ?? ''}
          </span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="max-h-80 overflow-auto p-3">
          {selectedMedicine?.batches.map((b) => {
            const blocked = isBatchBlockedForSale(b.expiry_date, referenceDate, b.is_blocked, 30);
            return (
              <button
                key={b.id}
                type="button"
                disabled={billType === 'SALE' && blocked}
                onClick={() => selectBatchForActiveRow(b)}
                className="mb-1.5 flex w-full items-center justify-between rounded-lg border border-[#D5E2E6] px-3 py-2 text-left text-xs hover:bg-[#E2F4F6] disabled:cursor-not-allowed disabled:bg-red-50/50 disabled:opacity-60"
              >
                <div>
                  <div className="font-mono font-bold">{b.batch_number}</div>
                  <div className="mt-0.5">
                    <ExpiryBadge expiryDate={b.expiry_date} referenceDate={referenceDate} isBlocked={b.is_blocked} />
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold tabular-nums">{formatPaisa(toPaisa(b.retail_price))}</div>
                  <div className="text-[11px] text-[#527079]">{b.qty_base_units} {selectedMedicine.base_unit}</div>
                </div>
              </button>
            );
          })}
        </div>
      </dialog>

      {/* ALT+G GENERIC SALT SUBSTITUTES DIALOG */}
      <dialog ref={subDialogRef} className="no-print m-auto w-full max-w-xl rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">
            Substitutes for {selectedRow?.saltFormula ?? ''}
          </span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="p-4 text-xs">
          {substitutes.length === 0 ? (
            <p className="text-center text-[#527079]">
              No other brands found with the exact same generic salt in this pharmacy.
            </p>
          ) : (
            <div className="space-y-2">
              {substitutes.map(({ medicine, validStock }) => (
                <div
                  key={medicine.id}
                  className="flex items-center justify-between rounded-lg border border-[#D5E2E6] px-3 py-2"
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold">
                      {medicine.brand_name} <RxBadge type={medicine.rx_type} />
                    </div>
                    <div className="text-[11px] text-[#527079]">
                      {medicine.manufacturer} · Rack {medicine.rack_location}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={validStock <= 0}
                    onClick={() => {
                      addMedicineToCart(medicine, 1);
                      subDialogRef.current?.close();
                    }}
                    className="rounded bg-[#0D9488] px-3 py-1 font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50"
                  >
                    Add ({validStock})
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </dialog>

      {/* F11 HELD BILLS DIALOG */}
      <dialog ref={heldDialogRef} className="no-print m-auto w-full max-w-lg rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">Held Bills ({heldBills.length})</span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="max-h-80 space-y-2 overflow-auto p-4 text-xs">
          {heldBills.length === 0 ? (
            <p className="text-center text-[#527079]">No held bills right now. Press F9 to hold.</p>
          ) : (
            heldBills.map((bill) => (
              <div key={bill.id} className="flex items-center justify-between rounded-lg border border-[#D5E2E6] p-3">
                <div>
                  <div className="font-bold">{bill.customerName}</div>
                  <div className="text-[11px] text-[#527079]">
                    {bill.items.length} item(s) · {formatPaisa(bill.netPayablePaisa)}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRecallBill(bill)}
                    className="rounded bg-[#0E7C86] px-2.5 py-1 font-semibold text-white"
                  >
                    Recall
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteHeldBill(bill.id)}
                    className="rounded border border-red-300 px-2 py-1 text-red-700"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </dialog>

      {/* F6 DEMAND BOOK DIALOG */}
      <dialog ref={demandDialogRef} className="no-print m-auto w-full max-w-lg rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">Demand Book (Short / Out-of-Stock)</span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="space-y-3 p-4 text-xs">
          <form onSubmit={handleAddDemand} className="grid grid-cols-12 gap-2">
            <input
              required
              value={newDemandName}
              onChange={(e) => setNewDemandName(e.target.value)}
              placeholder="Medicine name..."
              className="col-span-6 h-8 rounded border border-[#CBD9DE] px-2"
            />
            <input
              type="number"
              min={1}
              value={newDemandQty}
              onChange={(e) => setNewDemandQty(e.target.value)}
              className="col-span-2 h-8 rounded border border-[#CBD9DE] px-2 text-right"
            />
            <button type="submit" className="col-span-4 h-8 rounded bg-[#0D9488] font-bold text-white">
              Add Entry
            </button>
            <input
              value={newDemandNote}
              onChange={(e) => setNewDemandNote(e.target.value)}
              placeholder="Optional patient/distributor note..."
              className="col-span-12 h-8 rounded border border-[#CBD9DE] px-2"
            />
          </form>

          <div className="max-h-56 space-y-1.5 overflow-auto">
            {demandEntries.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded border border-[#E6EEF1] px-2.5 py-1.5">
                <div>
                  <div className="font-semibold">{d.medicineName} (Qty {d.requestedQty})</div>
                  {d.note && <div className="text-[11px] text-[#527079]">{d.note}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = removeDemandEntry(demandEntries, d.id);
                    setDemandEntries(next);
                    saveDemandBook(next);
                    void deleteDemandBookDbAction(d.id);
                  }}
                  className="text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      </dialog>

      {/* CASH BOOK DIALOG */}
      <dialog ref={cashBookDialogRef} className="no-print m-auto w-full max-w-md rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">Today&apos;s Cash Book</span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="space-y-2 p-4 text-xs">
          {!cashBook ? (
            <p className="text-center text-[#527079]">Loading today&apos;s totals...</p>
          ) : (
            <>
              <div className="flex justify-between"><span>Cash Sales</span><strong className="tabular-nums">{formatPaisa(cashBook.cashPaisa)}</strong></div>
              <div className="flex justify-between"><span>Card Sales</span><strong className="tabular-nums">{formatPaisa(cashBook.cardPaisa)}</strong></div>
              <div className="flex justify-between"><span>Udhaar Sales</span><strong className="tabular-nums">{formatPaisa(cashBook.udhaarPaisa)}</strong></div>
              <div className="flex justify-between text-amber-700"><span>Returns</span><strong className="tabular-nums">-{formatPaisa(cashBook.returnsPaisa)}</strong></div>
              <div className="flex justify-between border-t border-[#D5E2E6] pt-2 text-sm font-bold text-[#0F2B33]">
                <span>Net Sales ({cashBook.invoiceCount} bills)</span>
                <span className="tabular-nums">{formatPaisa(cashBook.netSalesPaisa)}</span>
              </div>
            </>
          )}
        </div>
      </dialog>

      {/* RECENT BILLS DIALOG */}
      <dialog ref={recentBillsDialogRef} className="no-print m-auto w-full max-w-2xl rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">Recent Bills (Today)</span>
          <form method="dialog">
            <button type="submit" aria-label="Close" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="max-h-96 overflow-auto p-3 text-xs">
          {recentBills.length === 0 ? (
            <p className="py-6 text-center text-[#527079]">No invoices recorded today yet.</p>
          ) : (
            <table className="w-full border-separate border-spacing-0 text-left">
              <thead>
                <tr className="text-[10px] uppercase text-[#527079]">
                  <th className="border-b px-2 py-1.5">Invoice #</th>
                  <th className="border-b px-2 py-1.5">Patient</th>
                  <th className="border-b px-2 py-1.5">Mode</th>
                  <th className="border-b px-2 py-1.5 text-right">Amount</th>
                  <th className="border-b px-2 py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {recentBills.map((b) => (
                  <tr key={b.id} className="hover:bg-[#F6FAFB]">
                    <td className="border-b px-2 py-1.5 font-mono font-bold">{b.invoiceNumber}</td>
                    <td className="border-b px-2 py-1.5">{b.customerName}</td>
                    <td className="border-b px-2 py-1.5">{b.billType} · {b.paymentMode}</td>
                    <td className="border-b px-2 py-1.5 text-right font-bold tabular-nums">
                      {formatPaisa(b.netPayablePaisa)}
                    </td>
                    <td className="border-b px-2 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => openReceiptFromRecent(b)}
                        className="rounded border border-[#0E7C86]/40 px-2 py-0.5 text-[11px] font-semibold text-[#095A66] hover:bg-[#E2F4F6]"
                      >
                        Reprint
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </dialog>
    </div>
  );
}
