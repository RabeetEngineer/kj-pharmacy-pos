import { describe, expect, it } from 'vitest';
import { doesBarcodeMatchGtin, parseGs1Barcode, parseGs1ExpiryDate } from './gs1';

describe('GS1 DataMatrix 2D barcode parser', () => {
  it('parses parenthesized (01)(10)(17)(21) format accurately', () => {
    const parsed = parseGs1Barcode('(01)08964001201012(10)AG9421(17)280430(21)SN9901');
    expect(parsed).toEqual({
      isGs1: true,
      raw: '(01)08964001201012(10)AG9421(17)280430(21)SN9901',
      gtin: '08964001201012',
      batchNumber: 'AG9421',
      expiryDate: '2028-04-30',
      serialNumber: 'SN9901',
    });
  });

  it('parses FNC1 ASCII-29 (\\x1d) delimited GS1 DataMatrix strings', () => {
    const input = ']d201089640023180151727020010pn7710\x1d21SER881';
    const parsed = parseGs1Barcode(input);
    expect(parsed.isGs1).toBe(true);
    expect(parsed.gtin).toBe('08964002318015');
    expect(parsed.expiryDate).toBe('2027-02-28'); // DD=00 -> month-end Feb 2027
    expect(parsed.batchNumber).toBe('PN7710');
    expect(parsed.serialNumber).toBe('SER881');
  });

  it('handles leap-year month-end expiry YYMM00 correctly', () => {
    expect(parseGs1ExpiryDate('280200')).toBe('2028-02-29'); // 2028 is leap year
    expect(parseGs1ExpiryDate('270200')).toBe('2027-02-28');
    expect(parseGs1ExpiryDate('271301')).toBeUndefined();
  });

  it('falls back cleanly to plain 1D EAN-13 barcodes', () => {
    const parsed = parseGs1Barcode('8964002318015');
    expect(parsed).toEqual({
      isGs1: false,
      raw: '8964002318015',
      fallbackBarcode: '8964002318015',
    });
    expect(doesBarcodeMatchGtin('8964002318015', '08964002318015')).toBe(true);
  });
});
