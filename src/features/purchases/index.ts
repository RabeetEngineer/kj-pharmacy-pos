import { calcLineTotal, type Paisa } from '@/lib/money';

/**
 * Purchases & Distributor Returns feature module (Phase 4).
 */
export interface PurchaseLineInput {
  purchaseRatePaisa: Paisa;
  qtyBaseUnits: number;
  discountPercent?: number;
  taxPercent?: number;
}

export interface PurchaseTotalsResult {
  subtotalPaisa: Paisa;
  discountPaisa: Paisa;
  taxPaisa: Paisa;
  netTotalPaisa: Paisa;
  paidPaisa: Paisa;
  duePaisa: Paisa;
  status: 'PAID' | 'PARTIAL' | 'DUE';
}

export function calcPurchaseTotals(
  lines: PurchaseLineInput[],
  paidInputPaisa: Paisa,
): PurchaseTotalsResult {
  let subtotalPaisa = 0;
  let discountPaisa = 0;
  let taxPaisa = 0;
  let netTotalPaisa = 0;

  for (const line of lines) {
    const calc = calcLineTotal({
      unitPricePaisa: line.purchaseRatePaisa,
      qty: line.qtyBaseUnits,
      discountPercent: line.discountPercent ?? 0,
      taxPercent: line.taxPercent ?? 0,
    });
    subtotalPaisa += calc.grossPaisa;
    discountPaisa += calc.discountPaisa;
    taxPaisa += calc.taxPaisa;
    netTotalPaisa += calc.netPaisa;
  }

  const paidPaisa = Math.min(Math.max(0, paidInputPaisa), netTotalPaisa);
  const duePaisa = netTotalPaisa - paidPaisa;
  const status = duePaisa === 0 ? 'PAID' : paidPaisa > 0 ? 'PARTIAL' : 'DUE';

  return { subtotalPaisa, discountPaisa, taxPaisa, netTotalPaisa, paidPaisa, duePaisa, status };
}

export function checkReturnStockDeduction(
  availableBaseUnits: number,
  requestedReturnBaseUnits: number,
): { allowed: boolean; remainingBaseUnits: number; error?: string } {
  if (!Number.isSafeInteger(requestedReturnBaseUnits) || requestedReturnBaseUnits <= 0) {
    return { allowed: false, remainingBaseUnits: availableBaseUnits, error: 'Return quantity must be positive.' };
  }
  if (requestedReturnBaseUnits > availableBaseUnits) {
    return {
      allowed: false,
      remainingBaseUnits: availableBaseUnits,
      error: `Only ${availableBaseUnits} base unit(s) available in this batch.`,
    };
  }
  return { allowed: true, remainingBaseUnits: availableBaseUnits - requestedReturnBaseUnits };
}

/**
 * Computes real-world distributor billed amount & effective unit cost with bonus stock (e.g. 10+1).
 * Formula: effective_unit_cost = (paid_qty * trade_rate * (1 - disc_pct/100)) / (paid_qty + bonus_qty)
 */
export function calcEffectiveUnitCost(params: {
  paidQty: number;
  bonusQty: number;
  tradeRate: number;
  tradeDiscountPct: number;
}): { totalQty: number; billedAmount: number; effectiveUnitCost: number } {
  const paidQty = Math.max(0, Number(params.paidQty) || 0);
  const bonusQty = Math.max(0, Number(params.bonusQty) || 0);
  const tradeRate = Math.max(0, Number(params.tradeRate) || 0);
  const discPct = Math.min(100, Math.max(0, Number(params.tradeDiscountPct) || 0));

  const billedAmount = Math.round(paidQty * tradeRate * (1 - discPct / 100) * 100) / 100;
  const totalQty = paidQty + bonusQty;
  const effectiveUnitCost =
    totalQty > 0 ? Math.round((billedAmount / totalQty) * 10000) / 10000 : 0;

  return { totalQty, billedAmount, effectiveUnitCost };
}

export interface SupplierRow {
  id: string;
  pharmacy_id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  address: string | null;
  ntn_strn: string | null;
  current_payable: number | string;
  is_active: boolean;
  created_at: string;
}

export interface PurchaseRow {
  id: string;
  supplier_id: string;
  invoice_number: string;
  purchase_date: string;
  net_total: number | string;
  paid_amount: number | string;
  due_amount: number | string;
  status: 'PAID' | 'PARTIAL' | 'DUE';
  suppliers: { name: string } | null;
}

export interface PurchaseReturnRow {
  id: string;
  debit_note_number: string;
  qty_base_units: number;
  total_amount: number | string;
  reason: string;
  created_at: string;
  suppliers: { name: string } | null;
  medicines: { brand_name: string } | null;
  batches: { batch_number: string } | null;
}
