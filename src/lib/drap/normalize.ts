export interface DrapNormalizedRow {
  brand_name: string;
  generic_salt: string;
  drap_reg_no: string;
  manufacturer: string;
  license_no: string;
  category: string;
  pack_size: string;
  reference_mrp: number;
  trade_price: number;
  gst_rate: number;
  dosage_form: string;
  schedule_type: string;
  effective_from: string;
}

/**
 * Cleans PKR price strings like "Rs 3,257.96", "PKR 1,250", or "485.50/-" -> numeric float.
 */
export function normalizeDrapPrice(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : 0;
  }
  if (!raw) return 0;
  const cleaned = String(raw)
    .replace(/rs\.?|pkr|\/-|,/gi, '')
    .replace(/[^\d.]/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

/**
 * Preserves leading zeros on DRAP registration numbers (e.g., "000123" stays "000123").
 */
export function normalizeDrapRegNo(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim().replace(/^'+/, '');
}

/**
 * Infers dosage form from brand/category text without losing fidelity.
 */
export function inferDosageForm(text: string): string {
  const s = text.toLowerCase();
  if (s.includes('syrup') || s.includes('syp')) return 'Syrup';
  if (s.includes('suspension') || s.includes('susp')) return 'Suspension';
  if (s.includes('injection') || s.includes('inj') || s.includes('vial') || s.includes('amp')) return 'Injection';
  if (s.includes('capsule') || s.includes('cap')) return 'Capsule';
  if (s.includes('drop')) return 'Drops';
  if (s.includes('cream') || s.includes('ointment') || s.includes('gel')) return 'Topical';
  if (s.includes('inhaler') || s.includes('spray')) return 'Inhaler';
  if (s.includes('sachet')) return 'Sachet';
  return 'Tablet';
}

export function normalizeDrapRecord(input: {
  brand_name?: string;
  composition?: string;
  generic_salt?: string;
  reg_number?: string;
  drap_reg_no?: string;
  manufacturer?: string;
  license_no?: string;
  category?: string;
  pack_size?: string;
  price_pkr?: string | number;
  reference_mrp?: string | number;
  effective_from?: string;
}): DrapNormalizedRow | null {
  const brand = (input.brand_name ?? '').trim().replace(/\s+/g, ' ');
  if (!brand) return null;

  const regNo = normalizeDrapRegNo(input.drap_reg_no ?? input.reg_number);
  const mrp = normalizeDrapPrice(input.reference_mrp ?? input.price_pkr);
  const category = (input.category ?? '').trim() || 'GENERAL';
  const packSize = (input.pack_size ?? '').trim().replace(/\s+/g, ' ') || '10x10';
  const effectiveRaw = (input.effective_from ?? '').trim();
  const effectiveFrom = /^\d{4}-\d{2}-\d{2}$/.test(effectiveRaw) ? effectiveRaw : '';

  return {
    brand_name: brand,
    generic_salt: (input.generic_salt ?? input.composition ?? '').trim().replace(/\s+/g, ' '),
    drap_reg_no: regNo,
    manufacturer: (input.manufacturer ?? '').trim().replace(/\s+/g, ' ') || 'Unknown',
    license_no: normalizeDrapRegNo(input.license_no),
    category,
    pack_size: packSize,
    reference_mrp: mrp,
    trade_price: Math.round(mrp * 0.85 * 100) / 100,
    gst_rate: 0,
    dosage_form: inferDosageForm(`${brand} ${category}`),
    schedule_type: /controlled|narcotic|psychotropic/i.test(category) ? 'SCHEDULE_G' : 'STANDARD',
    effective_from: effectiveFrom,
  };
}

/**
 * Splits normalized rows into safe chunks for bulk CSV / Supabase upsert.
 */
export function chunkDrapRows<T>(rows: T[], chunkSize = 500): T[][] {
  if (chunkSize <= 0) return [rows];
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += chunkSize) {
    chunks.push(rows.slice(i, i + chunkSize));
  }
  return chunks;
}
