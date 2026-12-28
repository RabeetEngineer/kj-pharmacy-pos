/**
 * Pharmacy unit conversion & FEFO batch selection helpers.
 * All stock quantities are strictly INTEGER base_units (single tablet/capsule/ml/bottle).
 */

export type UnitLevel = 'box' | 'strip' | 'base';

export interface UnitConfig {
  packUnit: string;
  stripUnit: string;
  baseUnit: string;
  unitsPerStrip: number;
  stripsPerBox: number;
}

export interface StockBreakdown {
  boxes: number;
  strips: number;
  baseUnits: number;
  totalBaseUnits: number;
}

export interface BatchCandidate {
  id: string;
  batchNumber: string;
  /** ISO date string YYYY-MM-DD */
  expiryDate: string;
  qtyBaseUnits: number;
  purchasePricePaisa: number;
  retailPricePaisa: number;
  isBlocked?: boolean;
}

export interface FefoAllocation {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  allocatedBaseUnits: number;
  remainingBatchBaseUnits: number;
  unitPricePaisa: number;
  costPriceSnapshotPaisa: number;
}

export interface FefoResult {
  allocations: FefoAllocation[];
  fulfilledBaseUnits: number;
  shortageBaseUnits: number;
  skippedExpiredBatchIds: string[];
}

function assertPositiveInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive integer (received ${value})`);
  }
}

function assertNonNegativeInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer (received ${value})`);
  }
}

/**
 * Converts a quantity expressed in box, strip, or base unit into integer base units.
 */
export function toBaseUnits(
  qty: number,
  level: UnitLevel,
  config: Pick<UnitConfig, 'unitsPerStrip' | 'stripsPerBox'>,
): number {
  assertNonNegativeInt(qty, 'qty');
  assertPositiveInt(config.unitsPerStrip, 'unitsPerStrip');
  assertPositiveInt(config.stripsPerBox, 'stripsPerBox');

  if (level === 'base') return qty;
  if (level === 'strip') return qty * config.unitsPerStrip;
  return qty * config.stripsPerBox * config.unitsPerStrip;
}

/**
 * Decomposes an integer base-unit count into Boxes, Strips, and remaining Base Units.
 */
export function breakdownBaseUnits(
  totalBaseUnits: number,
  config: Pick<UnitConfig, 'unitsPerStrip' | 'stripsPerBox'>,
): StockBreakdown {
  assertNonNegativeInt(totalBaseUnits, 'totalBaseUnits');
  assertPositiveInt(config.unitsPerStrip, 'unitsPerStrip');
  assertPositiveInt(config.stripsPerBox, 'stripsPerBox');

  const unitsPerBox = config.unitsPerStrip * config.stripsPerBox;
  const boxes = Math.floor(totalBaseUnits / unitsPerBox);
  const afterBoxes = totalBaseUnits % unitsPerBox;
  const strips = Math.floor(afterBoxes / config.unitsPerStrip);
  const baseUnits = afterBoxes % config.unitsPerStrip;

  return { boxes, strips, baseUnits, totalBaseUnits };
}

/**
 * Formats integer base units into a concise display string, e.g. "2 Box · 3 Strip · 4 Tab".
 */
export function formatStockBreakdown(totalBaseUnits: number, config: UnitConfig): string {
  const { boxes, strips, baseUnits } = breakdownBaseUnits(totalBaseUnits, config);
  const parts: string[] = [];
  if (boxes > 0) parts.push(`${boxes} ${config.packUnit}`);
  if (strips > 0) parts.push(`${strips} ${config.stripUnit}`);
  if (baseUnits > 0 || parts.length === 0) parts.push(`${baseUnits} ${config.baseUnit}`);
  return parts.join(' · ');
}

/**
 * Returns true if the given ISO expiry date (YYYY-MM-DD) is strictly before referenceDate (YYYY-MM-DD).
 * Expired batches must never be sold.
 */
export function isBatchExpired(expiryDate: string, referenceDate: string): boolean {
  return expiryDate.slice(0, 10) < referenceDate.slice(0, 10);
}

/**
 * Returns true if a batch is blocked from sale:
 * - manually blocked (isBlocked === true)
 * - expired (expiryDate < referenceDate)
 * - critical near-expiry (<= minDaysToExpiry remaining, default 30d matching red Blocked badge)
 */
export function isBatchBlockedForSale(
  expiryDate: string,
  referenceDate: string,
  isBlocked = false,
  minDaysToExpiry = 30,
): boolean {
  if (isBlocked) return true;
  const exp = new Date(`${expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceDate.slice(0, 10)}T00:00:00Z`).getTime();
  const days = Math.floor((exp - ref) / (1000 * 60 * 60 * 24));
  return days <= minDaysToExpiry;
}

/**
 * Selects batches using FEFO (First Expired, First Out) while strictly blocking:
 * - expired batches (expiryDate < referenceDate)
 * - critical near-expiry batches when minDaysToExpiry > 0 (e.g. 30d for POS)
 * - explicitly blocked batches (isBlocked === true)
 * - empty batches (qtyBaseUnits <= 0)
 */
export function pickFefoBatches(
  batches: BatchCandidate[],
  requestedBaseUnits: number,
  referenceDate: string,
  minDaysToExpiry = 0,
): FefoResult {
  assertNonNegativeInt(requestedBaseUnits, 'requestedBaseUnits');

  const skippedExpiredBatchIds: string[] = [];
  const eligible: BatchCandidate[] = [];

  for (const batch of batches) {
    assertNonNegativeInt(batch.qtyBaseUnits, `qtyBaseUnits for batch ${batch.batchNumber}`);
    if (
      isBatchExpired(batch.expiryDate, referenceDate) ||
      (minDaysToExpiry > 0 &&
        isBatchBlockedForSale(batch.expiryDate, referenceDate, false, minDaysToExpiry))
    ) {
      skippedExpiredBatchIds.push(batch.id);
      continue;
    }
    if (batch.isBlocked || batch.qtyBaseUnits === 0) {
      continue;
    }
    eligible.push(batch);
  }

  // Sort earliest expiry first; tie-break by batchNumber for determinism.
  eligible.sort((a, b) => {
    const dateCmp = a.expiryDate.slice(0, 10).localeCompare(b.expiryDate.slice(0, 10));
    if (dateCmp !== 0) return dateCmp;
    return a.batchNumber.localeCompare(b.batchNumber);
  });

  const allocations: FefoAllocation[] = [];
  let remainingNeed = requestedBaseUnits;

  for (const batch of eligible) {
    if (remainingNeed === 0) break;
    const take = Math.min(batch.qtyBaseUnits, remainingNeed);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      allocatedBaseUnits: take,
      remainingBatchBaseUnits: batch.qtyBaseUnits - take,
      unitPricePaisa: batch.retailPricePaisa,
      costPriceSnapshotPaisa: batch.purchasePricePaisa,
    });
    remainingNeed -= take;
  }

  return {
    allocations,
    fulfilledBaseUnits: requestedBaseUnits - remainingNeed,
    shortageBaseUnits: remainingNeed,
    skippedExpiredBatchIds,
  };
}
