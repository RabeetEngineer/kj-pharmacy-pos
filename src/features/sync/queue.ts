import type { CompleteSalePayload } from '@/features/pos/actions';

export type SyncQueueStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED';

export interface PendingSaleRecord {
  clientTxId: string;
  pharmacyId: string;
  invoicePreview: string;
  netPayablePaisa: number;
  payload: CompleteSalePayload;
  status: SyncQueueStatus;
  attempts: number;
  lastError: string | null;
  syncedInvoiceNumber: string | null;
  createdAt: string;
}

/**
 * Pure state transition helper for offline sale sync attempts.
 * Guarantees failed/conflicted sales remain retained with error context (zero data loss).
 */
export function transitionPendingSale(
  record: PendingSaleRecord,
  outcome:
    | { type: 'SYNCING' }
    | { type: 'SYNCED'; invoiceNumber: string }
    | { type: 'FAILED'; error: string },
): PendingSaleRecord {
  if (outcome.type === 'SYNCING') {
    return {
      ...record,
      status: 'SYNCING',
      attempts: record.attempts + 1,
    };
  }
  if (outcome.type === 'SYNCED') {
    return {
      ...record,
      status: 'SYNCED',
      lastError: null,
      syncedInvoiceNumber: outcome.invoiceNumber,
    };
  }
  return {
    ...record,
    status: 'FAILED',
    lastError: outcome.error,
  };
}
