/**
 * Pure CSV parser & validator for bulk medicine import (Phase 6).
 */
export interface CsvMedicineRow {
  rowNumber: number;
  brandName: string;
  saltName: string;
  saltStrength: string;
  manufacturer: string;
  rackLocation: string;
  rxType: 'Rx' | 'OTC';
  barcode: string;
  packUnit: string;
  stripUnit: string;
  baseUnit: string;
  unitsPerStrip: number;
  stripsPerBox: number;
  taxRate: number;
  reorderLevel: number;
  valid: boolean;
  errors: string[];
}

export const CSV_TEMPLATE = [
  'brand_name,salt_name,salt_strength,manufacturer,rack_location,rx_type,barcode,pack_unit,strip_unit,base_unit,units_per_strip,strips_per_box,tax_rate,reorder_level',
  'Brufen 400mg,Ibuprofen,400mg,Abbott Laboratories,B-04,OTC,8964004401,Box,Strip,Tab,10,10,0,50',
  'Glucophage 500mg,Metformin,500mg,Martin Dow,C-02,Rx,8964005502,Box,Strip,Tab,10,5,0,50',
].join('\n');

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseMedicineCsv(
  csvText: string,
  existingBrandNames: string[] = [],
): CsvMedicineRow[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length <= 1) return [];

  const header = splitCsvLine(lines[0] ?? '').map((h) => h.toLowerCase());
  const colIdx = (name: string) => header.indexOf(name);

  const seenInFile = new Set<string>();
  const existingSet = new Set(existingBrandNames.map((n) => n.trim().toLowerCase()));

  return lines.slice(1).map((line, i) => {
    const cols = splitCsvLine(line);
    const get = (name: string, fallback = '') => {
      const idx = colIdx(name);
      return idx >= 0 ? (cols[idx] ?? fallback).trim() : fallback;
    };

    const errors: string[] = [];
    const brandName = get('brand_name');
    const brandKey = brandName.toLowerCase();

    if (!brandName) {
      errors.push('brand_name is required');
    } else if (seenInFile.has(brandKey)) {
      errors.push('Duplicate brand_name inside CSV');
    } else if (existingSet.has(brandKey)) {
      errors.push('Already exists in catalog (will skip)');
    }
    if (brandKey) seenInFile.add(brandKey);

    const rawRx = get('rx_type', 'OTC').toUpperCase();
    const rxType: 'Rx' | 'OTC' = rawRx === 'RX' ? 'Rx' : 'OTC';

    const unitsPerStrip = Number(get('units_per_strip', '10'));
    const stripsPerBox = Number(get('strips_per_box', '10'));
    const taxRate = Number(get('tax_rate', '0'));
    const reorderLevel = Number(get('reorder_level', '20'));

    if (!Number.isSafeInteger(unitsPerStrip) || unitsPerStrip <= 0) {
      errors.push('units_per_strip must be a positive integer');
    }
    if (!Number.isSafeInteger(stripsPerBox) || stripsPerBox <= 0) {
      errors.push('strips_per_box must be a positive integer');
    }
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      errors.push('tax_rate must be 0–100');
    }
    if (!Number.isSafeInteger(reorderLevel) || reorderLevel < 0) {
      errors.push('reorder_level must be >= 0');
    }

    return {
      rowNumber: i + 2,
      brandName,
      saltName: get('salt_name'),
      saltStrength: get('salt_strength'),
      manufacturer: get('manufacturer', 'Unknown') || 'Unknown',
      rackLocation: get('rack_location', 'A-01') || 'A-01',
      rxType,
      barcode: get('barcode'),
      packUnit: get('pack_unit', 'Box') || 'Box',
      stripUnit: get('strip_unit', 'Strip') || 'Strip',
      baseUnit: get('base_unit', 'Tab') || 'Tab',
      unitsPerStrip: Number.isSafeInteger(unitsPerStrip) && unitsPerStrip > 0 ? unitsPerStrip : 10,
      stripsPerBox: Number.isSafeInteger(stripsPerBox) && stripsPerBox > 0 ? stripsPerBox : 10,
      taxRate: Number.isFinite(taxRate) && taxRate >= 0 ? taxRate : 0,
      reorderLevel: Number.isSafeInteger(reorderLevel) && reorderLevel >= 0 ? reorderLevel : 20,
      valid: errors.length === 0,
      errors,
    };
  });
}
