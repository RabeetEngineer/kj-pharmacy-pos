'use client';

import { useEffect, useState, useTransition } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import {
  bulkImportMasterMedicinesChunkAction,
  listMasterMedicinesAction,
  upsertMasterMedicineAction,
  type MasterMedicineRow,
} from './actions';
import { chunkRows, MASTER_CSV_TEMPLATE, parseMasterMedicineCsv } from './csv';
import { cacheMasterMedicinesToDb, loadMasterMedicinesFromDb } from '@/features/sync/mirror';

export function MasterCatalogPanel() {
  const [rows, setRows] = useState<MasterMedicineRow[]>([]);
  const [search, setSearch] = useState('');
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  // Add / quick-edit form
  const [brandName, setBrandName] = useState('');
  const [genericSalt, setGenericSalt] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [packSize, setPackSize] = useState('10x10');
  const [referenceMrp, setReferenceMrp] = useState('');
  const [tradePrice, setTradePrice] = useState('');
  const [csvProgress, setCsvProgress] = useState<string | null>(null);

  const loadRows = (q = '') => {
    startTransition(async () => {
      const res = await listMasterMedicinesAction(q, 50);
      if (res.migrationMissing) {
        setMigrationMissing(true);
        setRows([]);
        return;
      }
      if (!res.ok) {
        const cached = await loadMasterMedicinesFromDb();
        if (cached.length > 0) setRows(cached);
        setNotice({ type: 'error', text: res.error ?? 'Could not load master catalog.' });
        return;
      }
      setMigrationMissing(false);
      const list = res.rows ?? [];
      setRows(list);
      void cacheMasterMedicinesToDb(list);
    });
  };

  useEffect(() => {
    loadRows('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddOrUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandName.trim()) return;
    startTransition(async () => {
      const res = await upsertMasterMedicineAction({
        brand_name: brandName,
        generic_salt: genericSalt,
        manufacturer: manufacturer || 'Unknown',
        dosage_form: 'Tablet',
        pack_size: packSize || '10x10',
        barcode: null,
        reference_mrp: Number(referenceMrp) || 0,
        trade_price: Number(tradePrice) || 0,
        gst_rate: 0,
        schedule_type: 'STANDARD',
      });
      if (!res.ok) {
        if (res.migrationMissing) setMigrationMissing(true);
        setNotice({ type: 'error', text: res.error ?? 'Failed to save master medicine.' });
        return;
      }
      setBrandName('');
      setGenericSalt('');
      setManufacturer('');
      setReferenceMrp('');
      setTradePrice('');
      setNotice({ type: 'success', text: `Saved "${res.row?.brand_name}" to Global Master Catalog.` });
      loadRows(search);
    });
  };

  const handleBulkCsvFile = async (file: File) => {
    const text = await file.text();
    const { rows: parsed, skipped } = parseMasterMedicineCsv(text);
    if (parsed.length === 0) {
      setNotice({ type: 'error', text: 'No valid rows found in CSV file.' });
      return;
    }

    const chunks = chunkRows(parsed, 500);
    let importedTotal = 0;

    for (let i = 0; i < chunks.length; i += 1) {
      setCsvProgress(`Importing chunk ${i + 1} / ${chunks.length} (${importedTotal} / ${parsed.length} rows)...`);
      const res = await bulkImportMasterMedicinesChunkAction(chunks[i]);
      if (!res.ok) {
        if (res.migrationMissing) setMigrationMissing(true);
        setCsvProgress(null);
        setNotice({
          type: 'error',
          text: `Stopped at chunk ${i + 1}/${chunks.length}: ${res.error ?? 'Import error.'}`,
        });
        return;
      }
      importedTotal += res.imported ?? 0;
    }

    setCsvProgress(null);
    setNotice({
      type: 'success',
      text: `Imported ${importedTotal} master medicine row(s) (${skipped} skipped).`,
    });
    loadRows(search);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([MASTER_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'drap-master-medicines-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-[#D5E2E6] bg-white p-4 shadow-[0_1px_2px_rgba(15,43,51,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E2F4F6] text-[#095A66]">
            <Database className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0F2B33]">Global Master Catalog (Tier 1)</h2>
            <p className="text-[11px] text-[#527079]">
              Update reference MRP once centrally and let opted-in pharmacies sync retail prices without overwriting purchase cost or historical invoices.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs font-semibold text-[#14313A] hover:bg-[#E2F4F6]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            CSV Template
          </button>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#0E7C86] px-2.5 text-xs font-semibold text-white hover:bg-[#095A66]">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Bulk CSV Import
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleBulkCsvFile(file);
                e.currentTarget.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {migrationMissing && (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <strong>Migration 007 pending:</strong> Run{' '}
            <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
              supabase/migrations/007_tier1_master_catalog.sql
            </code>{' '}
            in the Supabase SQL Editor to activate the shared <code className="font-mono">master_medicines</code> table and auto-sync MRP columns.
          </div>
        </div>
      )}

      {csvProgress && (
        <div className="flex items-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {csvProgress}
        </div>
      )}

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium ${
            notice.type === 'error'
              ? 'border-red-300 bg-red-50 text-red-700'
              : notice.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-sky-200 bg-sky-50 text-sky-800'
          }`}
        >
          {notice.type === 'error' ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Search + Quick Add Form */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadRows(search);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#78929A]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand, generic salt, manufacturer, barcode..."
              className="h-8 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] pl-8 pr-2 text-xs outline-none focus:border-[#0E7C86] focus:bg-white"
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="h-8 rounded bg-[#095A66] px-3 text-xs font-semibold text-white hover:bg-[#0E7C86] disabled:opacity-60"
          >
            Search
          </button>
        </form>

        <form onSubmit={handleAddOrUpdate} className="grid grid-cols-2 gap-1.5 sm:grid-cols-6">
          <input
            type="text"
            required
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="Brand *"
            className="col-span-2 h-8 rounded border border-[#CBD9DE] px-2 text-xs"
          />
          <input
            type="text"
            value={genericSalt}
            onChange={(e) => setGenericSalt(e.target.value)}
            placeholder="Generic salt"
            className="col-span-2 h-8 rounded border border-[#CBD9DE] px-2 text-xs sm:col-span-1"
          />
          <input
            type="text"
            value={packSize}
            onChange={(e) => setPackSize(e.target.value)}
            placeholder="Pack"
            className="h-8 rounded border border-[#CBD9DE] px-2 text-xs"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={referenceMrp}
            onChange={(e) => setReferenceMrp(e.target.value)}
            placeholder="MRP"
            className="h-8 rounded border border-[#CBD9DE] px-2 text-xs"
          />
          <button
            type="submit"
            disabled={isPending}
            className="h-8 rounded bg-[#0D9488] px-2.5 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-60"
          >
            Add
          </button>
        </form>
      </div>

      {/* Results table */}
      <div className="overflow-x-auto rounded-md border border-[#E6EEF1]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
            <tr>
              <th className="px-3 py-2">Brand</th>
              <th className="px-3 py-2">Generic Salt</th>
              <th className="px-3 py-2">Manufacturer</th>
              <th className="px-3 py-2">Pack</th>
              <th className="px-3 py-2 text-right">Ref MRP</th>
              <th className="px-3 py-2 text-right">Trade Price</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-[#527079]">
                  {migrationMissing
                    ? 'Waiting for migration 007_tier1_master_catalog.sql.'
                    : 'No master medicines found yet. Add one or import a DRAP CSV file.'}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-t border-[#EDF3F5] hover:bg-[#F8FBFC]">
                  <td className="px-3 py-2 font-semibold text-[#0F2B33]">{r.brand_name}</td>
                  <td className="px-3 py-2 text-[#527079]">{r.generic_salt || '—'}</td>
                  <td className="px-3 py-2 text-[#527079]">{r.manufacturer}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{r.pack_size}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    Rs. {Number(r.reference_mrp).toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#527079]">
                    Rs. {Number(r.trade_price).toFixed(2)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
