import { describe, expect, it } from 'vitest';
import { calcLineTotal, toPaisa } from '@/lib/money';
import {
  addDemandEntry,
  addHeldBill,
  calcUnitRatePaisa,
  isBelowCostOverride,
  isDuplicateClientTxId,
  parseQuickEntry,
  parseRpcConflictError,
  removeDemandEntry,
  removeHeldBill,
  splitCartFefoLines,
  type DemandBookEntry,
  type HeldBillRecord,
} from './helpers';

describe('POS quick-quantity parser', () => {
  it('parses "5*panadol" into qty 5 and query "panadol"', () => {
    expect(parseQuickEntry('5*panadol')).toEqual({ qty: 5, query: 'panadol' });
    expect(parseQuickEntry('12 * augmentin')).toEqual({ qty: 12, query: 'augmentin' });
  });

  it('defaults qty to 1 for plain searches and barcodes', () => {
    expect(parseQuickEntry('8964002318')).toEqual({ qty: 1, query: '8964002318' });
    expect(parseQuickEntry('panadol extra')).toEqual({ qty: 1, query: 'panadol extra' });
    expect(parseQuickEntry('0*panadol')).toEqual({ qty: 1, query: '0*panadol' });
  });
});

describe('POS FEFO multi-batch cart split & unit pricing', () => {
  it('splits requested qty across 2 valid batches and blocks expired/blocked batches', () => {
    const result = splitCartFefoLines(
      [
        {
          id: 'b-exp',
          batch_number: 'EXP-1',
          expiry_date: '2026-10-01',
          qty_base_units: 50,
          purchase_price: '2.00',
          retail_price: '3.00',
          is_blocked: false,
        },
        {
          id: 'b-blk',
          batch_number: 'BLK-2',
          expiry_date: '2027-06-20',
          qty_base_units: 50,
          purchase_price: '2.20',
          retail_price: '3.50',
          is_blocked: true,
        },
        {
          id: 'b-1',
          batch_number: 'FEFO-1',
          expiry_date: '2027-02-15',
          qty_base_units: 10,
          purchase_price: '3.00',
          retail_price: '4.50',
          is_blocked: false,
        },
        {
          id: 'b-2',
          batch_number: 'FEFO-2',
          expiry_date: '2028-03-10',
          qty_base_units: 40,
          purchase_price: '3.50',
          retail_price: '5.00',
          is_blocked: false,
        },
      ],
      18,
      '2026-12-28',
    );

    expect(result.skippedExpiredBatchIds).toEqual(['b-exp']);
    expect(result.fulfilledBaseUnits).toBe(18);
    expect(result.shortageBaseUnits).toBe(0);
    expect(result.allocations.map((a) => [a.batchNumber, a.allocatedBaseUnits])).toEqual([
      ['FEFO-1', 10],
      ['FEFO-2', 8],
    ]);
  });

  it('calculates exact integer-paisa rate for base, strip, and box units', () => {
    const config = { unitsPerStrip: 10, stripsPerBox: 5 };
    expect(calcUnitRatePaisa(toPaisa('4.50'), 'base', config)).toBe(450);
    expect(calcUnitRatePaisa(toPaisa('4.50'), 'strip', config)).toBe(4500);
    expect(calcUnitRatePaisa(toPaisa('4.50'), 'box', config)).toBe(22500);
  });

  it("calculates Tesavel 14's Box vs Tab line totals (MRP Rs. 1,438.47 per Box = Rs. 102.75 per Tab)", () => {
    const tesavelConfig = { unitsPerStrip: 14, stripsPerBox: 1 };
    // Stored per-Tab base price = round(1438.47 / 14, 2) = 102.75 (10275 paisa)
    const tabBasePaisa = toPaisa(Math.round((1438.47 / 14) * 100) / 100);
    expect(tabBasePaisa).toBe(10275);

    const tabRate = calcUnitRatePaisa(tabBasePaisa, 'base', tesavelConfig);
    const tabLine = calcLineTotal({ unitPricePaisa: tabRate, qty: 1 });
    expect(tabLine.netPaisa).toBe(10275); // Rs. 102.75 for 1 Tab

    const boxRate = calcUnitRatePaisa(tabBasePaisa, 'box', tesavelConfig);
    const boxLine = calcLineTotal({ unitPricePaisa: boxRate, qty: 1 });
    // Note: 102.75 * 14 = 1438.50 (+Rs. 0.03 rounding vs 1438.47 because DB stores 2dp per-base-unit retail_price)
    expect(boxLine.netPaisa).toBe(143850);
  });
});

describe('POS idempotency, below-cost detection, hold & demand book helpers', () => {
  it('detects duplicate client_tx_id retries', () => {
    const seen = new Set(['tx-1001']);
    expect(isDuplicateClientTxId(seen, 'tx-1001')).toBe(true);
    expect(isDuplicateClientTxId(seen, 'tx-1002')).toBe(false);
  });

  it('detects price-below-cost overrides accurately', () => {
    expect(isBelowCostOverride(toPaisa('4.00'), toPaisa('4.50'))).toBe(true);
    expect(isBelowCostOverride(toPaisa('4.50'), toPaisa('4.50'))).toBe(false);
    expect(isBelowCostOverride(toPaisa('5.00'), toPaisa('4.50'))).toBe(false);
  });

  it('parses RPC conflict errors cleanly for targeted refresh', () => {
    const parsed = parseRpcConflictError('INSUFFICIENT_STOCK:med-1:PN-27A:4');
    expect(parsed.code).toBe('INSUFFICIENT_STOCK');
    expect(parsed.medicineId).toBe('med-1');
    expect(parsed.batchNumber).toBe('PN-27A');
    expect(parsed.availableQty).toBe(4);

    const crit = parseRpcConflictError('BATCH_CRITICAL_EXPIRY:med-aug:AG-27C');
    expect(crit.code).toBe('BATCH_EXPIRED');
    expect(crit.medicineId).toBe('med-aug');
    expect(crit.batchNumber).toBe('AG-27C');
  });

  it('skips <=30d critical-expiry batches (e.g. Augmentin AG-27C at 18d) in FEFO auto-pick', () => {
    const result = splitCartFefoLines(
      [
        {
          id: 'b-crit',
          batch_number: 'AG-27C',
          expiry_date: '2027-01-15', // 18d from 2026-12-28
          qty_base_units: 18,
          purchase_price: '68.00',
          retail_price: '82.50',
          is_blocked: false,
        },
        {
          id: 'b-safe',
          batch_number: 'AG-28D',
          expiry_date: '2028-04-30',
          qty_base_units: 96,
          purchase_price: '71.50',
          retail_price: '86.00',
          is_blocked: false,
        },
      ],
      6,
      '2026-12-28',
    );
    expect(result.skippedExpiredBatchIds).toEqual(['b-crit']);
    expect(result.allocations).toHaveLength(1);
    expect(result.allocations[0]?.batchNumber).toBe('AG-28D');
  });

  it('adds and removes held bills and demand book entries cleanly', () => {
    const held: HeldBillRecord = {
      id: 'hold-1',
      heldAt: '2026-12-28T10:00:00Z',
      customerName: 'Usman Ali',
      mobileNumber: '0300-1112222',
      prescriberName: 'Dr. Ahmed',
      paymentMode: 'CASH',
      billType: 'SALE',
      items: [],
      netPayablePaisa: 45000,
    };
    const heldList = addHeldBill([], held);
    expect(heldList).toHaveLength(1);
    expect(removeHeldBill(heldList, 'hold-1')).toEqual([]);

    const demand: DemandBookEntry = {
      id: 'dem-1',
      medicineName: 'Ozempic 1mg Pen',
      note: 'Patient requested Friday',
      requestedQty: 1,
      createdAt: '2026-12-28T10:05:00Z',
    };
    const demandList = addDemandEntry([], demand);
    expect(demandList).toHaveLength(1);
    expect(removeDemandEntry(demandList, 'dem-1')).toEqual([]);
  });
});
