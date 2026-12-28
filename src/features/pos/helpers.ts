import { toPaisa, type Paisa } from '@/lib/money';
import { pickFefoBatches, toBaseUnits, type BatchCandidate, type UnitConfig, type UnitLevel } from '@/lib/units';

export interface QuickEntryParsed {
  qty: number;
  query: string;
}

/**
 * Parses POS quick-quantity prefix like "5*panadol" -> { qty: 5, query: "panadol" }.
 * Falls back to qty: 1 for normal text or barcode input.
 */
export function parseQuickEntry(raw: string): QuickEntryParsed {
  const trimmed = raw.trim();
  const match = /^(\d+)\s*\*\s*(.+)$/.exec(trimmed);
  if (!match) {
    return { qty: 1, query: trimmed };
  }
  const qty = Number(match[1]);
  const query = (match[2] ?? '').trim();
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    return { qty: 1, query: trimmed };
  }
  return { qty, query };
}

/**
 * Converts a per-base-unit price (paisa) into a Box / Strip / Base price (integer paisa).
 */
export function calcUnitRatePaisa(
  baseUnitPricePaisa: Paisa,
  level: UnitLevel,
  config: Pick<UnitConfig, 'unitsPerStrip' | 'stripsPerBox'>,
): Paisa {
  const multiplier = toBaseUnits(1, level, config);
  return baseUnitPricePaisa * multiplier;
}

/**
 * Returns the next unit level when pressing Tab on an active POS row.
 */
export function cycleUnitLevel(current: UnitLevel): UnitLevel {
  if (current === 'base') return 'strip';
  if (current === 'strip') return 'box';
  return 'base';
}

/**
 * Detects whether a line is being sold below the batch's purchase cost.
 */
export function isBelowCostOverride(
  unitPricePerBasePaisa: Paisa,
  costPricePerBasePaisa: Paisa,
): boolean {
  return unitPricePerBasePaisa < costPricePerBasePaisa;
}

/**
 * Pure idempotency guard helper to prevent duplicate client_tx_id submissions.
 */
export function isDuplicateClientTxId(existingTxIds: Set<string>, candidateTxId: string): boolean {
  return existingTxIds.has(candidateTxId);
}

/**
 * Splits a requested base-unit quantity across valid FEFO batches (blocking expired & blocked).
 */
export function splitCartFefoLines(
  batches: Array<{
    id: string;
    batch_number: string;
    expiry_date: string;
    qty_base_units: number;
    purchase_price: number | string;
    retail_price: number | string;
    is_blocked: boolean;
  }>,
  requestedBaseUnits: number,
  referenceDate: string,
) {
  const candidates: BatchCandidate[] = batches.map((b) => ({
    id: b.id,
    batchNumber: b.batch_number,
    expiryDate: b.expiry_date,
    qtyBaseUnits: b.qty_base_units,
    purchasePricePaisa: toPaisa(b.purchase_price),
    retailPricePaisa: toPaisa(b.retail_price),
    isBlocked: b.is_blocked,
  }));

  return pickFefoBatches(candidates, requestedBaseUnits, referenceDate, 30);
}

export interface PosCartItemSnapshot {
  rowId: string;
  medicineId: string;
  batchId: string;
  code: string;
  medicineName: string;
  saltId: string | null;
  saltFormula: string;
  company: string;
  rxType: 'Rx' | 'OTC';
  rack: string;
  batchNumber: string;
  expiryDate: string;
  unitLevel: UnitLevel;
  qty: number;
  discountPercent: number;
  taxPercent: number;
  baseRetailPricePaisa: Paisa;
  baseCostPricePaisa: Paisa;
  unitConfig: UnitConfig;
}

export interface HeldBillRecord {
  id: string;
  heldAt: string;
  customerName: string;
  mobileNumber: string;
  prescriberName: string;
  paymentMode: 'CASH' | 'CARD' | 'UDHAAR';
  billType: 'SALE' | 'RETURN';
  items: PosCartItemSnapshot[];
  netPayablePaisa: Paisa;
}

export interface DemandBookEntry {
  id: string;
  medicineName: string;
  note: string;
  requestedQty: number;
  createdAt: string;
}

const HELD_BILLS_KEY = 'kj_pharmacy_pos_held_bills_v1';
const DEMAND_BOOK_KEY = 'kj_pharmacy_pos_demand_book_v1';

export function loadHeldBills(): HeldBillRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HELD_BILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HeldBillRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveHeldBills(bills: HeldBillRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HELD_BILLS_KEY, JSON.stringify(bills));
  } catch {
    // Ignore storage quota issues
  }
}

export function addHeldBill(list: HeldBillRecord[], bill: HeldBillRecord): HeldBillRecord[] {
  return [bill, ...list];
}

export function removeHeldBill(list: HeldBillRecord[], id: string): HeldBillRecord[] {
  return list.filter((b) => b.id !== id);
}

export function loadDemandBook(): DemandBookEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMAND_BOOK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DemandBookEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveDemandBook(entries: DemandBookEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMAND_BOOK_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota issues
  }
}

export function addDemandEntry(
  list: DemandBookEntry[],
  entry: DemandBookEntry,
): DemandBookEntry[] {
  return [entry, ...list];
}

export function removeDemandEntry(list: DemandBookEntry[], id: string): DemandBookEntry[] {
  return list.filter((item) => item.id !== id);
}

/**
 * Generates a fresh UUIDv4 for client_tx_id idempotency.
 */
export function generateClientTxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Extracts structured error metadata from Postgres RPC exceptions like:
 * "INSUFFICIENT_STOCK:<medicine_id>:<batch_number>:<available>"
 */
export function parseRpcConflictError(message: string): {
  code: 'INSUFFICIENT_STOCK' | 'BATCH_BLOCKED' | 'BATCH_EXPIRED' | 'OTHER';
  medicineId?: string;
  batchNumber?: string;
  availableQty?: number;
  friendlyMessage: string;
} {
  if (message.includes('INSUFFICIENT_STOCK:')) {
    const [medId, batchNumber, avail] = message.split('INSUFFICIENT_STOCK:')[1]?.split(':') ?? [];
    const cleanAvail = Number(avail);
    return {
      code: 'INSUFFICIENT_STOCK',
      medicineId: medId,
      batchNumber,
      availableQty: Number.isFinite(cleanAvail) ? cleanAvail : undefined,
      friendlyMessage: `Insufficient stock in batch ${batchNumber ?? ''}${Number.isFinite(cleanAvail) ? ` (only ${cleanAvail} base unit(s) left)` : ''}. Stock refreshed.`,
    };
  }
  if (message.includes('BATCH_BLOCKED:')) {
    const [medId, batchNumber] = message.split('BATCH_BLOCKED:')[1]?.split(':') ?? [];
    return {
      code: 'BATCH_BLOCKED',
      medicineId: medId,
      batchNumber,
      friendlyMessage: `Batch ${batchNumber ?? ''} is blocked and cannot be sold. Stock refreshed.`,
    };
  }
  if (message.includes('BATCH_CRITICAL_EXPIRY:')) {
    const [medId, batchNumber] = message.split('BATCH_CRITICAL_EXPIRY:')[1]?.split(':') ?? [];
    return {
      code: 'BATCH_EXPIRED',
      medicineId: medId,
      batchNumber,
      friendlyMessage: `Batch ${batchNumber ?? ''} is within 30 days of expiry and blocked from sale.`,
    };
  }
  if (message.includes('BATCH_EXPIRED:')) {
    const [medId, batchNumber] = message.split('BATCH_EXPIRED:')[1]?.split(':') ?? [];
    return {
      code: 'BATCH_EXPIRED',
      medicineId: medId,
      batchNumber,
      friendlyMessage: `Batch ${batchNumber ?? ''} is expired and blocked from sale. Stock refreshed.`,
    };
  }
  return {
    code: 'OTHER',
    friendlyMessage: message,
  };
}
