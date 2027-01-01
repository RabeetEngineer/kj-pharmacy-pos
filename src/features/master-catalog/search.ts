export interface SearchableMasterMedicine {
  id: string;
  brand_name: string;
  generic_salt: string;
  manufacturer: string;
  barcode: string | null;
}

/**
 * Google-like prefix-first ranking for DRAP master medicine autocomplete.
 * Priority:
 *   0 — exact brand match
 *   1 — brand starts with query (e.g., "pan" -> "Panadol...")
 *   2 — generic salt starts with query
 *   3 — word boundary inside brand starts with query
 *   4 — substring match anywhere
 */
export function rankMasterMatches<T extends SearchableMasterMedicine>(
  rows: T[],
  rawQuery: string,
): T[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return rows;

  const score = (r: T): number => {
    const brand = r.brand_name.toLowerCase();
    const salt = r.generic_salt.toLowerCase();
    if (brand === q) return 0;
    if (brand.startsWith(q)) return 1;
    if (salt.startsWith(q)) return 2;
    if (brand.includes(` ${q}`)) return 3;
    return 4;
  };

  return [...rows].sort((a, b) => {
    const diff = score(a) - score(b);
    if (diff !== 0) return diff;
    return a.brand_name.localeCompare(b.brand_name);
  });
}

export function filterLocalMasterMatches<T extends SearchableMasterMedicine>(
  rows: T[],
  rawQuery: string,
  limit = 12,
): T[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const filtered = rows.filter(
    (r) =>
      r.brand_name.toLowerCase().includes(q) ||
      r.generic_salt.toLowerCase().includes(q) ||
      r.manufacturer.toLowerCase().includes(q) ||
      (r.barcode ?? '').toLowerCase().includes(q),
  );
  return rankMasterMatches(filtered, q).slice(0, limit);
}
