/**
 * Offline Sync feature module (Phase 4: IndexedDB outbox + idempotent Supabase sync).
 */
export type SyncConnectionState = 'online' | 'syncing' | 'offline';
