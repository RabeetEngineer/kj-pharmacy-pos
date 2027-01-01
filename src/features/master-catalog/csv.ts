export interface MasterMedicineCsvRow {
  brand_name: string;
  generic_salt: string;
  manufacturer: string;
  dosage_form: string;
  pack_size: string;
  barcode: string | null;
  reference_mrp: number;
  trade_price: number;
  gst_rate: number;
  schedule_type: string;
}

export const MASTER_CSV_TEMPLATE = [
  'brand_name,generic_salt,manufacturer,dosage_form,pack_size,barcode,reference_mrp,trade_price,gst_rate,schedule_type',
  'Panadol 500mg,Paracetamol,GSK Pakistan,Tablet,20x10,,600.00,510.00,0,STANDARD',
  'Augmentin 625mg,Amoxicillin + Clavulanic Acid,GSK Pakistan,Tablet,1x14,,485.00,412.25,0,Rx',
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

function toNonNegativeNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Memory-efficient parser supporting 25,000+ DRAP Pakistani medicine CSV rows.
 * Skips blank lines and rows missing brand_name.
 */
export function parseMasterMedicineCsv(csvText: string): {
  rows: MasterMedicineCsvRow[];
  skipped: number;
} {
  const lines = csvText.split(/\r?\n/);
  const rows: MasterMedicineCsvRow[] = [];
  let skipped = 0;

  let headerMap: Record<string, number> | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const cells = splitCsvLine(line);
    if (!headerMap) {
      headerMap = {};
      cells.forEach((h, idx) => {
        headerMap![h.toLowerCase().replace(/\s+/g, '_')] = idx;
      });
      continue;
    }

    const get = (key: string, fallbackIdx?: number): string => {
      const idx = headerMap?.[key];
      if (idx !== undefined && idx >= 0) return cells[idx] ?? '';
      if (fallbackIdx !== undefined) return cells[fallbackIdx] ?? '';
      return '';
    };

    const brandName = get('brand_name', 0).trim();
    if (!brandName) {
      skipped += 1;
      continue;
    }

    const barcodeRaw = get('barcode', 5).trim();
    const gstRaw = toNonNegativeNumber(get('gst_rate', 8), 0);

    rows.push({
      brand_name: brandName,
      generic_salt: get('generic_salt', 1).trim(),
      manufacturer: get('manufacturer', 2).trim() || 'Unknown',
      dosage_form: get('dosage_form', 3).trim() || 'Tablet',
      pack_size: get('pack_size', 4).trim() || '10x10',
      barcode: barcodeRaw || null,
      reference_mrp: toNonNegativeNumber(get('reference_mrp', 6), 0),
      trade_price: toNonNegativeNumber(get('trade_price', 7), 0),
      gst_rate: Math.min(100, gstRaw),
      schedule_type: get('schedule_type', 9).trim() || 'STANDARD',
    });
  }

  return { rows, skipped };
}

/**
 * Splits large arrays (e.g., 25,000 rows) into safe Supabase upsert chunks.
 */
export function chunkRows<T>(items: T[], chunkSize = 500): T[][] {
  if (chunkSize <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}
