import { calcGross, type Paisa } from '@/lib/money';
import { toBaseUnits, type UnitConfig, type UnitLevel } from '@/lib/units';

/**
 * Inventory feature module (Phase 2: Live salts, medicines, batches, FEFO & valuation).
 *
 * Expiry classification thresholds (v2.5 Design Lock):
 * - safe:    > 90 days (green pill)
 * - near:    31–90 days (amber pill)
 * - critical: 0–30 days (red pill)
 * - expired: < 0 days (red pill + Blocked flag)
 */
export type ExpiryStatus = 'safe' | 'near' | 'critical' | 'expired';

export function getDaysToExpiry(expiryDate: string, referenceDate: string): number {
  const exp = new Date(`${expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceDate.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.floor((exp - ref) / (1000 * 60 * 60 * 24));
}

export function getExpiryStatus(expiryDate: string, referenceDate: string): ExpiryStatus {
  const days = getDaysToExpiry(expiryDate, referenceDate);
  if (days < 0) return 'expired';
  if (days <= 30) return 'critical';
  if (days <= 90) return 'near';
  return 'safe';
}

export interface StockInConversionResult {
  qtyBaseUnits: number;
  unitLevel: UnitLevel;
  enteredQty: number;
}

/**
 * Converts a stock-in quantity entered in Boxes, Strips, or Base Units into integer base_units.
 */
export function convertStockInQty(
  enteredQty: number,
  unitLevel: UnitLevel,
  config: Pick<UnitConfig, 'unitsPerStrip' | 'stripsPerBox'>,
): StockInConversionResult {
  if (!Number.isSafeInteger(enteredQty) || enteredQty <= 0) {
    throw new RangeError(`Stock-in quantity must be a positive integer (received ${enteredQty})`);
  }
  const qtyBaseUnits = toBaseUnits(enteredQty, unitLevel, config);
  return { qtyBaseUnits, unitLevel, enteredQty };
}

export interface BatchValuationInput {
  qtyBaseUnits: number;
  purchasePricePaisa: Paisa;
  retailPricePaisa: Paisa;
}

export interface ValuationSummary {
  totalBaseUnits: number;
  costValuePaisa: Paisa;
  retailValuePaisa: Paisa;
  potentialMarginPaisa: Paisa;
}

/**
 * Computes exact integer-paisa stock valuation across multiple batches.
 */
export function calcMultiBatchValuation(batches: BatchValuationInput[]): ValuationSummary {
  let totalBaseUnits = 0;
  let costValuePaisa = 0;
  let retailValuePaisa = 0;

  for (const batch of batches) {
    if (batch.qtyBaseUnits < 0) {
      throw new RangeError(`Batch qtyBaseUnits cannot be negative (received ${batch.qtyBaseUnits})`);
    }
    totalBaseUnits += batch.qtyBaseUnits;
    costValuePaisa += calcGross(batch.purchasePricePaisa, batch.qtyBaseUnits);
    retailValuePaisa += calcGross(batch.retailPricePaisa, batch.qtyBaseUnits);
  }

  return {
    totalBaseUnits,
    costValuePaisa,
    retailValuePaisa,
    potentialMarginPaisa: retailValuePaisa - costValuePaisa,
  };
}

/**
 * Shared DB record shapes for live Inventory UI.
 */
export interface GenericSaltRow {
  id: string;
  pharmacy_id: string;
  name: string;
  strength: string | null;
  therapeutic_class: string | null;
  is_active: boolean;
}

export interface BatchRow {
  id: string;
  pharmacy_id: string;
  medicine_id: string;
  batch_number: string;
  expiry_date: string;
  purchase_price: number | string;
  retail_price: number | string;
  qty_base_units: number;
  is_blocked: boolean;
  created_at: string;
}

export interface MedicineRow {
  id: string;
  pharmacy_id: string;
  salt_id: string | null;
  brand_name: string;
  manufacturer: string;
  rack_location: string;
  schedule_type: string;
  rx_type: 'Rx' | 'OTC';
  barcode: string | null;
  pack_unit: string;
  strip_unit: string;
  base_unit: string;
  units_per_strip: number;
  strips_per_box: number;
  tax_rate: number | string;
  reorder_level: number;
  is_active: boolean;
  generic_salts: { id: string; name: string; strength: string | null } | null;
  batches: BatchRow[];
}
