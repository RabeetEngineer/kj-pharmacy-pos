'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  Ban,
  Boxes,
  CheckCircle2,
  Download,
  FlaskConical,
  PackageCheck,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { OfflineBanner } from '@/components/OfflineBanner';
import {
  cacheCatalogToIndexedDb,
  listPendingSales,
} from '@/features/sync/worker';
import { applyPendingSalesToMedicines, loadCatalogFromDb } from '@/features/sync/mirror';
import {
  backfillGenericSaltsFromMasterAction,
  syncPharmacyMasterPricesAction,
  toggleMedicineAutoSyncAction,
} from '@/features/master-catalog/actions';
import { formatPaisa, toPaisa } from '@/lib/money';
import { formatStockBreakdown, toBaseUnits, type UnitLevel } from '@/lib/units';
import { doesBarcodeMatchGtin, parseGs1Barcode } from '@/lib/barcode/gs1';
import { ExpiryBadge, RxBadge, StockBadge, UnitBadge } from '@/features/pos/badges';
import {
  calcMultiBatchValuation,
  getExpiryStatus,
  type GenericSaltRow,
  type MedicineRow,
} from './index';
import {
  bulkImportMedicinesAction,
  loadDemoInventoryAction,
  loadPakistanStarter25Action,
  receiveStockAction,
  saveMedicineAction,
  saveSaltAction,
  toggleBatchBlockAction,
} from './actions';
import { CSV_TEMPLATE, parseMedicineCsv, type CsvMedicineRow } from './csv';

type TabKey = 'catalog' | 'batches' | 'salts';

interface Props {
  pharmacyName: string;
  branchName: string;
  cashierName: string;
  counterCode: string;
  referenceDate: string;
  medicines: MedicineRow[];
  salts: GenericSaltRow[];
}

export function InventoryWorkspace({
  pharmacyName,
  branchName,
  cashierName,
  counterCode,
  referenceDate,
  medicines: initialMedicines,
  salts,
}: Props) {
  const [medicines, setMedicines] = useState<MedicineRow[]>(initialMedicines);
  const [pendingSaleCount, setPendingSaleCount] = useState(0);

  useEffect(() => {
    void cacheCatalogToIndexedDb(initialMedicines);
    void listPendingSales().then(async (queued) => {
      setPendingSaleCount(queued.filter((q) => q.status !== 'SYNCED').length);
      const source =
        initialMedicines.length > 0 ? initialMedicines : await loadCatalogFromDb();
      setMedicines(applyPendingSalesToMedicines(source, queued));
    });
  }, [initialMedicines]);

  const [activeTab, setActiveTab] = useState<TabKey>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [rxFilter, setRxFilter] = useState<'ALL' | 'Rx' | 'OTC'>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Medicine modal state
  const medDialogRef = useRef<HTMLDialogElement>(null);
  const csvDialogRef = useRef<HTMLDialogElement>(null);
  const [csvPreviewRows, setCsvPreviewRows] = useState<CsvMedicineRow[]>([]);
  const [editingMed, setEditingMed] = useState<MedicineRow | null>(null);
  const [medBrand, setMedBrand] = useState('');
  const [medSaltId, setMedSaltId] = useState('');
  const [medNewSaltName, setMedNewSaltName] = useState('');
  const [medNewSaltStrength, setMedNewSaltStrength] = useState('');
  const [medManufacturer, setMedManufacturer] = useState('');
  const [medRack, setMedRack] = useState('A-01');
  const [medSchedule, setMedSchedule] = useState('STANDARD');
  const [medRxType, setMedRxType] = useState<'Rx' | 'OTC'>('OTC');
  const [medBarcode, setMedBarcode] = useState('');
  const [medPackUnit, setMedPackUnit] = useState('Box');
  const [medStripUnit, setMedStripUnit] = useState('Strip');
  const [medBaseUnit, setMedBaseUnit] = useState('Tab');
  const [medUnitsPerStrip, setMedUnitsPerStrip] = useState('10');
  const [medStripsPerBox, setMedStripsPerBox] = useState('10');
  const [medTaxRate, setMedTaxRate] = useState('0');
  const [medReorderLevel, setMedReorderLevel] = useState('30');

  // Stock-in form state
  const [stockGs1Input, setStockGs1Input] = useState('');
  const [stockMedId, setStockMedId] = useState<string>(medicines[0]?.id ?? '');
  const [stockBatchNumber, setStockBatchNumber] = useState('');
  const [stockExpiryDate, setStockExpiryDate] = useState('');
  const [stockPurchasePrice, setStockPurchasePrice] = useState('');
  const [stockRetailPrice, setStockRetailPrice] = useState('');
  const [stockQty, setStockQty] = useState('1');
  const [stockUnitLevel, setStockUnitLevel] = useState<UnitLevel>('box');

  // Salt form state
  const [editingSaltId, setEditingSaltId] = useState<string | null>(null);
  const [saltName, setSaltName] = useState('');
  const [saltStrength, setSaltStrength] = useState('');
  const [saltClass, setSaltClass] = useState('');

  // Keep Stock-In medicine <select> strictly synced when first medicine is added
  useEffect(() => {
    if (!stockMedId && medicines[0]?.id) {
      setStockMedId(medicines[0].id);
    }
  }, [medicines, stockMedId]);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
  };

  const openAddMedicine = () => {
    setEditingMed(null);
    setMedBrand('');
    setMedSaltId('');
    setMedNewSaltName('');
    setMedNewSaltStrength('');
    setMedManufacturer('');
    setMedRack('A-01');
    setMedSchedule('STANDARD');
    setMedRxType('OTC');
    setMedBarcode('');
    setMedPackUnit('Box');
    setMedStripUnit('Strip');
    setMedBaseUnit('Tab');
    setMedUnitsPerStrip('10');
    setMedStripsPerBox('10');
    setMedTaxRate('0');
    setMedReorderLevel('30');
    medDialogRef.current?.showModal();
  };

  const openEditMedicine = (med: MedicineRow) => {
    setEditingMed(med);
    setMedBrand(med.brand_name);
    setMedSaltId(med.salt_id ?? '');
    setMedNewSaltName('');
    setMedNewSaltStrength('');
    setMedManufacturer(med.manufacturer);
    setMedRack(med.rack_location);
    setMedSchedule(med.schedule_type);
    setMedRxType(med.rx_type);
    setMedBarcode(med.barcode ?? '');
    setMedPackUnit(med.pack_unit);
    setMedStripUnit(med.strip_unit);
    setMedBaseUnit(med.base_unit);
    setMedUnitsPerStrip(String(med.units_per_strip));
    setMedStripsPerBox(String(med.strips_per_box));
    setMedTaxRate(String(med.tax_rate));
    setMedReorderLevel(String(med.reorder_level));
    medDialogRef.current?.showModal();
  };

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return medicines.filter((med) => {
      if (rxFilter !== 'ALL' && med.rx_type !== rxFilter) return false;
      const totalStock = med.batches.reduce((sum, b) => sum + b.qty_base_units, 0);
      if (lowStockOnly && totalStock > med.reorder_level) return false;
      if (!q) return true;
      const saltText = `${med.generic_salts?.name ?? ''} ${med.generic_salts?.strength ?? ''}`.toLowerCase();
      return (
        med.brand_name.toLowerCase().includes(q) ||
        saltText.includes(q) ||
        (med.barcode ?? '').toLowerCase().includes(q) ||
        med.manufacturer.toLowerCase().includes(q)
      );
    });
  }, [medicines, searchQuery, rxFilter, lowStockOnly]);

  const allBatchesFlat = useMemo(() => {
    return medicines
      .flatMap((med) =>
        med.batches.map((batch) => ({
          medicine: med,
          batch,
        })),
      )
      .sort((a, b) => a.batch.expiry_date.localeCompare(b.batch.expiry_date));
  }, [medicines]);

  const portfolioValuation = useMemo(() => {
    return calcMultiBatchValuation(
      allBatchesFlat.map(({ batch }) => ({
        qtyBaseUnits: batch.qty_base_units,
        purchasePricePaisa: toPaisa(batch.purchase_price),
        retailPricePaisa: toPaisa(batch.retail_price),
      })),
    );
  }, [allBatchesFlat]);

  const expiryAlertsCount = useMemo(() => {
    return allBatchesFlat.filter(({ batch }) => {
      const status = getExpiryStatus(batch.expiry_date, referenceDate);
      return status === 'expired' || status === 'critical' || status === 'near';
    }).length;
  }, [allBatchesFlat, referenceDate]);

  const selectedStockMedicine = useMemo(
    () => medicines.find((m) => m.id === stockMedId) ?? medicines[0] ?? null,
    [medicines, stockMedId],
  );

  const stockInPreviewBaseUnits = useMemo(() => {
    if (!selectedStockMedicine) return 0;
    const qty = Number(stockQty);
    if (!Number.isSafeInteger(qty) || qty <= 0) return 0;
    return toBaseUnits(qty, stockUnitLevel, {
      unitsPerStrip: selectedStockMedicine.units_per_strip,
      stripsPerBox: selectedStockMedicine.strips_per_box,
    });
  }, [selectedStockMedicine, stockQty, stockUnitLevel]);

  const handleSaveMedicine = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveMedicineAction({
        id: editingMed?.id,
        brandName: medBrand,
        saltId: medSaltId || null,
        newSaltName: medSaltId ? undefined : medNewSaltName,
        newSaltStrength: medSaltId ? undefined : medNewSaltStrength,
        manufacturer: medManufacturer,
        rackLocation: medRack,
        scheduleType: medSchedule,
        rxType: medRxType,
        barcode: medBarcode || null,
        packUnit: medPackUnit,
        stripUnit: medStripUnit,
        baseUnit: medBaseUnit,
        unitsPerStrip: Number(medUnitsPerStrip),
        stripsPerBox: Number(medStripsPerBox),
        taxRate: Number(medTaxRate),
        reorderLevel: Number(medReorderLevel),
      });
      if (!result.ok) {
        showNotice('error', result.error ?? 'Could not save medicine.');
        return;
      }
      medDialogRef.current?.close();
      showNotice('success', result.message ?? 'Medicine saved.');
    });
  };

  const handleReceiveStock = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedStockMedicine) {
      showNotice('error', 'Select a medicine first.');
      return;
    }
    startTransition(async () => {
      const result = await receiveStockAction({
        medicineId: selectedStockMedicine.id,
        batchNumber: stockBatchNumber,
        expiryDate: stockExpiryDate,
        purchasePrice: stockPurchasePrice,
        retailPrice: stockRetailPrice,
        enteredQty: Number(stockQty),
        unitLevel: stockUnitLevel,
      });
      if (!result.ok) {
        showNotice('error', result.error ?? 'Stock-in failed.');
        return;
      }
      setStockBatchNumber('');
      setStockQty('1');
      showNotice('success', result.message ?? 'Stock received.');
    });
  };

  const handleSaveSalt = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveSaltAction({
        id: editingSaltId ?? undefined,
        name: saltName,
        strength: saltStrength,
        therapeuticClass: saltClass,
      });
      if (!result.ok) {
        showNotice('error', result.error ?? 'Could not save salt.');
        return;
      }
      setEditingSaltId(null);
      setSaltName('');
      setSaltStrength('');
      setSaltClass('');
      showNotice('success', result.message ?? 'Salt saved.');
    });
  };

  const handleLoadDemo = () => {
    startTransition(async () => {
      const result = await loadDemoInventoryAction();
      if (!result.ok) {
        showNotice('error', result.error ?? 'Demo seed failed.');
        return;
      }
      showNotice('success', result.message ?? 'Demo data loaded.');
    });
  };

  const handleToggleBlock = (batchId: string, batchNumber: string, currentBlocked: boolean) => {
    startTransition(async () => {
      const result = await toggleBatchBlockAction({
        batchId,
        batchNumber,
        isBlocked: !currentBlocked,
      });
      if (!result.ok) {
        showNotice('error', result.error ?? 'Could not update batch.');
        return;
      }
      showNotice('success', result.message ?? 'Batch updated.');
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A] text-sm">
      <AppHeader
        pharmacyName={pharmacyName}
        branchName={branchName}
        userName={cashierName}
        counterCode={counterCode}
        pendingSyncCount={pendingSaleCount}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        <OfflineBanner />
        {/* Page Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2 shadow-[0_1px_2px_rgba(15,43,51,0.03)]">
          <div>
            <h1 className="text-sm font-bold text-[#0F2B33]">Inventory, Batches &amp; Stock-In</h1>
            <p className="text-[11px] text-[#527079]">
              Manage medicines catalog, batch stock-in, expiry blocks, and generic salts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPending}
              title="Auto-link missing generic salts from DRAP master catalog"
              aria-label="Auto-link missing generic salts from DRAP master catalog"
              onClick={() =>
                startTransition(async () => {
                  const res = await backfillGenericSaltsFromMasterAction();
                  showNotice(
                    res.ok ? 'success' : 'error',
                    res.ok
                      ? (res.message ?? 'Generic salts linked.')
                      : (res.error ?? 'Could not link generic salts.'),
                  );
                })
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs font-semibold text-[#14313A] transition hover:border-[#0E7C86] hover:bg-[#E2F4F6] disabled:opacity-60"
            >
              Link Master Salts
            </button>
            <button
              type="button"
              disabled={isPending}
              title="Update MRPs from DRAP catalog (never overwrites purchase cost or historical invoices)"
              aria-label="Update MRPs from DRAP catalog"
              onClick={() =>
                startTransition(async () => {
                  const res = await syncPharmacyMasterPricesAction();
                  showNotice(
                    res.ok ? 'success' : 'error',
                    res.ok
                      ? (res.message ?? 'Master prices synced.')
                      : (res.error ?? 'Could not sync master prices.'),
                  );
                })
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#0E7C86]/40 bg-[#E2F4F6] px-2.5 text-xs font-semibold text-[#095A66] transition hover:bg-[#D0ECEF] disabled:opacity-60"
            >
              Sync Master Prices
            </button>
          </div>
        </div>

        {/* Notice Banner */}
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
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              {notice.text}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* SUMMARY KPI STRIP */}
        <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
              Medicines / Batches
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#0F2B33]">
              {medicines.length}{' '}
              <span className="text-xs font-medium text-[#527079]">
                / {allBatchesFlat.length} batches
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
              Cost Valuation
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#14313A]">
              {formatPaisa(portfolioValuation.costValuePaisa)}
            </div>
          </div>

          <div className="rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
              Retail Valuation
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#095A66]">
              {formatPaisa(portfolioValuation.retailValuePaisa)}
            </div>
          </div>

          <div className="rounded-lg border border-[#D5E2E6] bg-white px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
              Expiry Alerts (&le;90d)
            </div>
            <div
              className={`mt-0.5 text-lg font-bold tabular-nums ${
                expiryAlertsCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {expiryAlertsCount}
            </div>
          </div>
        </section>

        {/* TABS */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#CBD9DE] bg-white p-1 text-xs font-semibold shadow-[0_1px_2px_rgba(15,43,51,0.03)]">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                activeTab === 'catalog'
                  ? 'bg-[#0E7C86] text-white'
                  : 'text-[#14313A] hover:bg-[#EEF4F6]'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
              Medicines Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('batches')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                activeTab === 'batches'
                  ? 'bg-[#0E7C86] text-white'
                  : 'text-[#14313A] hover:bg-[#EEF4F6]'
              }`}
            >
              <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Batches &amp; Stock-In
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('salts')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                activeTab === 'salts'
                  ? 'bg-[#0E7C86] text-white'
                  : 'text-[#14313A] hover:bg-[#EEF4F6]'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              Generic Salts ({salts.length})
            </button>
          </div>

          {activeTab === 'catalog' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                title="Import medicines from CSV file"
                aria-label="Import medicines from CSV file"
                onClick={() => {
                  setCsvPreviewRows([]);
                  csvDialogRef.current?.showModal();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#0E7C86]/40 bg-white px-3 text-xs font-bold text-[#095A66] transition hover:bg-[#E2F4F6]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Import CSV
              </button>
              <button
                type="button"
                title="Add a new medicine manually to your pharmacy catalog"
                aria-label="Add new medicine"
                onClick={openAddMedicine}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#0D9488] px-3.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0F766E]"
              >
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                Add Medicine
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: MEDICINES CATALOG */}
        {activeTab === 'catalog' && (
          <section className="flex flex-col overflow-hidden rounded-lg border border-[#D5E2E6] bg-white shadow-[0_1px_2px_rgba(15,43,51,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EEF1] px-3 py-2">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78929A]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search brand, generic salt, manufacturer, or barcode..."
                  className="h-8 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] pl-8 pr-2 text-xs text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/15"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <div className="inline-flex overflow-hidden rounded border border-[#CBD9DE] bg-[#F8FBFC] font-semibold">
                  {(['ALL', 'Rx', 'OTC'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setRxFilter(type)}
                      className={`px-2.5 py-1 text-[11px] transition ${
                        rxFilter === type
                          ? 'bg-[#095A66] text-white'
                          : 'text-[#14313A] hover:bg-[#E2F4F6]'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 py-1 text-[11px] font-semibold text-[#14313A]">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => setLowStockOnly(e.target.checked)}
                    className="accent-[#0E7C86]"
                  />
                  Low Stock Only
                </label>
              </div>
            </div>

            <div tabIndex={0} role="region" aria-label="Medicines catalog" className="overflow-auto">
              <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-left text-xs">
                <thead className="sticky top-0 bg-[#F3F8F9] text-[10px] font-bold uppercase tracking-wider text-[#3F5D66]">
                  <tr>
                    <th className="border-b border-[#D5E2E6] px-3 py-2">Medicine / Salt</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2">Company</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2">Rack</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2">Barcode</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2">Total Stock</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2">Pack Breakdown</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2 text-center">Units</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2 text-right">Cost Value</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2 text-right">Retail Value</th>
                    <th className="border-b border-[#D5E2E6] px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMedicines.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-xs text-[#527079]">
                        No medicines in your inventory yet. Receive stock from{' '}
                        <strong>Purchases (GRN)</strong> using the DRAP catalog, or click{' '}
                        <strong>Add Medicine</strong>.
                      </td>
                    </tr>
                  ) : (
                    filteredMedicines.map((med) => {
                      const val = calcMultiBatchValuation(
                        med.batches.map((b) => ({
                          qtyBaseUnits: b.qty_base_units,
                          purchasePricePaisa: toPaisa(b.purchase_price),
                          retailPricePaisa: toPaisa(b.retail_price),
                        })),
                      );

                      return (
                        <tr key={med.id} className="hover:bg-[#F6FAFB]">
                          <td className="border-b border-[#E6EEF1] px-3 py-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[#14313A]">{med.brand_name}</span>
                              <RxBadge type={med.rx_type} />
                            </div>
                            <div className="text-[11px] text-[#527079]">
                              {med.generic_salts
                                ? `${med.generic_salts.name}${med.generic_salts.strength ? ` ${med.generic_salts.strength}` : ''}`
                                : 'No generic salt linked'}
                            </div>
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-[#3F5D66]">
                            {med.manufacturer}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 font-mono text-[11px]">
                            {med.rack_location}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 font-mono text-[11px] text-[#527079]">
                            {med.barcode || '—'}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2">
                            <StockBadge
                              stockBaseUnits={val.totalBaseUnits}
                              reorderLevel={med.reorder_level}
                              unitLabel={med.base_unit}
                            />
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-[11px] tabular-nums text-[#095A66]">
                            {formatStockBreakdown(val.totalBaseUnits, {
                              packUnit: med.pack_unit,
                              stripUnit: med.strip_unit,
                              baseUnit: med.base_unit,
                              unitsPerStrip: med.units_per_strip,
                              stripsPerBox: med.strips_per_box,
                            })}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <UnitBadge unit={med.pack_unit} />
                              <UnitBadge unit={med.base_unit} />
                            </div>
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-right tabular-nums text-[#527079]">
                            {formatPaisa(val.costValuePaisa, false)}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-right font-semibold tabular-nums text-[#0F2B33]">
                            {formatPaisa(val.retailValuePaisa, false)}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setStockMedId(med.id);
                                  setActiveTab('batches');
                                }}
                                title="Receive / Add Batch Stock"
                                aria-label={`Receive batch stock for ${med.brand_name}`}
                                className="rounded border border-[#0E7C86]/35 bg-white px-2 py-1 text-[10px] font-semibold text-[#095A66] hover:bg-[#E2F4F6]"
                              >
                                + Stock
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  startTransition(async () => {
                                    const res = await toggleMedicineAutoSyncAction(med.id, true);
                                    showNotice(
                                      res.ok ? 'success' : 'error',
                                      res.ok
                                        ? `Enabled Auto-sync MRP for ${med.brand_name}.`
                                        : (res.error ?? 'Could not toggle Auto-sync MRP.'),
                                    );
                                  })
                                }
                                title="Toggle automatic MRP sync from DRAP"
                                aria-label={`Toggle automatic MRP sync for ${med.brand_name}`}
                                className="rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 py-1 text-[10px] font-semibold text-[#527079] hover:border-[#0E7C86] hover:bg-[#E2F4F6] hover:text-[#095A66]"
                              >
                                Auto-sync MRP
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditMedicine(med)}
                                title="Edit Medicine & Pack Size"
                                aria-label={`Edit Medicine & Pack Size for ${med.brand_name}`}
                                className="rounded border border-[#CBD9DE] bg-white p-1 text-[#3F5D66] hover:bg-[#EEF4F6]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: BATCHES & STOCK-IN */}
        {activeTab === 'batches' && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {/* Left: Receive New Stock Form */}
            <section className="rounded-lg border border-[#D5E2E6] bg-white p-4 shadow-[0_1px_2px_rgba(15,43,51,0.04)] lg:col-span-4">
              <h2 className="text-sm font-bold text-[#0F2B33]">Receive New Stock (Stock-In)</h2>
              <p className="mt-1 rounded border border-[#0E7C86]/25 bg-[#E2F4F6]/60 px-2.5 py-1.5 text-[11px] font-medium text-[#095A66]">
                Tip: New delivery? Always add a new Batch (never overwrite old expiry).
              </p>
              <p className="mt-1.5 text-[11px] text-[#527079]">
                Quantities convert automatically to integer base units and append an immutable{' '}
                <code className="rounded bg-[#EEF4F6] px-1">PURCHASE</code> movement log.
              </p>

              <form onSubmit={handleReceiveStock} className="mt-3 space-y-3 text-xs">
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#095A66]">
                    Scan DRAP GS1 2D Barcode (Auto-Fill)
                  </span>
                  <input
                    value={stockGs1Input}
                    onChange={(e) => setStockGs1Input(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      const parsed = parseGs1Barcode(stockGs1Input);
                      if (parsed.gtin) {
                        const matchedMed = medicines.find((m) => doesBarcodeMatchGtin(m.barcode, parsed.gtin!));
                        if (matchedMed) setStockMedId(matchedMed.id);
                      }
                      if (parsed.batchNumber) setStockBatchNumber(parsed.batchNumber);
                      if (parsed.expiryDate) setStockExpiryDate(parsed.expiryDate);
                      showNotice(
                        parsed.isGs1 ? 'success' : 'error',
                        parsed.isGs1
                          ? `GS1 decoded: Batch ${parsed.batchNumber ?? '—'}, Exp ${parsed.expiryDate ?? '—'}`
                          : 'Not a GS1 DataMatrix string. Enter details manually.',
                      );
                      setStockGs1Input('');
                    }}
                    placeholder="(01)GTIN(10)BATCH(17)YYMMDD — press Enter"
                    className="h-9 w-full rounded border border-[#0E7C86]/40 bg-[#F3F8F9] px-2 font-mono text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                    Medicine *
                  </span>
                  <select
                    required
                    value={selectedStockMedicine?.id ?? ''}
                    onChange={(e) => setStockMedId(e.target.value)}
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                  >
                    <option value="" disabled>
                      {medicines.length === 0 ? 'Add a medicine first' : 'Select medicine...'}
                    </option>
                    {medicines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.brand_name} ({m.strips_per_box}×{m.units_per_strip} {m.base_unit}/{m.pack_unit})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                      Batch # *
                    </span>
                    <input
                      required
                      value={stockBatchNumber}
                      onChange={(e) => setStockBatchNumber(e.target.value)}
                      placeholder="e.g., AG-28Z"
                      className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 font-mono text-xs uppercase text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                      Expiry Date *
                    </span>
                    <input
                      required
                      type="date"
                      value={stockExpiryDate}
                      onChange={(e) => setStockExpiryDate(e.target.value)}
                      className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                      Purchase Price / {selectedStockMedicine?.base_unit ?? 'Unit'} *
                    </span>
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      value={stockPurchasePrice}
                      onChange={(e) => setStockPurchasePrice(e.target.value)}
                      placeholder="0.00"
                      className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right text-xs tabular-nums text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                      Retail MRP / {selectedStockMedicine?.base_unit ?? 'Unit'} *
                    </span>
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      value={stockRetailPrice}
                      onChange={(e) => setStockRetailPrice(e.target.value)}
                      placeholder="0.00"
                      className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right text-xs tabular-nums text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                      Quantity *
                    </span>
                    <input
                      required
                      type="number"
                      min={1}
                      step={1}
                      value={stockQty}
                      onChange={(e) => setStockQty(e.target.value)}
                      className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right text-xs font-bold tabular-nums text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                      Entry Unit
                    </span>
                    <select
                      value={stockUnitLevel}
                      onChange={(e) => setStockUnitLevel(e.target.value as UnitLevel)}
                      className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white"
                    >
                      <option value="box">{selectedStockMedicine?.pack_unit ?? 'Box'}</option>
                      <option value="strip">{selectedStockMedicine?.strip_unit ?? 'Strip'}</option>
                      <option value="base">{selectedStockMedicine?.base_unit ?? 'Base Unit'}</option>
                    </select>
                  </label>
                </div>

                <div className="rounded-md border border-[#0E7C86]/25 bg-[#E2F4F6] px-3 py-2 text-[11px] font-semibold text-[#095A66]">
                  Converts to: <span className="tabular-nums">{stockInPreviewBaseUnits}</span>{' '}
                  integer {selectedStockMedicine?.base_unit ?? 'base'} unit(s)
                </div>

                <button
                  type="submit"
                  disabled={isPending || !selectedStockMedicine}
                  className="h-9 w-full rounded-md bg-[#0D9488] text-xs font-bold text-white shadow-sm transition hover:bg-[#0F766E] disabled:opacity-60"
                >
                  {isPending ? 'Saving Stock-In...' : 'Receive Stock & Log Movement'}
                </button>
              </form>
            </section>

            {/* Right: Batches Ledger Table */}
            <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white shadow-[0_1px_2px_rgba(15,43,51,0.04)] lg:col-span-8">
              <div className="border-b border-[#E6EEF1] px-3.5 py-2.5 text-xs font-bold text-[#0F2B33]">
                All Batches (Sorted FEFO — Earliest Expiry First)
              </div>
              <div tabIndex={0} role="region" aria-label="Medicine batches" className="overflow-auto">
                <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left text-xs">
                  <thead className="sticky top-0 bg-[#F3F8F9] text-[10px] font-bold uppercase tracking-wider text-[#3F5D66]">
                    <tr>
                      <th className="border-b border-[#D5E2E6] px-3 py-2">Medicine</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2">Batch #</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2">Expiry</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2">Qty Breakdown</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2 text-right">Cost</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2 text-right">Retail</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allBatchesFlat.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-[#527079]">
                          No batches received yet. Receive stock from Purchases (GRN) or use the Stock-In form.
                        </td>
                      </tr>
                    ) : (
                      allBatchesFlat.map(({ medicine, batch }) => (
                        <tr
                          key={batch.id}
                          className={batch.is_blocked ? 'bg-red-50/40' : 'hover:bg-[#F6FAFB]'}
                        >
                          <td className="border-b border-[#E6EEF1] px-3 py-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[#14313A]">
                                {medicine.brand_name}
                              </span>
                              <RxBadge type={medicine.rx_type} />
                            </div>
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 font-mono text-[11px] font-semibold">
                            {batch.batch_number}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2">
                            <ExpiryBadge
                              expiryDate={batch.expiry_date}
                              referenceDate={referenceDate}
                              isBlocked={batch.is_blocked}
                            />
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-[11px] tabular-nums text-[#095A66]">
                            {formatStockBreakdown(batch.qty_base_units, {
                              packUnit: medicine.pack_unit,
                              stripUnit: medicine.strip_unit,
                              baseUnit: medicine.base_unit,
                              unitsPerStrip: medicine.units_per_strip,
                              stripsPerBox: medicine.strips_per_box,
                            })}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-right tabular-nums text-[#527079]">
                            {formatPaisa(toPaisa(batch.purchase_price), false)}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-right font-semibold tabular-nums text-[#0F2B33]">
                            {formatPaisa(toPaisa(batch.retail_price), false)}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-right">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                handleToggleBlock(batch.id, batch.batch_number, batch.is_blocked)
                              }
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                batch.is_blocked
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                  : 'border-red-300 bg-white text-red-700 hover:bg-red-50'
                              }`}
                            >
                              <Ban className="h-3 w-3" aria-hidden="true" />
                              {batch.is_blocked ? 'Unblock' : 'Block'}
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

        {/* TAB 3: GENERIC SALTS */}
        {activeTab === 'salts' && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <section className="rounded-lg border border-[#D5E2E6] bg-white p-4 lg:col-span-4">
              <h2 className="text-sm font-bold text-[#0F2B33]">
                {editingSaltId ? 'Edit Generic Salt' : 'Add Generic Salt'}
              </h2>
              <form onSubmit={handleSaveSalt} className="mt-3 space-y-3 text-xs">
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                    Salt / Formula Name *
                  </span>
                  <input
                    required
                    value={saltName}
                    onChange={(e) => setSaltName(e.target.value)}
                    placeholder="e.g., Amoxicillin + Clavulanic Acid"
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                    Strength
                  </span>
                  <input
                    value={saltStrength}
                    onChange={(e) => setSaltStrength(e.target.value)}
                    placeholder="e.g., 625mg"
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                    Therapeutic Class
                  </span>
                  <input
                    value={saltClass}
                    onChange={(e) => setSaltClass(e.target.value)}
                    placeholder="e.g., Antibiotic"
                    className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-md bg-[#0D9488] text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {editingSaltId ? 'Update Salt' : 'Add Salt'}
                  </button>
                  {editingSaltId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSaltId(null);
                        setSaltName('');
                        setSaltStrength('');
                        setSaltClass('');
                      }}
                      className="rounded-md border border-[#CBD9DE] px-3 text-xs font-semibold text-[#527079] hover:bg-[#EEF4F6]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </section>

            <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white lg:col-span-8">
              <div className="border-b border-[#E6EEF1] px-3.5 py-2.5 text-xs font-bold text-[#0F2B33]">
                Generic Salts Directory
              </div>
              <div tabIndex={0} role="region" aria-label="Generic salts list" className="overflow-auto">
                <table className="w-full border-separate border-spacing-0 text-left text-xs">
                  <thead className="sticky top-0 bg-[#F3F8F9] text-[10px] font-bold uppercase tracking-wider text-[#3F5D66]">
                    <tr>
                      <th className="border-b border-[#D5E2E6] px-3 py-2">Salt / Formula</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2">Strength</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2">Class</th>
                      <th className="border-b border-[#D5E2E6] px-3 py-2 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-[#527079]">
                          No generic salts added yet.
                        </td>
                      </tr>
                    ) : (
                      salts.map((salt) => (
                        <tr key={salt.id} className="hover:bg-[#F6FAFB]">
                          <td className="border-b border-[#E6EEF1] px-3 py-2 font-semibold">
                            {salt.name}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-[#527079]">
                            {salt.strength || '—'}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-[#527079]">
                            {salt.therapeutic_class || '—'}
                          </td>
                          <td className="border-b border-[#E6EEF1] px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSaltId(salt.id);
                                setSaltName(salt.name);
                                setSaltStrength(salt.strength ?? '');
                                setSaltClass(salt.therapeutic_class ?? '');
                              }}
                              className="rounded border border-[#CBD9DE] bg-white p-1 text-[#3F5D66] hover:bg-[#EEF4F6]"
                              aria-label={`Edit ${salt.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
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
      </main>

      {/* ADD / EDIT MEDICINE MODAL (Native <dialog>) */}
      <dialog
        ref={csvDialogRef}
        aria-labelledby="csv-import-title"
        className="m-auto w-full max-w-2xl rounded-xl border border-[#D5E2E6] bg-white p-0 text-[#14313A] shadow-xl"
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-5 py-3 text-white">
          <h1 id="csv-import-title" className="text-sm font-bold">
            Bulk Medicine CSV Import
          </h1>
          <form method="dialog">
            <button type="submit" aria-label="Close modal" className="rounded p-1 hover:bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="space-y-3 p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'kj-pharmacy-medicines-template.csv';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1 rounded border border-[#0E7C86]/40 px-3 py-1.5 font-semibold text-[#095A66] hover:bg-[#E2F4F6]"
            >
              <Download className="h-3.5 w-3.5" /> Download Sample CSV
            </button>

            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then((text) => {
                  const parsed = parseMedicineCsv(
                    text,
                    medicines.map((m) => m.brand_name),
                  );
                  setCsvPreviewRows(parsed);
                });
              }}
              className="text-xs"
            />
          </div>

          {csvPreviewRows.length > 0 && (
            <div className="max-h-60 overflow-auto rounded border border-[#E6EEF1]">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#F3F8F9] uppercase text-[#3F5D66]">
                  <tr>
                    <th className="px-2 py-1.5">Row</th>
                    <th className="px-2 py-1.5">Brand</th>
                    <th className="px-2 py-1.5">Salt</th>
                    <th className="px-2 py-1.5">Type</th>
                    <th className="px-2 py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {csvPreviewRows.map((r) => (
                    <tr key={r.rowNumber} className="border-t border-[#EEF4F6]">
                      <td className="px-2 py-1 font-mono">{r.rowNumber}</td>
                      <td className="px-2 py-1 font-semibold">{r.brandName || '—'}</td>
                      <td className="px-2 py-1">{r.saltName || '—'}</td>
                      <td className="px-2 py-1">{r.rxType}</td>
                      <td className="px-2 py-1">
                        {r.valid ? (
                          <span className="font-semibold text-emerald-700">Valid</span>
                        ) : (
                          <span className="font-semibold text-red-700">{r.errors.join('; ')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E6EEF1] pt-3">
            <button
              type="button"
              onClick={() => csvDialogRef.current?.close()}
              className="rounded-md border border-[#CBD9DE] px-4 py-1.5 font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending || csvPreviewRows.filter((r) => r.valid).length === 0}
              onClick={() =>
                startTransition(async () => {
                  const res = await bulkImportMedicinesAction(csvPreviewRows);
                  if (res.ok) csvDialogRef.current?.close();
                  showNotice(res.ok ? 'success' : 'error', res.ok ? (res.message ?? 'Imported.') : (res.error ?? 'Failed.'));
                })
              }
              className="rounded-md bg-[#0D9488] px-4 py-1.5 font-bold text-white hover:bg-[#0F766E] disabled:opacity-50"
            >
              Import {csvPreviewRows.filter((r) => r.valid).length} Valid Row(s)
            </button>
          </div>
        </div>
      </dialog>

      <dialog
        ref={medDialogRef}
        aria-labelledby="medicine-modal-title"
        className="m-auto w-full max-w-2xl rounded-xl border border-[#D5E2E6] bg-white p-0 text-[#14313A] shadow-xl"
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-5 py-3 text-white">
          <h1 id="medicine-modal-title" className="text-sm font-bold">
            {editingMed ? `Edit Medicine — ${editingMed.brand_name}` : 'Add New Medicine'}
          </h1>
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

        <form onSubmit={handleSaveMedicine} className="space-y-3 p-5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                Brand Name *
              </span>
              <input
                required
                value={medBrand}
                onChange={(e) => setMedBrand(e.target.value)}
                placeholder="e.g., Augmentin 625mg"
                className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                Generic Salt (Select Existing)
              </span>
              <select
                value={medSaltId}
                onChange={(e) => setMedSaltId(e.target.value)}
                className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
              >
                <option value="">-- Or quick-add new salt below --</option>
                {salts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.strength ? `(${s.strength})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Quick-Add Salt
                </span>
                <input
                  disabled={Boolean(medSaltId)}
                  value={medNewSaltName}
                  onChange={(e) => setMedNewSaltName(e.target.value)}
                  placeholder="New salt name"
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white disabled:opacity-50"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Strength
                </span>
                <input
                  disabled={Boolean(medSaltId)}
                  value={medNewSaltStrength}
                  onChange={(e) => setMedNewSaltStrength(e.target.value)}
                  placeholder="e.g., 500mg"
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white disabled:opacity-50"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                Manufacturer
              </span>
              <input
                value={medManufacturer}
                onChange={(e) => setMedManufacturer(e.target.value)}
                placeholder="e.g., GSK Pakistan"
                className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Rack Location
                </span>
                <input
                  value={medRack}
                  onChange={(e) => setMedRack(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 font-mono text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Rx / OTC
                </span>
                <select
                  value={medRxType}
                  onChange={(e) => setMedRxType(e.target.value as 'Rx' | 'OTC')}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                >
                  <option value="OTC">OTC</option>
                  <option value="Rx">Rx</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                Barcode
              </span>
              <input
                value={medBarcode}
                onChange={(e) => setMedBarcode(e.target.value)}
                placeholder="EAN / Scan code"
                className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 font-mono text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                Schedule Type
              </span>
              <input
                value={medSchedule}
                onChange={(e) => setMedSchedule(e.target.value)}
                placeholder="STANDARD / CONTROLLED"
                className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
              />
            </label>

            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Pack Unit
                </span>
                <input
                  value={medPackUnit}
                  onChange={(e) => setMedPackUnit(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Strip Unit
                </span>
                <input
                  value={medStripUnit}
                  onChange={(e) => setMedStripUnit(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Base Unit
                </span>
                <input
                  value={medBaseUnit}
                  onChange={(e) => setMedBaseUnit(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:col-span-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Units / Strip
                </span>
                <input
                  required
                  type="number"
                  min={1}
                  step={1}
                  value={medUnitsPerStrip}
                  onChange={(e) => setMedUnitsPerStrip(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right text-xs tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Strips / Box
                </span>
                <input
                  required
                  type="number"
                  min={1}
                  step={1}
                  value={medStripsPerBox}
                  onChange={(e) => setMedStripsPerBox(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right text-xs tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Tax Rate %
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={medTaxRate}
                  onChange={(e) => setMedTaxRate(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right text-xs tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#527079]">
                  Reorder Lvl
                </span>
                <input
                  required
                  type="number"
                  min={0}
                  step={1}
                  value={medReorderLevel}
                  onChange={(e) => setMedReorderLevel(e.target.value)}
                  className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right text-xs tabular-nums"
                />
              </label>
            </div>

            {(() => {
              const ups = Math.max(1, Number(medUnitsPerStrip) || 1);
              const spb = Math.max(1, Number(medStripsPerBox) || 1);
              const totalPerPack = ups * spb;
              const activeBatch = editingMed?.batches.find((b) => b.qty_base_units > 0) ?? editingMed?.batches[0];
              const baseRetail = activeBatch ? Number(activeBatch.retail_price ?? 0) : 0;
              const packMrp = baseRetail * totalPerPack;
              return (
                <div className="rounded-md border border-[#0E7C86]/25 bg-[#F3F8F9] px-3 py-2 text-[11px] text-[#14313A] sm:col-span-2">
                  <span className="font-semibold text-[#095A66]">Pack / Unit Preview:</span>{' '}
                  1 {medPackUnit || 'Box'} = <strong>{totalPerPack}</strong> {medBaseUnit || 'Tab'}
                  {baseRetail > 0 ? (
                    <>
                      {' · '}
                      Pack MRP <strong>Rs. {packMrp.toFixed(2)}</strong> ÷ {totalPerPack} ={' '}
                      <strong>Rs. {baseRetail.toFixed(2)}</strong> / {medBaseUnit || 'Tab'}
                    </>
                  ) : (
                    <span className="text-[#527079]"> (receive a batch to preview live MRP breakdown)</span>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E6EEF1] pt-3">
            <button
              type="button"
              onClick={() => medDialogRef.current?.close()}
              className="rounded-md border border-[#CBD9DE] px-4 py-1.5 text-xs font-semibold text-[#527079] hover:bg-[#EEF4F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-md bg-[#0D9488] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
            >
              {isPending ? 'Saving...' : editingMed ? 'Save Changes' : 'Create Medicine'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
