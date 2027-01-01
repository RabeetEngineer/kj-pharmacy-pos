export interface BatchPriceRow {
  id: string;
  medicine_id: string;
  purchase_price: number;
  retail_price: number;
  qty_base_units: number;
}

/**
 * Pure safety helper demonstrating master MRP sync rules:
 * - Updates retail_price ONLY for active stock batches of opted-in medicines.
 * - NEVER mutates purchase_price (batch cost) or zero-stock historical batches.
 */
export function applyMasterMrpToBatches(
  batches: BatchPriceRow[],
  targetMedicineIds: Set<string>,
  newMrpByMedicineId: Map<string, number>,
): BatchPriceRow[] {
  return batches.map((b) => {
    if (!targetMedicineIds.has(b.medicine_id) || b.qty_base_units <= 0) {
      return b;
    }
    const mrp = newMrpByMedicineId.get(b.medicine_id);
    if (mrp === undefined || mrp <= 0) {
      return b;
    }
    return {
      ...b,
      retail_price: mrp,
      // Explicitly preserve original purchase cost
      purchase_price: b.purchase_price,
    };
  });
}
