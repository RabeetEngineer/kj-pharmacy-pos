import { describe, expect, it } from 'vitest';
import { filterLocalMasterMatches, rankMasterMatches } from './search';

const SAMPLE = [
  { id: '1', brand_name: 'Apan Forte', generic_salt: 'Ibuprofen', manufacturer: 'A', barcode: null },
  { id: '2', brand_name: 'Panadol 500mg', generic_salt: 'Paracetamol', manufacturer: 'GSK', barcode: null },
  { id: '3', brand_name: 'Calpol', generic_salt: 'Pantoprazole', manufacturer: 'GSK', barcode: null },
  { id: '4', brand_name: 'Super Pan', generic_salt: 'Misc', manufacturer: 'B', barcode: null },
];

describe('master medicine prefix ranking', () => {
  it('ranks brand prefix matches ahead of salt prefix, word boundary, and substring matches', () => {
    const ranked = rankMasterMatches(SAMPLE, 'pan');
    expect(ranked.map((r) => r.brand_name)).toEqual([
      'Panadol 500mg',
      'Calpol',
      'Super Pan',
      'Apan Forte',
    ]);
  });

  it('filters local cache matches case-insensitively and returns ranked hits', () => {
    const hits = filterLocalMasterMatches(SAMPLE, 'PAN', 2);
    expect(hits.map((r) => r.brand_name)).toEqual(['Panadol 500mg', 'Calpol']);
  });
});
