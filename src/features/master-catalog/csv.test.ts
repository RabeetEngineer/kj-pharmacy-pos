import { describe, expect, it } from 'vitest';
import { chunkRows, parseMasterMedicineCsv } from './csv';

describe('master medicine CSV parser', () => {
  it('parses quoted values, skips missing brands, and clamps GST', () => {
    const csv = [
      'brand_name,generic_salt,manufacturer,dosage_form,pack_size,barcode,reference_mrp,trade_price,gst_rate,schedule_type',
      '"Augmentin 625mg","Amoxicillin, Clavulanic Acid",GSK Pakistan,Tablet,1x14,8961001,485.50,412.25,18,Rx',
      ',Paracetamol,Unknown,Tablet,10x10,,100,80,0,STANDARD',
      'Panadol Extra,Paracetamol + Caffeine,GSK,Tablet,10x10,,350,295,120,OTC',
    ].join('\n');

    const { rows, skipped } = parseMasterMedicineCsv(csv);
    expect(skipped).toBe(1);
    expect(rows).toHaveLength(2);
    expect(rows[0].generic_salt).toBe('Amoxicillin, Clavulanic Acid');
    expect(rows[0].reference_mrp).toBe(485.5);
    expect(rows[1].gst_rate).toBe(100);
  });

  it('chunks 25,000 rows cleanly into 500-row batches', () => {
    const large = Array.from({ length: 25000 }, (_, i) => i);
    const chunks = chunkRows(large, 500);
    expect(chunks).toHaveLength(50);
    expect(chunks[0]).toHaveLength(500);
    expect(chunks[49]).toHaveLength(500);
  });
});
