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

export interface CachedCustomerRow {
  id: string;
  pharmacy_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  credit_limit: number;
  current_balance: number;
  is_active: boolean;
}

export interface CachedSupplierRow {
  id: string;
  pharmacy_id: string;
  name: string;
  company: string | null;
  phone: string | null;
  current_payable: number;
  is_active: boolean;
}

export interface CachedRecentBillRow {
  id: string;
  invoice_number: string;
  bill_type: string;
  payment_mode: string;
  customer_name: string;
  net_payable: number;
  created_at: string;
}

export interface CachedDemandRow {
  id: string;
  medicine_name: string;
  note: string;
  requested_qty: number;
  created_at: string;
}

export interface CachedMasterMedicineRow {
  id: string;
  brand_name: string;
  generic_salt: string;
  manufacturer: string;
  dosage_form: string;
  pack_size: string;
  barcode: string | null;
  reference_mrp: number;
  trade_price: number;
  gst_rate: number;
  schedule_type: string;
  updated_at: string;
}

export type PendingMutationKind = 'KHATA_PAYMENT' | 'DEMAND_ADD';

export interface PendingMutationRecord {
  clientMutationId: string;
  kind: PendingMutationKind;
  pharmacyId: string;
  label: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED';
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

class KjPharmacyOfflineDb extends Dexie {
  catalog_medicines!: Table<Omit<MedicineRow, 'batches' | 'generic_salts'>, string>;
  catalog_salts!: Table<CachedSaltRow, string>;
  catalog_batches!: Table<BatchRow, string>;
  pending_sales!: Table<PendingSaleRecord, string>;
  customers!: Table<CachedCustomerRow, string>;
  suppliers!: Table<CachedSupplierRow, string>;
  recent_bills!: Table<CachedRecentBillRow, string>;
  demand_book!: Table<CachedDemandRow, string>;
  master_medicines_cache!: Table<CachedMasterMedicineRow, string>;
  pending_mutations!: Table<PendingMutationRecord, string>;

  constructor() {
    super('kj_pharmacy_pos_offline_v1');
    this.version(1).stores({
      catalog_medicines: 'id, pharmacy_id, brand_name, barcode',
      catalog_salts: 'id, pharmacy_id, name',
      catalog_batches: 'id, pharmacy_id, medicine_id, batch_number, expiry_date',
      pending_sales: 'clientTxId, pharmacyId, status, createdAt',
    });
    // Additive v2 upgrade — preserves all existing v1 pending_sales without wiping!
    this.version(2).stores({
      catalog_medicines: 'id, pharmacy_id, brand_name, barcode',
      catalog_salts: 'id, pharmacy_id, name',
      catalog_batches: 'id, pharmacy_id, medicine_id, batch_number, expiry_date',
      pending_sales: 'clientTxId, pharmacyId, status, createdAt',
      customers: 'id, pharmacy_id, name',
      suppliers: 'id, pharmacy_id, name',
      recent_bills: 'id, invoice_number, created_at',
      demand_book: 'id, medicine_name, created_at',
      master_medicines_cache: 'id, brand_name, generic_salt, barcode',
      pending_mutations: 'clientMutationId, kind, pharmacyId, status, createdAt',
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
