/**
 * Inventory feature module (Phase 2: Batches, FEFO, low-stock & expiry alerts).
 */
export type ExpiryStatus = 'safe' | 'mid' | 'near' | 'expired';

export function getExpiryStatus(expiryDate: string, referenceDate: string): ExpiryStatus {
  const exp = new Date(`${expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceDate.slice(0, 10)}T00:00:00Z`).getTime();
  const days = Math.floor((exp - ref) / (1000 * 60 * 60 * 24));
  if (days < 0) return 'expired';
  if (days <= 90) return 'near';
  if (days <= 180) return 'mid';
  return 'safe';
}

export function getDaysToExpiry(expiryDate: string, referenceDate: string): number {
  const exp = new Date(`${expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceDate.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.floor((exp - ref) / (1000 * 60 * 60 * 24));
}
