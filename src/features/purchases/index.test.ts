import { describe, expect, it } from 'vitest';
import { toPaisa } from '@/lib/money';
import { calcPurchaseTotals, checkReturnStockDeduction } from './index';

describe('purchase invoice due/payable math', () => {
  it('computes PARTIAL, PAID, and DUE status accurately in integer paisa', () => {
    const lines = [
      { purchaseRatePaisa: toPaisa('10.00'), qtyBaseUnits: 100, discountPercent: 10, taxPercent: 0 }, // 90000
      { purchaseRatePaisa: toPaisa('5.00'), qtyBaseUnits: 20, discountPercent: 0, taxPercent: 10 }, // 11000
    ];

    const partial = calcPurchaseTotals(lines, toPaisa('400.00'));
    expect(partial.netTotalPaisa).toBe(101000);
    expect(partial.duePaisa).toBe(61000);
    expect(partial.status).toBe('PARTIAL');

    const paid = calcPurchaseTotals(lines, toPaisa('1200.00'));
    expect(paid.paidPaisa).toBe(101000);
    expect(paid.duePaisa).toBe(0);
    expect(paid.status).toBe('PAID');

    const due = calcPurchaseTotals(lines, 0);
    expect(due.duePaisa).toBe(101000);
    expect(due.status).toBe('DUE');
  });
});

describe('distributor return stock deduction checks', () => {
  it('allows valid return qty and rejects insufficient or non-positive qty', () => {
    expect(checkReturnStockDeduction(50, 20)).toEqual({
      allowed: true,
      remainingBaseUnits: 30,
    });
    expect(checkReturnStockDeduction(10, 15).allowed).toBe(false);
    expect(checkReturnStockDeduction(10, 0).allowed).toBe(false);
  });
});
