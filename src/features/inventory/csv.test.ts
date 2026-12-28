import { describe, expect, it } from 'vitest';
import { parseMedicineCsv } from './csv';

describe('bulk medicine CSV parser & validator', () => {
  it('parses valid rows and normalizes Rx/OTC defaults', () => {
    const csv = [
      'brand_name,salt_name,salt_strength,manufacturer,rack_location,rx_type,barcode,pack_unit,strip_unit,base_unit,units_per_strip,strips_per_box,tax_rate,reorder_level',
      'Brufen 400mg,Ibuprofen,400mg,Abbott,B-04,rx,8964004401,Box,Strip,Tab,10,10,0,40',
      'Disprin 300mg,Aspirin,300mg,Reckitt,B-01,,8964004402,Box,Strip,Tab,10,10,0,60',
    ].join('\n');

    const rows = parseMedicineCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.valid).toBe(true);
    expect(rows[0]?.rxType).toBe('Rx');
    expect(rows[1]?.valid).toBe(true);
    expect(rows[1]?.rxType).toBe('OTC');
  });

  it('flags missing brand names, invalid numbers, and duplicates', () => {
    const csv = [
      'brand_name,units_per_strip,strips_per_box,tax_rate,reorder_level',
      ',10,10,0,20',
      'Panadol,0,10,0,20',
      'Flagyl,10,10,0,20',
      'Flagyl,10,10,0,20',
      'Augmentin,10,10,0,20',
    ].join('\n');

    const rows = parseMedicineCsv(csv, ['Augmentin']);
    expect(rows[0]?.valid).toBe(false);
    expect(rows[1]?.valid).toBe(false);
    expect(rows[2]?.valid).toBe(true);
    expect(rows[3]?.valid).toBe(false); // duplicate in CSV
    expect(rows[4]?.valid).toBe(false); // already exists
  });
});
