import { describe, expect, it } from 'vitest';
import { transitionPendingSale, type PendingSaleRecord } from './queue';

const BASE_RECORD: PendingSaleRecord = {
  clientTxId: 'tx-offline-1',
  pharmacyId: 'pharm-1',
  invoicePreview: 'OFF-1234',
  netPayablePaisa: 45000,
  payload: {
    clientTxId: 'tx-offline-1',
    counterCode: 'C1',
    billType: 'SALE',
    paymentMode: 'CASH',
    customerName: 'Walk-in Patient',
    cashReceived: 500,
    items: [],
  },
  status: 'PENDING',
  attempts: 0,
  lastError: null,
  syncedInvoiceNumber: null,
  createdAt: '2026-12-28T08:00:00Z',
};

describe('offline sync queue state transitions', () => {
  it('transitions PENDING -> SYNCING -> SYNCED cleanly', () => {
    const syncing = transitionPendingSale(BASE_RECORD, { type: 'SYNCING' });
    expect(syncing.status).toBe('SYNCING');
    expect(syncing.attempts).toBe(1);

    const synced = transitionPendingSale(syncing, {
      type: 'SYNCED',
      invoiceNumber: 'C1-0042',
    });
    expect(synced.status).toBe('SYNCED');
    expect(synced.syncedInvoiceNumber).toBe('C1-0042');
    expect(synced.lastError).toBeNull();
  });

  it('transitions PENDING -> FAILED retaining payload and error for conflict review', () => {
    const syncing = transitionPendingSale(BASE_RECORD, { type: 'SYNCING' });
    const failed = transitionPendingSale(syncing, {
      type: 'FAILED',
      error: 'INSUFFICIENT_STOCK: batch PN-27A',
    });
    expect(failed.status).toBe('FAILED');
    expect(failed.lastError).toContain('INSUFFICIENT_STOCK');
    expect(failed.payload.clientTxId).toBe('tx-offline-1'); // zero data loss
  });
});
