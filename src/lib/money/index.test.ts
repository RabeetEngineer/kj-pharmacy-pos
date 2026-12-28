import { describe, expect, it } from 'vitest';
import {
  calcChange,
  calcDiscount,
  calcGross,
  calcLineTotal,
  calcTax,
  formatPaisa,
  fromPaisa,
  toPaisa,
} from './index';

describe('money helpers (integer paisa)', () => {
  it('avoids floating-point drift on 0.1 + 0.2', () => {
    const sumPaisa = toPaisa(0.1) + toPaisa(0.2);
    expect(sumPaisa).toBe(30);
    expect(fromPaisa(sumPaisa)).toBe(0.3);
  });

  it('converts strings and tricky decimals like 1.005 cleanly', () => {
    expect(toPaisa('1250.75')).toBe(125075);
    expect(toPaisa(1.005)).toBe(101);
    expect(formatPaisa(125075)).toBe('PKR 1,250.75');
    expect(formatPaisa(125075, false)).toBe('1,250.75');
  });

  it('calculates gross, discount, tax, and line totals without drift', () => {
    expect(calcGross(toPaisa(12.5), 10)).toBe(12500);
    expect(calcDiscount(12500, 10)).toBe(1250);
    expect(calcTax(11250, 18)).toBe(2025);

    const line = calcLineTotal({
      unitPricePaisa: toPaisa(12.5),
      qty: 10,
      discountPercent: 10,
      taxPercent: 18,
    });
    expect(line).toEqual({
      grossPaisa: 12500,
      discountPaisa: 1250,
      taxablePaisa: 11250,
      taxPaisa: 2025,
      netPaisa: 13275,
    });
  });

  it('calculates exact change and never returns negative change', () => {
    expect(calcChange(toPaisa(845.5), toPaisa(1000))).toBe(15450);
    expect(calcChange(toPaisa(845.5), toPaisa(500))).toBe(0);
    expect(calcChange(toPaisa(845.5), toPaisa(845.5))).toBe(0);
  });
});
