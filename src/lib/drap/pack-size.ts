export interface ParsedPackSize {
  unitsPerStrip: number;
  stripsPerBox: number;
  totalUnitsPerPack: number;
  baseUnit: string;
}

/**
 * Parses Pakistani DRAP pack size strings accurately:
 * - "14's", "(14's pack)", "14s", "14 Tabs" -> 14 units/strip, 1 strip/box (total 14)
 * - "20x10", "20 x 10's" -> 10 units/strip, 20 strips/box (total 200)
 * - "1x14" -> 14 units/strip, 1 strip/box (total 14)
 * - "60 ml", "120ml Syrup", "1's Vial" -> 1 unit/strip, 1 strip/box (total 1)
 */
export function parseDrapPackSize(
  packSizeRaw: string | null | undefined,
  dosageFormRaw?: string | null,
): ParsedPackSize {
  const pack = (packSizeRaw ?? '').trim();
  const form = (dosageFormRaw ?? '').toLowerCase();

  let baseUnit = 'Tab';
  if (form.includes('cap')) baseUnit = 'Cap';
  else if (form.includes('syrup') || form.includes('susp') || form.includes('drop')) baseUnit = 'Bottle';
  else if (form.includes('inj') || form.includes('vial') || form.includes('amp')) baseUnit = 'Vial';
  else if (form.includes('sachet')) baseUnit = 'Sachet';
  else if (form.includes('cream') || form.includes('oint') || form.includes('gel')) baseUnit = 'Tube';

  // Liquid volume / single-unit bottles/vials (e.g., "60 ml", "120ml", "0.5 ml vial")
  if (/\d+(?:\.\d+)?\s*ml\b/i.test(pack) && !/[x×]/i.test(pack)) {
    return { unitsPerStrip: 1, stripsPerBox: 1, totalUnitsPerPack: 1, baseUnit: baseUnit === 'Tab' ? 'Bottle' : baseUnit };
  }

  // Matrix notation: "20x10", "1x14", "2 X 10's"
  const matrixMatch = pack.match(/(\d+)\s*[x×]\s*(\d+)/i);
  if (matrixMatch) {
    const a = Math.max(1, Number(matrixMatch[1]) || 1);
    const b = Math.max(1, Number(matrixMatch[2]) || 1);
    // "1x14" -> 1 strip of 14; "20x10" -> 20 strips of 10
    return {
      stripsPerBox: a,
      unitsPerStrip: b,
      totalUnitsPerPack: a * b,
      baseUnit,
    };
  }

  // Count notation: "14's", "(14's pack)", "30s", "100's"
  const countMatch = pack.match(/(\d+)\s*(?:'s|’s|s\b|tabs?\b|caps?\b)/i);
  if (countMatch) {
    const n = Math.max(1, Number(countMatch[1]) || 1);
    return {
      stripsPerBox: 1,
      unitsPerStrip: n,
      totalUnitsPerPack: n,
      baseUnit,
    };
  }

  // Fallback bare integer like "14" or "30"
  const bareMatch = pack.match(/^\(?(\d{1,4})\)?$/);
  if (bareMatch) {
    const n = Math.max(1, Number(bareMatch[1]) || 1);
    return {
      stripsPerBox: 1,
      unitsPerStrip: n,
      totalUnitsPerPack: n,
      baseUnit,
    };
  }

  return {
    stripsPerBox: 1,
    unitsPerStrip: 1,
    totalUnitsPerPack: 1,
    baseUnit,
  };
}

/**
 * Exact 2-decimal server-aligned bonus cost calculation so client preview
 * matches Postgres numeric(12,2) rounding (round(rate * qty, 2)) cleanly.
 */
export function calcAlignedGrnRates(params: {
  paidPacks: number;
  bonusPacks: number;
  unitsPerPack: number;
  tradeRatePerPack: number;
  tradeDiscountPct: number;
  mrpPerPack: number;
}): {
  totalPacks: number;
  totalBaseUnits: number;
  unitCost2dp: number;
  unitRetail2dp: number;
  expectedServerTotal: number;
  billedAmountExact: number;
} {
  const paidPacks = Math.max(0, Number(params.paidPacks) || 0);
  const bonusPacks = Math.max(0, Number(params.bonusPacks) || 0);
  const unitsPerPack = Math.max(1, Math.round(Number(params.unitsPerPack) || 1));
  const tradeRatePerPack = Math.max(0, Number(params.tradeRatePerPack) || 0);
  const discPct = Math.min(100, Math.max(0, Number(params.tradeDiscountPct) || 0));
  const mrpPerPack = Math.max(0, Number(params.mrpPerPack) || 0);

  const totalPacks = paidPacks + bonusPacks;
  const totalBaseUnits = Math.round(totalPacks * unitsPerPack);
  const billedAmountExact =
    Math.round(paidPacks * tradeRatePerPack * (1 - discPct / 100) * 100) / 100;

  // Server RPC computes round(round(purchase_rate, 2) * qty_base_units, 2)
  const unitCost2dp =
    totalBaseUnits > 0 ? Math.round((billedAmountExact / totalBaseUnits) * 100) / 100 : 0;
  const unitRetail2dp =
    unitsPerPack > 0 ? Math.round((mrpPerPack / unitsPerPack) * 100) / 100 : mrpPerPack;
  const expectedServerTotal = Math.round(unitCost2dp * totalBaseUnits * 100) / 100;

  return {
    totalPacks,
    totalBaseUnits,
    unitCost2dp,
    unitRetail2dp,
    expectedServerTotal,
    billedAmountExact,
  };
}
