import { describe, expect, it } from 'vitest';
import { calcEffectiveUnitCost } from './index';

describe('calcEffectiveUnitCost', () => {
  it('computes effective unit cost with bonus stock (10 + 1) and trade discount', () => {
    const res = calcEffectiveUnitCost({
      paidQty: 10,
      bonusQty: 1,
      tradeRate: 100,
      tradeDiscountPct: 10,
    });
    expect(res.totalQty).toBe(11);
    expect(res.billedAmount).toBe(900);
    expect(res.effectiveUnitCost).toBeCloseTo(81.8182, 4);
  });

  it('handles zero bonus and zero discount edge cases', () => {
    const noBonus = calcEffectiveUnitCost({
      paidQty: 10,
      bonusQty: 0,
      tradeRate: 50,
      tradeDiscountPct: 0,
    });
    expect(noBonus.totalQty).toBe(10);
    expect(noBonus.billedAmount).toBe(500);
    expect(noBonus.effectiveUnitCost).toBe(50);

    const zeroAll = calcEffectiveUnitCost({
      paidQty: 0,
      bonusQty: 0,
      tradeRate: 50,
      tradeDiscountPct: 10,
    });
    expect(zeroAll.totalQty).toBe(0);
    expect(zeroAll.effectiveUnitCost).toBe(0);
  });
});
