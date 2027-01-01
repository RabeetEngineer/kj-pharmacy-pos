import { describe, expect, it } from 'vitest';
import {
  chunkDrapRows,
  normalizeDrapPrice,
  normalizeDrapRecord,
  normalizeDrapRegNo,
} from './normalize';

describe('DRAP normalization helpers', () => {
  it('cleans PKR price strings accurately', () => {
    expect(normalizeDrapPrice('Rs 3,257.96')).toBe(3257.96);
    expect(normalizeDrapPrice('PKR 1,250/-')).toBe(1250);
    expect(normalizeDrapPrice('485.5')).toBe(485.5);
    expect(normalizeDrapPrice('')).toBe(0);
    expect(normalizeDrapPrice(null)).toBe(0);
  });

  it('preserves leading zeros on DRAP registration numbers', () => {
    expect(normalizeDrapRegNo('053882')).toBe('053882');
    expect(normalizeDrapRegNo("'000123")).toBe('000123');
    expect(normalizeDrapRegNo('  00984  ')).toBe('00984');
  });

  it('normalizes DRAP records and chunks large imports cleanly', () => {
    const rec = normalizeDrapRecord({
      brand_name: '  Equirab 1000 IU/5 ml  ',
      composition: 'Anti-Rabies Serum (Equine)',
      reg_number: '052223',
      manufacturer: 'Hakimsons (Impex) (Pvt.) Ltd.',
      license_no: 'DSL: 030',
      category: 'Essential Drugs',
      pack_size: "(1's pack)",
      price_pkr: 'Rs 2,137.88',
      effective_from: '2026-07-22',
    });
    expect(rec).not.toBeNull();
    expect(rec!.drap_reg_no).toBe('052223');
    expect(rec!.reference_mrp).toBe(2137.88);
    expect(rec!.effective_from).toBe('2026-07-22');
    expect(normalizeDrapRecord({ brand_name: '   ' })).toBeNull();

    const chunks = chunkDrapRows(Array.from({ length: 1200 }, (_, i) => i), 500);
    expect(chunks.map((c) => c.length)).toEqual([500, 500, 200]);
  });
});
