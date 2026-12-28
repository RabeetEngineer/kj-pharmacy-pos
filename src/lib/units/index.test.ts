import { describe, expect, it } from 'vitest';
import { toPaisa } from '@/lib/money';
import {
  breakdownBaseUnits,
  formatStockBreakdown,
  pickFefoBatches,
  toBaseUnits,
  type BatchCandidate,
  type UnitConfig,
} from './index';

const PANADOL_UNITS: UnitConfig = {
  packUnit: 'Box',
  stripUnit: 'Strip',
  baseUnit: 'Tab',
  unitsPerStrip: 10,
  stripsPerBox: 10, // 100 tabs per box
};

describe('unit conversion helpers', () => {
  it('converts Box / Strip / Tab strictly into integer base units', () => {
    expect(toBaseUnits(2, 'box', PANADOL_UNITS)).toBe(200);
    expect(toBaseUnits(3, 'strip', PANADOL_UNITS)).toBe(30);
    expect(toBaseUnits(7, 'base', PANADOL_UNITS)).toBe(7);
  });

  it('breaks down base units into Box, Strip, and Tab accurately', () => {
    expect(breakdownBaseUnits(237, PANADOL_UNITS)).toEqual({
      boxes: 2,
      strips: 3,
      baseUnits: 7,
      totalBaseUnits: 237,
    });
    expect(formatStockBreakdown(237, PANADOL_UNITS)).toBe('2 Box · 3 Strip · 7 Tab');
    expect(formatStockBreakdown(0, PANADOL_UNITS)).toBe('0 Tab');
  });

  it('rejects non-integer quantities', () => {
    expect(() => toBaseUnits(1.5, 'box', PANADOL_UNITS)).toThrow(RangeError);
    expect(() => breakdownBaseUnits(10.2, PANADOL_UNITS)).toThrow(RangeError);
  });
});

describe('FEFO batch selection & expiry blocking', () => {
  it('deducts across 2 valid batches in earliest-expiry order with distinct prices', () => {
    const batches: BatchCandidate[] = [
      {
        id: 'batch-late',
        batchNumber: 'B-2027-02',
        expiryDate: '2027-09-30',
        qtyBaseUnits: 100,
        purchasePricePaisa: toPaisa(3.2),
        retailPricePaisa: toPaisa(4.5),
      },
      {
        id: 'batch-early',
        batchNumber: 'B-2027-01',
        expiryDate: '2027-02-15',
        qtyBaseUnits: 15,
        purchasePricePaisa: toPaisa(2.8),
        retailPricePaisa: toPaisa(4.0),
      },
    ];

    const result = pickFefoBatches(batches, 25, '2026-12-28');
    expect(result.shortageBaseUnits).toBe(0);
    expect(result.fulfilledBaseUnits).toBe(25);
    expect(result.skippedExpiredBatchIds).toEqual([]);
    expect(result.allocations).toEqual([
      {
        batchId: 'batch-early',
        batchNumber: 'B-2027-01',
        expiryDate: '2027-02-15',
        allocatedBaseUnits: 15,
        remainingBatchBaseUnits: 0,
        unitPricePaisa: 400,
        costPriceSnapshotPaisa: 280,
      },
      {
        batchId: 'batch-late',
        batchNumber: 'B-2027-02',
        expiryDate: '2027-09-30',
        allocatedBaseUnits: 10,
        remainingBatchBaseUnits: 90,
        unitPricePaisa: 450,
        costPriceSnapshotPaisa: 320,
      },
    ]);
  });

  it('strictly blocks expired batches and reports shortage if remaining stock is insufficient', () => {
    const batches: BatchCandidate[] = [
      {
        id: 'batch-expired',
        batchNumber: 'EXP-01',
        expiryDate: '2026-11-30',
        qtyBaseUnits: 50,
        purchasePricePaisa: toPaisa(2.0),
        retailPricePaisa: toPaisa(3.5),
      },
      {
        id: 'batch-valid',
        batchNumber: 'VAL-02',
        expiryDate: '2027-06-15',
        qtyBaseUnits: 12,
        purchasePricePaisa: toPaisa(2.5),
        retailPricePaisa: toPaisa(4.0),
      },
    ];

    const result = pickFefoBatches(batches, 20, '2026-12-28');
    expect(result.skippedExpiredBatchIds).toEqual(['batch-expired']);
    expect(result.fulfilledBaseUnits).toBe(12);
    expect(result.shortageBaseUnits).toBe(8);
    expect(result.allocations).toHaveLength(1);
    expect(result.allocations[0]?.batchId).toBe('batch-valid');
  });
});
