'use client';

export interface OfflineSessionMeta {
  pharmacyId: string;
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  role: 'owner' | 'pharmacist' | 'cashier' | 'storekeeper';
  cachedAt: string;
}

const SESSION_META_KEY = 'kj_pos_session_meta_v1';

export function saveOfflineSessionMeta(meta: Omit<OfflineSessionMeta, 'cachedAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: OfflineSessionMeta = {
      ...meta,
      cachedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(SESSION_META_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineSessionMeta(): OfflineSessionMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineSessionMeta;
  } catch {
    return null;
  }
}

export function clearOfflineSessionMeta(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_META_KEY);
  } catch {
    // Ignore
  }
}
