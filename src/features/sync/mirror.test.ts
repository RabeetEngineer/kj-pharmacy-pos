import { describe, expect, it } from 'vitest';
import type { MedicineRow } from '@/features/inventory';
import { applyPendingSalesToMedicines } from './mirror';
import type { PendingSaleRecord } from './queue';

const SAMPLE_MEDICINES: MedicineRow[] = [
  {
    id: 'med-1',
    pharmacy_id: 'ph-1',
    salt_id: null,
    brand_name: 'Panadol 500mg',
    manufacturer: 'GSK',
    rack_location: 'A-1',
    schedule_type: 'STANDARD',
    rx_type: 'OTC',
    barcode: null,
    pack_unit: 'Box',
    strip_unit: 'Strip',
    base_unit: 'Tab',
    units_per_strip: 10,
    strips_per_box: 10,
    tax_rate: 0,
    reorder_level: 10,
    is_active: true,
    generic_salts: null,
    batches: [
      {
        id: 'batch-1',
        pharmacy_id: 'ph-1',
        medicine_id: 'med-1',
        batch_number: 'B1',
        expiry_date: '2028-01-01',
        purchase_price: 2,
        retail_price: 3,
        qty_base_units: 100,
        is_blocked: false,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
  },
];

function makeSale(
  overrides: Partial<PendingSaleRecord> & { qty: number; billType?: 'SALE' | 'RETURN' },
): PendingSaleRecord {
  const billType = overrides.billType ?? 'SALE';
  return {
    clientTxId: overrides.clientTxId ?? 'tx-1',
    pharmacyId: 'ph-1',
    invoicePreview: 'OFF-C1-1234',
    netPayablePaisa: 3000,
    payload: {
      clientTxId: overrides.clientTxId ?? 'tx-1',
      counterCode: 'C1',
      billType,
      paymentMode: 'CASH',
      customerName: 'Walk-in',
      cashReceived: 50,
      items: [
        {
          medicineId: 'med-1',
          batchId: 'batch-1',
          qtyBaseUnits: overrides.qty,
          unitLabel: 'Tab',
          unitPrice: 3,
          discountPercent: 0,
          taxPercent: 0,
        },
      ],
    },
    status: overrides.status ?? 'PENDING',
    attempts: 0,
    lastError: null,
    syncedInvoiceNumber: null,
    createdAt: '2027-01-01T00:00:00Z',
  };
}

describe('applyPendingSalesToMedicines', () => {
  it('subtracts unsynced SALE quantities and ignores SYNCED sales', () => {
    const result = applyPendingSalesToMedicines(SAMPLE_MEDICINES, [
      makeSale({ clientTxId: 'tx-1', qty: 12, status: 'PENDING' }),
      makeSale({ clientTxId: 'tx-2', qty: 8, status: 'FAILED' }),
      makeSale({ clientTxId: 'tx-3', qty: 50, status: 'SYNCED' }),
    ]);

    expect(result[0].batches[0].qty_base_units).toBe(80);
  });

  it('adds back RETURN quantities and clamps at zero', () => {
    const returned = applyPendingSalesToMedicines(SAMPLE_MEDICINES, [
      makeSale({ clientTxId: 'tx-r', qty: 15, billType: 'RETURN', status: 'PENDING' }),
    ]);
    expect(returned[0].batches[0].qty_base_units).toBe(115);

    const clamped = applyPendingSalesToMedicines(SAMPLE_MEDICINES, [
      makeSale({ clientTxId: 'tx-huge', qty: 500, billType: 'SALE', status: 'PENDING' }),
    ]);
    expect(clamped[0].batches[0].qty_base_units).toBe(0);
  });
});
