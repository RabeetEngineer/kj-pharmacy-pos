'use client';

import Dexie, { type Table } from 'dexie';
import type { BatchRow, MedicineRow } from '@/features/inventory';
import type { PendingSaleRecord } from './queue';

export interface CachedSaltRow {
  id: string;
  pharmacy_id: string;
  name: string;
  strength: string | null;
}

class KjPharmacyOfflineDb extends Dexie {
  catalog_medicines!: Table<Omit<MedicineRow, 'batches' | 'generic_salts'>, string>;
  catalog_salts!: Table<CachedSaltRow, string>;
  catalog_batches!: Table<BatchRow, string>;
  pending_sales!: Table<PendingSaleRecord, string>;

  constructor() {
    super('kj_pharmacy_pos_offline_v1');
    this.version(1).stores({
      catalog_medicines: 'id, pharmacy_id, brand_name, barcode',
      catalog_salts: 'id, pharmacy_id, name',
      catalog_batches: 'id, pharmacy_id, medicine_id, batch_number, expiry_date',
      pending_sales: 'clientTxId, pharmacyId, status, createdAt',
    });
  }
}

let dbInstance: KjPharmacyOfflineDb | null = null;

export function getOfflineDb(): KjPharmacyOfflineDb | null {
  if (typeof window === 'undefined') return null;
  if (!dbInstance) {
    dbInstance = new KjPharmacyOfflineDb();
  }
  return dbInstance;
}
