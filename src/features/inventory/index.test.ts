import { describe, expect, it } from 'vitest';
import { toPaisa } from '@/lib/money';
import {
  calcMultiBatchValuation,
  convertStockInQty,
  getDaysToExpiry,
  getExpiryStatus,
} from './index';

describe('inventory expiry status classification', () => {
  const ref = '2026-12-28';

  it('classifies >90d as safe, 31-90d as near, 0-30d as critical, and <0d as expired', () => {
    expect(getExpiryStatus('2027-06-01', ref)).toBe('safe'); // > 90d
    expect(getExpiryStatus('2027-03-29', ref)).toBe('safe'); // 91d
    expect(getExpiryStatus('2027-03-28', ref)).toBe('near'); // 90d
    expect(getExpiryStatus('2027-01-28', ref)).toBe('near'); // 31d
    expect(getExpiryStatus('2027-01-27', ref)).toBe('critical'); // 30d
    expect(getExpiryStatus('2026-12-28', ref)).toBe('critical'); // 0d
    expect(getExpiryStatus('2026-12-27', ref)).toBe('expired'); // -1d
    expect(getDaysToExpiry('2026-12-27', ref)).toBe(-1);
  });
});

describe('inventory stock-in conversion', () => {
  const config = { unitsPerStrip: 10, stripsPerBox: 10 }; // 100 base units per box

  it('converts Boxes, Strips, and Base Units to strict integer base units', () => {
    expect(convertStockInQty(3, 'box', config).qtyBaseUnits).toBe(300);
    expect(convertStockInQty(5, 'strip', config).qtyBaseUnits).toBe(50);
    expect(convertStockInQty(12, 'base', config).qtyBaseUnits).toBe(12);
  });

  it('rejects zero, negative, or fractional stock-in quantities', () => {
    expect(() => convertStockInQty(0, 'box', config)).toThrow(RangeError);
    expect(() => convertStockInQty(-2, 'strip', config)).toThrow(RangeError);
    expect(() => convertStockInQty(1.5, 'box', config)).toThrow(RangeError);
  });
});

describe('multi-batch valuation math (integer paisa)', () => {
  it('computes exact cost, retail, and potential margin across multiple batches with zero drift', () => {
    const valuation = calcMultiBatchValuation([
      {
        qtyBaseUnits: 120,
        purchasePricePaisa: toPaisa('3.15'),
        retailPricePaisa: toPaisa('4.50'),
      },
      {
        qtyBaseUnits: 85,
        purchasePricePaisa: toPaisa('3.40'),
        retailPricePaisa: toPaisa('5.00'),
      },
    ]);

    // 120 * 315 = 37800, 85 * 340 = 28900 -> 66700
    // 120 * 450 = 54000, 85 * 500 = 42500 -> 96500
    // margin = 96500 - 66700 = 29800
    expect(valuation).toEqual({
      totalBaseUnits: 205,
      costValuePaisa: 66700,
      retailValuePaisa: 96500,
      potentialMarginPaisa: 29800,
    });
  });
});
