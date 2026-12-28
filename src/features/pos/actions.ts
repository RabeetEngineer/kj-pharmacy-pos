'use server';

import { toPaisa } from '@/lib/money';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { BatchRow, MedicineRow } from '@/features/inventory';
import { parseRpcConflictError } from './helpers';

export interface CompleteSalePayload {
  clientTxId: string;
  counterCode: string;
  billType: 'SALE' | 'RETURN';
  paymentMode: 'CASH' | 'CARD' | 'UDHAAR' | 'SPLIT';
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  prescriberName?: string;
  cashReceived: number;
  items: Array<{
    medicineId: string;
    batchId: string;
    qtyBaseUnits: number;
    unitLabel: string;
    unitPrice: number;
    discountPercent: number;
    taxPercent: number;
  }>;
}

export interface CompleteSaleResult {
  ok: boolean;
  duplicate?: boolean;
  saleId?: string;
  invoiceNumber?: string;
  netPayablePaisa?: number;
  cashReceivedPaisa?: number;
  changeAmountPaisa?: number;
  createdAt?: string;
  updatedBatches?: Array<{
    batchId: string;
    medicineId: string;
    qtyBaseUnits: number;
  }>;
  conflict?: {
    code: 'INSUFFICIENT_STOCK' | 'BATCH_BLOCKED' | 'BATCH_EXPIRED' | 'OTHER';
    medicineId?: string;
    batchNumber?: string;
  };
  error?: string;
}

export async function completeSaleAction(
  payload: CompleteSalePayload,
): Promise<CompleteSaleResult> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) {
      return { ok: false, error: 'Unauthorized: please sign in again.' };
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc('complete_pharmacy_sale', {
      p_payload: {
        client_tx_id: payload.clientTxId,
        counter_code: payload.counterCode || staff.counterCode,
        bill_type: payload.billType,
        payment_mode: payload.paymentMode,
        customer_id: payload.customerId ?? null,
        customer_name: payload.customerName,
        customer_phone: payload.customerPhone ?? null,
        prescriber_name: payload.prescriberName ?? null,
        cash_received: payload.cashReceived,
        items: payload.items.map((item) => ({
          medicine_id: item.medicineId,
          batch_id: item.batchId,
          qty_base_units: item.qtyBaseUnits,
          unit_label: item.unitLabel,
          unit_price: item.unitPrice,
          discount_percent: item.discountPercent,
          tax_percent: item.taxPercent,
        })),
      },
    });

    if (error) {
      const parsed = parseRpcConflictError(error.message);
      return {
        ok: false,
        error: parsed.friendlyMessage,
        conflict: {
          code: parsed.code,
          medicineId: parsed.medicineId,
          batchNumber: parsed.batchNumber,
        },
      };
    }

    const row = data as {
      duplicate?: boolean;
      sale_id?: string;
      invoice_number?: string;
      net_payable?: number | string;
      cash_received?: number | string;
      change_amount?: number | string;
      created_at?: string;
      updated_batches?: Array<{
        batch_id: string;
        medicine_id: string;
        qty_base_units: number;
      }>;
    };

    return {
      ok: true,
      duplicate: Boolean(row.duplicate),
      saleId: row.sale_id,
      invoiceNumber: row.invoice_number,
      netPayablePaisa: toPaisa(row.net_payable ?? 0),
      cashReceivedPaisa: toPaisa(row.cash_received ?? 0),
      changeAmountPaisa: toPaisa(row.change_amount ?? 0),
      createdAt: row.created_at,
      updatedBatches: (row.updated_batches ?? []).map((b) => ({
        batchId: b.batch_id,
        medicineId: b.medicine_id,
        qtyBaseUnits: b.qty_base_units,
      })),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Checkout failed.',
    };
  }
}

/**
 * Targeted conflict recovery: fetches fresh batches ONLY for one affected medicine_id.
 */
export async function fetchMedicineBatchesAction(medicineId: string): Promise<{
  ok: boolean;
  batches?: BatchRow[];
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) {
      return { ok: false, error: 'Unauthorized' };
    }
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('batches')
      .select(
        'id, pharmacy_id, medicine_id, batch_number, expiry_date, purchase_price, retail_price, qty_base_units, is_blocked, created_at',
      )
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('medicine_id', medicineId)
      .order('expiry_date', { ascending: true });

    if (error) return { ok: false, error: error.message };
    return { ok: true, batches: (data ?? []) as BatchRow[] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to refresh batches.' };
  }
}

/**
 * Manual full sync triggered ONLY by the user clicking the Sync button.
 */
export async function refreshPosCatalogAction(): Promise<{
  ok: boolean;
  medicines?: MedicineRow[];
  todaySalesPaisa?: number;
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [{ data: medsData, error: medErr }, { data: salesData }] = await Promise.all([
      supabase
        .from('medicines')
        .select(
          `
          id, pharmacy_id, salt_id, brand_name, manufacturer, rack_location,
          schedule_type, rx_type, barcode, pack_unit, strip_unit, base_unit,
          units_per_strip, strips_per_box, tax_rate, reorder_level, is_active,
          generic_salts ( id, name, strength ),
          batches (
            id, pharmacy_id, medicine_id, batch_number, expiry_date,
            purchase_price, retail_price, qty_base_units, is_blocked, created_at
          )
          `,
        )
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('is_active', true)
        .order('brand_name', { ascending: true }),
      supabase
        .from('sales')
        .select('bill_type, net_payable')
        .eq('pharmacy_id', staff.pharmacyId)
        .gte('created_at', startOfDay.toISOString()),
    ]);

    if (medErr) return { ok: false, error: medErr.message };

    const medicines = ((medsData ?? []) as unknown as Array<
      Omit<MedicineRow, 'generic_salts'> & {
        generic_salts:
          | { id: string; name: string; strength: string | null }
          | Array<{ id: string; name: string; strength: string | null }>
          | null;
      }
    >).map((row) => ({
      ...row,
      generic_salts: Array.isArray(row.generic_salts)
        ? (row.generic_salts[0] ?? null)
        : row.generic_salts,
      batches: Array.isArray(row.batches) ? row.batches : [],
    }));

    const todaySalesPaisa = (salesData ?? []).reduce((sum, s) => {
      const amt = toPaisa(s.net_payable ?? 0);
      return s.bill_type === 'RETURN' ? sum - amt : sum + amt;
    }, 0);

    return { ok: true, medicines, todaySalesPaisa };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sync failed.' };
  }
}

export interface CashBookSummary {
  cashPaisa: number;
  cardPaisa: number;
  udhaarPaisa: number;
  returnsPaisa: number;
  netSalesPaisa: number;
  invoiceCount: number;
}

export async function fetchCashBookAction(): Promise<{
  ok: boolean;
  summary?: CashBookSummary;
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
      .from('sales')
      .select('payment_mode, bill_type, net_payable')
      .eq('pharmacy_id', staff.pharmacyId)
      .gte('created_at', startOfDay.toISOString());

    if (error) return { ok: false, error: error.message };

    let cashPaisa = 0;
    let cardPaisa = 0;
    let udhaarPaisa = 0;
    let returnsPaisa = 0;
    let netSalesPaisa = 0;

    for (const row of data ?? []) {
      const amt = toPaisa(row.net_payable ?? 0);
      if (row.bill_type === 'RETURN') {
        returnsPaisa += amt;
        netSalesPaisa -= amt;
      } else {
        netSalesPaisa += amt;
        if (row.payment_mode === 'CARD') cardPaisa += amt;
        else if (row.payment_mode === 'UDHAAR') udhaarPaisa += amt;
        else cashPaisa += amt;
      }
    }

    return {
      ok: true,
      summary: {
        cashPaisa,
        cardPaisa,
        udhaarPaisa,
        returnsPaisa,
        netSalesPaisa,
        invoiceCount: (data ?? []).length,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to load Cash Book.' };
  }
}

export interface RecentBillRow {
  id: string;
  invoiceNumber: string;
  billType: 'SALE' | 'RETURN';
  paymentMode: string;
  customerName: string;
  prescriberName: string | null;
  grossPaisa: number;
  discountPaisa: number;
  taxPaisa: number;
  netPayablePaisa: number;
  cashReceivedPaisa: number;
  changeAmountPaisa: number;
  createdAt: string;
  items: Array<{
    medicineName: string;
    batchNumber: string;
    expiryDate: string;
    unitLabel: string;
    qtyBaseUnits: number;
    unitPricePaisa: number;
    discountPercent: number;
    lineTotalPaisa: number;
  }>;
}

export async function fetchRecentBillsAction(): Promise<{
  ok: boolean;
  bills?: RecentBillRow[];
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
      .from('sales')
      .select(
        `
        id, invoice_number, bill_type, payment_mode, customer_name, prescriber_name,
        gross_amount, discount_amount, tax_amount, net_payable, cash_received, change_amount, created_at,
        sale_items (
          qty_base_units, unit_label, unit_price, discount_percent, line_total,
          medicines ( brand_name ),
          batches ( batch_number, expiry_date )
        )
        `,
      )
      .eq('pharmacy_id', staff.pharmacyId)
      .gte('created_at', startOfDay.toISOString())
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) return { ok: false, error: error.message };

    const bills: RecentBillRow[] = (data ?? []).map((s) => {
      const rawItems = Array.isArray(s.sale_items) ? s.sale_items : [];
      return {
        id: s.id as string,
        invoiceNumber: s.invoice_number as string,
        billType: s.bill_type as 'SALE' | 'RETURN',
        paymentMode: s.payment_mode as string,
        customerName: s.customer_name as string,
        prescriberName: (s.prescriber_name as string | null) ?? null,
        grossPaisa: toPaisa(s.gross_amount ?? 0),
        discountPaisa: toPaisa(s.discount_amount ?? 0),
        taxPaisa: toPaisa(s.tax_amount ?? 0),
        netPayablePaisa: toPaisa(s.net_payable ?? 0),
        cashReceivedPaisa: toPaisa(s.cash_received ?? 0),
        changeAmountPaisa: toPaisa(s.change_amount ?? 0),
        createdAt: s.created_at as string,
        items: rawItems.map((it) => {
          const med = Array.isArray(it.medicines) ? it.medicines[0] : it.medicines;
          const batch = Array.isArray(it.batches) ? it.batches[0] : it.batches;
          return {
            medicineName: (med?.brand_name as string) ?? 'Medicine',
            batchNumber: (batch?.batch_number as string) ?? '-',
            expiryDate: (batch?.expiry_date as string) ?? '',
            unitLabel: (it.unit_label as string) ?? 'Tab',
            qtyBaseUnits: (it.qty_base_units as number) ?? 0,
            unitPricePaisa: toPaisa(it.unit_price ?? 0),
            discountPercent: Number(it.discount_percent ?? 0),
            lineTotalPaisa: toPaisa(it.line_total ?? 0),
          };
        }),
      };
    });

    return { ok: true, bills };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to load recent bills.' };
  }
}
