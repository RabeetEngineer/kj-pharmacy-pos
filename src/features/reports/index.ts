import { calcGross, type Paisa } from '@/lib/money';

/**
 * Pure integer-paisa Profit, Loss & Tax report calculations (Phase 6).
 */
export interface SaleItemProfitInput {
  medicineName: string;
  qtyBaseUnits: number;
  unitPricePaisa: Paisa;
  costPriceSnapshotPaisa: Paisa;
  discountPaisa: Paisa;
  taxPaisa: Paisa;
  lineTotalPaisa: Paisa;
}

export interface SaleHeaderProfitInput {
  billType: 'SALE' | 'RETURN';
  paymentMode: string;
  grossPaisa: Paisa;
  discountPaisa: Paisa;
  taxPaisa: Paisa;
  netPayablePaisa: Paisa;
}

export interface TopMedicineStat {
  medicineName: string;
  qtySold: number;
  revenuePaisa: Paisa;
  profitPaisa: Paisa;
}

export interface ProfitLossSummary {
  invoiceCount: number;
  grossSalesPaisa: Paisa;
  discountsPaisa: Paisa;
  netSalesPaisa: Paisa;
  cogsPaisa: Paisa;
  grossProfitPaisa: Paisa;
  marginPercent: number;
  cashPaisa: Paisa;
  cardPaisa: Paisa;
  udhaarPaisa: Paisa;
  exemptSalesPaisa: Paisa;
  taxedSalesPaisa: Paisa;
  totalTaxPaisa: Paisa;
  topMedicines: TopMedicineStat[];
}

export function calcProfitLossSummary(
  sales: SaleHeaderProfitInput[],
  items: SaleItemProfitInput[],
): ProfitLossSummary {
  let grossSalesPaisa = 0;
  let discountsPaisa = 0;
  let netSalesPaisa = 0;
  let cashPaisa = 0;
  let cardPaisa = 0;
  let udhaarPaisa = 0;
  let exemptSalesPaisa = 0;
  let taxedSalesPaisa = 0;
  let totalTaxPaisa = 0;

  for (const s of sales) {
    const sign = s.billType === 'RETURN' ? -1 : 1;
    grossSalesPaisa += sign * s.grossPaisa;
    discountsPaisa += sign * s.discountPaisa;
    netSalesPaisa += sign * s.netPayablePaisa;
    totalTaxPaisa += sign * s.taxPaisa;

    if (s.billType === 'SALE') {
      if (s.paymentMode === 'CARD') cardPaisa += s.netPayablePaisa;
      else if (s.paymentMode === 'UDHAAR') udhaarPaisa += s.netPayablePaisa;
      else cashPaisa += s.netPayablePaisa;
    }

    if (s.taxPaisa > 0) taxedSalesPaisa += sign * s.netPayablePaisa;
    else exemptSalesPaisa += sign * s.netPayablePaisa;
  }

  let cogsPaisa = 0;
  const medMap = new Map<string, TopMedicineStat>();

  for (const it of items) {
    const itemCost = calcGross(it.costPriceSnapshotPaisa, it.qtyBaseUnits);
    cogsPaisa += itemCost;
    const revenueExTax = it.lineTotalPaisa - it.taxPaisa;
    const profit = revenueExTax - itemCost;

    const existing = medMap.get(it.medicineName);
    if (existing) {
      existing.qtySold += it.qtyBaseUnits;
      existing.revenuePaisa += it.lineTotalPaisa;
      existing.profitPaisa += profit;
    } else {
      medMap.set(it.medicineName, {
        medicineName: it.medicineName,
        qtySold: it.qtyBaseUnits,
        revenuePaisa: it.lineTotalPaisa,
        profitPaisa: profit,
      });
    }
  }

  const netExTaxPaisa = netSalesPaisa - totalTaxPaisa;
  const grossProfitPaisa = netExTaxPaisa - cogsPaisa;
  const marginPercent =
    netExTaxPaisa > 0
      ? Math.round((grossProfitPaisa / netExTaxPaisa) * 10000) / 100
      : 0;

  const topMedicines = Array.from(medMap.values())
    .sort((a, b) => b.revenuePaisa - a.revenuePaisa)
    .slice(0, 10);

  return {
    invoiceCount: sales.length,
    grossSalesPaisa,
    discountsPaisa,
    netSalesPaisa,
    cogsPaisa,
    grossProfitPaisa,
    marginPercent,
    cashPaisa,
    cardPaisa,
    udhaarPaisa,
    exemptSalesPaisa,
    taxedSalesPaisa,
    totalTaxPaisa,
    topMedicines,
  };
}
