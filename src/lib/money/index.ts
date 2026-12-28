/**
 * Integer-paisa money helpers for zero floating-point drift.
 * 1 PKR = 100 paisa. All internal calculations run strictly on safe integers.
 */

export type Paisa = number;

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer (received ${value})`);
  }
}

/**
 * Converts a rupee amount (number or numeric string) into integer paisa.
 * Uses rounding after scaling to eliminate binary float artifacts like 1.005 * 100 = 100.49999999999999.
 */
export function toPaisa(rupees: number | string): Paisa {
  const num = typeof rupees === 'string' ? Number(rupees.trim()) : rupees;
  if (!Number.isFinite(num)) {
    throw new RangeError(`Invalid rupee amount: ${rupees}`);
  }
  const scaled = Math.round((num + Number.EPSILON * Math.sign(num)) * 100);
  assertSafeInteger(scaled, 'Paisa value');
  return scaled === 0 ? 0 : scaled;
}

/**
 * Converts integer paisa back to a decimal rupee number rounded to 2 decimal places.
 */
export function fromPaisa(paisa: Paisa): number {
  assertSafeInteger(paisa, 'paisa');
  return paisa / 100;
}

/**
 * Formats integer paisa as a PKR currency string, e.g. "PKR 1,250.50" or "1,250.50".
 */
export function formatPaisa(paisa: Paisa, withCurrency = true): string {
  assertSafeInteger(paisa, 'paisa');
  const sign = paisa < 0 ? '-' : '';
  const abs = Math.abs(paisa);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const formattedWhole = whole.toLocaleString('en-PK');
  return withCurrency ? `${sign}PKR ${formattedWhole}.${frac}` : `${sign}${formattedWhole}.${frac}`;
}

/**
 * Calculates gross amount in integer paisa for an integer base-unit quantity.
 */
export function calcGross(unitPricePaisa: Paisa, qty: number): Paisa {
  assertSafeInteger(unitPricePaisa, 'unitPricePaisa');
  assertSafeInteger(qty, 'qty');
  if (unitPricePaisa < 0 || qty < 0) {
    throw new RangeError('unitPricePaisa and qty must be non-negative');
  }
  const total = unitPricePaisa * qty;
  assertSafeInteger(total, 'grossPaisa');
  return total;
}

/**
 * Calculates discount in integer paisa from a percentage (0 to 100).
 * Rounds half-away-from-zero to nearest integer paisa.
 */
export function calcDiscount(grossPaisa: Paisa, discountPercent: number): Paisa {
  assertSafeInteger(grossPaisa, 'grossPaisa');
  if (grossPaisa < 0) {
    throw new RangeError('grossPaisa must be non-negative');
  }
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new RangeError(`discountPercent must be between 0 and 100 (received ${discountPercent})`);
  }
  // Convert percentage to integer basis points (e.g. 12.5% -> 1250 bps) to stay integer-exact
  const bps = Math.round(discountPercent * 100);
  return Math.round((grossPaisa * bps) / 10_000);
}

/**
 * Calculates tax (GST) in integer paisa on the taxable (post-discount) amount.
 */
export function calcTax(taxablePaisa: Paisa, taxPercent: number): Paisa {
  assertSafeInteger(taxablePaisa, 'taxablePaisa');
  if (taxablePaisa < 0) {
    throw new RangeError('taxablePaisa must be non-negative');
  }
  if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) {
    throw new RangeError(`taxPercent must be between 0 and 100 (received ${taxPercent})`);
  }
  const bps = Math.round(taxPercent * 100);
  return Math.round((taxablePaisa * bps) / 10_000);
}

export interface LineTotalResult {
  grossPaisa: Paisa;
  discountPaisa: Paisa;
  taxablePaisa: Paisa;
  taxPaisa: Paisa;
  netPaisa: Paisa;
}

/**
 * Computes exact integer-paisa breakdown for a POS invoice line.
 */
export function calcLineTotal(params: {
  unitPricePaisa: Paisa;
  qty: number;
  discountPercent?: number;
  taxPercent?: number;
}): LineTotalResult {
  const { unitPricePaisa, qty, discountPercent = 0, taxPercent = 0 } = params;
  const grossPaisa = calcGross(unitPricePaisa, qty);
  const discountPaisa = calcDiscount(grossPaisa, discountPercent);
  const taxablePaisa = grossPaisa - discountPaisa;
  const taxPaisa = calcTax(taxablePaisa, taxPercent);
  const netPaisa = taxablePaisa + taxPaisa;

  return {
    grossPaisa,
    discountPaisa,
    taxablePaisa,
    taxPaisa,
    netPaisa,
  };
}

/**
 * Computes change to return to the customer in integer paisa.
 * Returns 0 if cashReceivedPaisa < netPayablePaisa (balance due is handled separately).
 */
export function calcChange(netPayablePaisa: Paisa, cashReceivedPaisa: Paisa): Paisa {
  assertSafeInteger(netPayablePaisa, 'netPayablePaisa');
  assertSafeInteger(cashReceivedPaisa, 'cashReceivedPaisa');
  const diff = cashReceivedPaisa - netPayablePaisa;
  return diff > 0 ? diff : 0;
}
