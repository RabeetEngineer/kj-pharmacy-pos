'use server';

import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface RecallTraceResult {
  ok: boolean;
  batchNumber: string;
  remainingBatches: Array<{
    medicineName: string;
    expiryDate: string;
    qtyBaseUnits: number;
    isBlocked: boolean;
  }>;
  dispensedSales: Array<{
    invoiceNumber: string;
    soldAt: string;
    customerName: string;
    customerPhone: string | null;
    medicineName: string;
    qtyBaseUnits: number;
  }>;
  error?: string;
}

export async function traceBatchRecallAction(rawBatchNumber: string): Promise<RecallTraceResult> {
  const batchNumber = rawBatchNumber.trim().toUpperCase();
  if (!batchNumber) {
    return { ok: false, batchNumber: '', remainingBatches: [], dispensedSales: [], error: 'Enter a batch number.' };
  }

  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) {
      return { ok: false, batchNumber, remainingBatches: [], dispensedSales: [], error: 'Unauthorized' };
    }

    const supabase = await createSupabaseServerClient();
    const { data: batches, error: bErr } = await supabase
      .from('batches')
      .select('id, expiry_date, qty_base_units, is_blocked, medicines ( brand_name )')
      .eq('pharmacy_id', staff.pharmacyId)
      .ilike('batch_number', batchNumber);

    if (bErr) {
      return { ok: false, batchNumber, remainingBatches: [], dispensedSales: [], error: bErr.message };
    }

    const batchIds = (batches ?? []).map((b) => b.id as string);
    const remainingBatches = (batches ?? []).map((b) => {
      const med = Array.isArray(b.medicines) ? b.medicines[0] : b.medicines;
      return {
        medicineName: (med?.brand_name as string) ?? 'Medicine',
        expiryDate: b.expiry_date as string,
        qtyBaseUnits: b.qty_base_units as number,
        isBlocked: Boolean(b.is_blocked),
      };
    });

    if (batchIds.length === 0) {
      return { ok: true, batchNumber, remainingBatches: [], dispensedSales: [] };
    }

    const { data: saleItems, error: siErr } = await supabase
      .from('sale_items')
      .select(
        'qty_base_units, created_at, medicines ( brand_name ), sales ( invoice_number, customer_name, customer_phone )',
      )
      .eq('pharmacy_id', staff.pharmacyId)
      .in('batch_id', batchIds)
      .order('created_at', { ascending: false });

    if (siErr) {
      return { ok: false, batchNumber, remainingBatches, dispensedSales: [], error: siErr.message };
    }

    const dispensedSales = (saleItems ?? []).map((si) => {
      const med = Array.isArray(si.medicines) ? si.medicines[0] : si.medicines;
      const sale = Array.isArray(si.sales) ? si.sales[0] : si.sales;
      return {
        invoiceNumber: (sale?.invoice_number as string) ?? '-',
        soldAt: si.created_at as string,
        customerName: (sale?.customer_name as string) ?? 'Walk-in Patient',
        customerPhone: (sale?.customer_phone as string | null) ?? null,
        medicineName: (med?.brand_name as string) ?? 'Medicine',
        qtyBaseUnits: si.qty_base_units as number,
      };
    });

    return { ok: true, batchNumber, remainingBatches, dispensedSales };
  } catch (err) {
    return {
      ok: false,
      batchNumber,
      remainingBatches: [],
      dispensedSales: [],
      error: err instanceof Error ? err.message : 'Recall trace failed.',
    };
  }
}
