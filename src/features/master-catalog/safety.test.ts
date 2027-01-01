import { describe, expect, it } from 'vitest';
import { applyMasterMrpToBatches } from './safety';

describe('master MRP sync safety', () => {
  it('updates retail_price only and NEVER mutates batch purchase_price or zero-stock batches', () => {
    const batches = [
      { id: 'b1', medicine_id: 'm1', purchase_price: 80, retail_price: 100, qty_base_units: 25 },
      { id: 'b2', medicine_id: 'm1', purchase_price: 75, retail_price: 95, qty_base_units: 0 },
      { id: 'b3', medicine_id: 'm2', purchase_price: 120, retail_price: 150, qty_base_units: 10 },
    ];

    const updated = applyMasterMrpToBatches(
      batches,
      new Set(['m1']),
      new Map([['m1', 115]]),
    );

    expect(updated[0].retail_price).toBe(115);
    expect(updated[0].purchase_price).toBe(80); // NEVER mutated
    expect(updated[1].retail_price).toBe(95); // zero-stock untouched
    expect(updated[2].retail_price).toBe(150); // opted-out untouched
  });
});
