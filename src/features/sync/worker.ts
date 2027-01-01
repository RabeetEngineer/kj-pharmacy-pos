'use client';

import type { MedicineRow } from '@/features/inventory';
import { completeSaleAction, type CompleteSalePayload } from '@/features/pos/actions';
import { getOfflineDb } from './db';
import { transitionPendingSale, type PendingSaleRecord } from './queue';

/**
 * Mirrors the loaded online catalog into IndexedDB so /pos keeps billing offline.
 */
export async function cacheCatalogToIndexedDb(medicines: MedicineRow[]): Promise<void> {
  const db = getOfflineDb();
  if (!db || medicines.length === 0) return;

  const medRecords = medicines.map(({ batches: _b, generic_salts: _s, ...rest }) => rest);
  const batchRecords = medicines.flatMap((m) => m.batches);
  const saltMap = new Map<string, { id: string; pharmacy_id: string; name: string; strength: string | null }>();

  for (const m of medicines) {
    if (m.generic_salts) {
      saltMap.set(m.generic_salts.id, {
        id: m.generic_salts.id,
        pharmacy_id: m.pharmacy_id,
        name: m.generic_salts.name,
        strength: m.generic_salts.strength,
      });
    }
  }

  await db.transaction('rw', db.catalog_medicines, db.catalog_salts, db.catalog_batches, async () => {
    await db.catalog_medicines.bulkPut(medRecords);
    if (saltMap.size > 0) await db.catalog_salts.bulkPut(Array.from(saltMap.values()));
    if (batchRecords.length > 0) await db.catalog_batches.bulkPut(batchRecords);
  });
}

/**
 * Queues an offline sale in IndexedDB and decrements the local cached batch qty.
 */
export async function queueOfflineSale(params: {
  pharmacyId: string;
  netPayablePaisa: number;
  payload: CompleteSalePayload;
  invoicePreview?: string;
}): Promise<PendingSaleRecord | null> {
  const db = getOfflineDb();
  if (!db) return null;

  const record: PendingSaleRecord = {
    clientTxId: params.payload.clientTxId,
    pharmacyId: params.pharmacyId,
    invoicePreview:
      params.invoicePreview ??
      `OFF-${params.payload.counterCode}-${params.payload.clientTxId.slice(0, 4).toUpperCase()}`,
    netPayablePaisa: params.netPayablePaisa,
    payload: params.payload,
    status: 'PENDING',
    attempts: 0,
    lastError: null,
    syncedInvoiceNumber: null,
    createdAt: new Date().toISOString(),
  };

  await db.transaction('rw', db.pending_sales, db.catalog_batches, async () => {
    await db.pending_sales.put(record);
    for (const item of params.payload.items) {
      const existing = await db.catalog_batches.get(item.batchId);
      if (existing) {
        const delta = params.payload.billType === 'RETURN' ? item.qtyBaseUnits : -item.qtyBaseUnits;
        await db.catalog_batches.update(item.batchId, {
          qty_base_units: Math.max(0, existing.qty_base_units + delta),
        });
      }
    }
  });

  return record;
}

export async function listPendingSales(): Promise<PendingSaleRecord[]> {
  const db = getOfflineDb();
  if (!db) return [];
  return db.pending_sales.orderBy('createdAt').reverse().toArray();
}

export async function removeSyncedSale(clientTxId: string): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  await db.pending_sales.delete(clientTxId);
}

let activeReplayPromise: Promise<{
  synced: number;
  failed: number;
  records: PendingSaleRecord[];
}> | null = null;
let replayDirty = false;

/**
 * Sequentially replays PENDING/FAILED sales through complete_pharmacy_sale RPC
 * using client_tx_id idempotency. Single-flight safe: concurrent callers share
 * the active pass, and any newly enqueued bills trigger an immediate follow-up pass.
 */
export async function replayPendingSales(): Promise<{
  synced: number;
  failed: number;
  records: PendingSaleRecord[];
}> {
  if (activeReplayPromise) {
    replayDirty = true;
    return activeReplayPromise;
  }

  activeReplayPromise = (async () => {
    const db = getOfflineDb();
    if (!db) return { synced: 0, failed: 0, records: [] };

    let synced = 0;
    let failed = 0;

    do {
      replayDirty = false;
      const candidates = await db.pending_sales
        .where('status')
        .anyOf(['PENDING', 'FAILED'])
        .sortBy('createdAt');

      for (const current of candidates) {
        const syncing = transitionPendingSale(current, { type: 'SYNCING' });
        await db.pending_sales.put(syncing);

        try {
          const res = await completeSaleAction(syncing.payload);
          if (res.ok) {
            const done = transitionPendingSale(syncing, {
              type: 'SYNCED',
              invoiceNumber: res.invoiceNumber ?? syncing.invoicePreview,
            });
            await db.pending_sales.put(done);
            synced += 1;
          } else {
            const errRec = transitionPendingSale(syncing, {
              type: 'FAILED',
              error: res.error ?? 'Sync failed',
            });
            await db.pending_sales.put(errRec);
            failed += 1;
          }
        } catch (err) {
          const errRec = transitionPendingSale(syncing, {
            type: 'FAILED',
            error: err instanceof Error ? err.message : 'Network error during sync',
          });
          await db.pending_sales.put(errRec);
          failed += 1;
        }
      }
    } while (replayDirty);

    const records = await listPendingSales();
    return { synced, failed, records };
  })();

  try {
    return await activeReplayPromise;
  } finally {
    activeReplayPromise = null;
  }
}
