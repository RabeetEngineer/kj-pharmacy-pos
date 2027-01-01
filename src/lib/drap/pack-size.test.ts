import { describe, expect, it } from 'vitest';
import { calcAlignedGrnRates, parseDrapPackSize } from './pack-size';

describe('parseDrapPackSize', () => {
  it('parses DRAP count notations like "14\'s", "30\'s", "100\'s" accurately', () => {
    expect(parseDrapPackSize("14's", 'Tablet')).toEqual({
      stripsPerBox: 1,
      unitsPerStrip: 14,
      totalUnitsPerPack: 14,
      baseUnit: 'Tab',
    });
    expect(parseDrapPackSize("(30's pack)", 'Capsule').totalUnitsPerPack).toBe(30);
    expect(parseDrapPackSize("100's", 'Tablet').totalUnitsPerPack).toBe(100);
  });

  it('parses matrix notations and liquid bottles cleanly', () => {
    expect(parseDrapPackSize('20x10', 'Tablet')).toEqual({
      stripsPerBox: 20,
      unitsPerStrip: 10,
      totalUnitsPerPack: 200,
      baseUnit: 'Tab',
    });
    expect(parseDrapPackSize('120 ml', 'Syrup')).toEqual({
      stripsPerBox: 1,
      unitsPerStrip: 1,
      totalUnitsPerPack: 1,
      baseUnit: 'Bottle',
    });
  });
});

describe('calcAlignedGrnRates', () => {
  it('computes 10 paid + 1 bonus packs of 14\'s = 154 Tab with exact 2dp RPC alignment', () => {
    const calc = calcAlignedGrnRates({
      paidPacks: 10,
      bonusPacks: 1,
      unitsPerPack: 14,
      tradeRatePerPack: 1222.7,
      tradeDiscountPct: 10,
      mrpPerPack: 1438.47,
    });

    expect(calc.totalPacks).toBe(11);
    expect(calc.totalBaseUnits).toBe(154);
    expect(calc.unitRetail2dp).toBe(102.75);
    // Expected server total strictly equals round(unitCost2dp * totalBaseUnits, 2)
    expect(calc.expectedServerTotal).toBe(
      Math.round(calc.unitCost2dp * calc.totalBaseUnits * 100) / 100,
    );
  });
});
