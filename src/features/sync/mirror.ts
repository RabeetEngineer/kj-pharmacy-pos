import type { BatchRow, MedicineRow } from '@/features/inventory';
import type { PendingSaleRecord } from './queue';
import {
  getOfflineDb,
  type CachedCustomerRow,
  type CachedDemandRow,
  type CachedMasterMedicineRow,
  type CachedRecentBillRow,
  type CachedSupplierRow,
  type PendingMutationKind,
  type PendingMutationRecord,
} from './db';

/**
 * Pure helper: subtracts unsynced pending sale quantities (or adds back returns)
 * from displayed batch stock so /pos and /inventory always reflect live remaining stock.
 */
export function applyPendingSalesToMedicines(
  medicines: MedicineRow[],
  pendingSales: PendingSaleRecord[],
): MedicineRow[] {
  const unsynced = pendingSales.filter((s) => s.status !== 'SYNCED');
  if (unsynced.length === 0) return medicines;

  const deltaByBatch = new Map<string, number>();
  for (const sale of unsynced) {
    for (const item of sale.payload.items) {
      const sign = sale.payload.billType === 'RETURN' ? 1 : -1;
      deltaByBatch.set(item.batchId, (deltaByBatch.get(item.batchId) ?? 0) + sign * item.qtyBaseUnits);
    }
  }

  if (deltaByBatch.size === 0) return medicines;

  return medicines.map((m) => ({
    ...m,
    batches: m.batches.map((b) => {
      const delta = deltaByBatch.get(b.id);
      if (!delta) return b;
      return {
        ...b,
        qty_base_units: Math.max(0, b.qty_base_units + delta),
      };
    }),
  }));
}

export async function loadCatalogFromDb(pharmacyId?: string): Promise<MedicineRow[]> {
  const db = getOfflineDb();
  if (!db) return [];

  const [meds, salts, batches] = await Promise.all([
    pharmacyId
      ? db.catalog_medicines.where('pharmacy_id').equals(pharmacyId).toArray()
      : db.catalog_medicines.toArray(),
    db.catalog_salts.toArray(),
    db.catalog_batches.toArray(),
  ]);

  const saltMap = new Map(salts.map((s) => [s.id, s]));
  const batchesByMed = new Map<string, BatchRow[]>();
  for (const b of batches) {
    const arr = batchesByMed.get(b.medicine_id) ?? [];
    arr.push(b);
    batchesByMed.set(b.medicine_id, arr);
  }

  return meds.map((m) => ({
    ...m,
    generic_salts: m.salt_id ? (saltMap.get(m.salt_id) ?? null) : null,
    batches: batchesByMed.get(m.id) ?? [],
  }));
}

export async function cacheCustomersToDb(rows: CachedCustomerRow[]): Promise<void> {
  const db = getOfflineDb();
  if (!db || rows.length === 0) return;
  await db.customers.bulkPut(rows);
}

export async function loadCustomersFromDb(): Promise<CachedCustomerRow[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.customers.orderBy('name').toArray();
}

export async function cacheSuppliersToDb(rows: CachedSupplierRow[]): Promise<void> {
  const db = getOfflineDb();
  if (!db || rows.length === 0) return;
  await db.suppliers.bulkPut(rows);
}

export async function loadSuppliersFromDb(): Promise<CachedSupplierRow[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.suppliers.orderBy('name').toArray();
}

export async function cacheRecentBillsToDb(rows: CachedRecentBillRow[]): Promise<void> {
  const db = getOfflineDb();
  if (!db || rows.length === 0) return;
  await db.recent_bills.bulkPut(rows);
}

export async function loadRecentBillsFromDb(): Promise<CachedRecentBillRow[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.recent_bills.orderBy('created_at').reverse().toArray();
}

export async function cacheDemandBookToDb(rows: CachedDemandRow[]): Promise<void> {
  const db = getOfflineDb();
  if (!db || rows.length === 0) return;
  await db.demand_book.bulkPut(rows);
}

export async function loadDemandBookFromDb(): Promise<CachedDemandRow[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.demand_book.orderBy('created_at').reverse().toArray();
}

export async function cacheMasterMedicinesToDb(rows: CachedMasterMedicineRow[]): Promise<void> {
  const db = getOfflineDb();
  if (!db || rows.length === 0) return;
  await db.master_medicines_cache.bulkPut(rows);
}

export async function loadMasterMedicinesFromDb(): Promise<CachedMasterMedicineRow[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.master_medicines_cache.orderBy('brand_name').toArray();
}

export async function queuePendingMutation(params: {
  clientMutationId: string;
  kind: PendingMutationKind;
  pharmacyId: string;
  label: string;
  payload: Record<string, unknown>;
}): Promise<PendingMutationRecord | null> {
  const db = getOfflineDb();
  if (!db) return null;

  const record: PendingMutationRecord = {
    ...params,
    status: 'PENDING',
    attempts: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  };
  await db.pending_mutations.put(record);
  return record;
}

export async function listPendingMutations(): Promise<PendingMutationRecord[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.pending_mutations.orderBy('createdAt').reverse().toArray();
}

export async function replayPendingMutations(handlers: {
  onKhataPayment: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
  onDemandAdd: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
}): Promise<{ synced: number; failed: number; records: PendingMutationRecord[] }> {
  const db = getOfflineDb();
  if (!db) return { synced: 0, failed: 0, records: [] };

  const candidates = await db.pending_mutations
    .where('status')
    .anyOf(['PENDING', 'FAILED'])
    .sortBy('createdAt');

  let synced = 0;
  let failed = 0;

  for (const current of candidates) {
    const syncing: PendingMutationRecord = {
      ...current,
      status: 'SYNCING',
      attempts: current.attempts + 1,
    };
    await db.pending_mutations.put(syncing);

    try {
      const res =
        current.kind === 'KHATA_PAYMENT'
          ? await handlers.onKhataPayment(current.payload)
          : await handlers.onDemandAdd(current.payload);

      if (res.ok) {
        await db.pending_mutations.put({
          ...syncing,
          status: 'SYNCED',
          lastError: null,
        });
        synced += 1;
      } else {
        await db.pending_mutations.put({
          ...syncing,
          status: 'FAILED',
          lastError: res.error ?? 'Mutation sync failed',
        });
        failed += 1;
      }
    } catch (err) {
      await db.pending_mutations.put({
        ...syncing,
        status: 'FAILED',
        lastError: err instanceof Error ? err.message : 'Network error',
      });
      failed += 1;
    }
  }

  return { synced, failed, records: await listPendingMutations() };
}
