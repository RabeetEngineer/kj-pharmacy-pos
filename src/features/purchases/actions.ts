'use server';

import { revalidatePath } from 'next/cache';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface SimpleResult {
  ok: boolean;
  error?: string;
  message?: string;
}

async function requireAuth() {
  const { user, staff } = await getAuthAndStaff();
  if (!user || !staff) {
    throw new Error('Unauthorized: please sign in.');
  }
  const supabase = await createSupabaseServerClient();
  return { supabase, staff };
}

export async function saveSupplierAction(input: {
  id?: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  ntnStrn?: string;
}): Promise<SimpleResult> {
  try {
    const { supabase, staff } = await requireAuth();
    const name = input.name.trim();
    if (!name) return { ok: false, error: 'Supplier name is required.' };

    const payload = {
      name,
      contact_person: input.contactPerson?.trim() || null,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      ntn_strn: input.ntnStrn?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    if (input.id) {
      const { error } = await supabase
        .from('suppliers')
        .update(payload)
        .eq('id', input.id)
        .eq('pharmacy_id', staff.pharmacyId);
      if (error) return { ok: false, error: error.message };
      revalidatePath('/purchases');
      return { ok: true, message: `Updated supplier "${name}".` };
    }

    const { error } = await supabase.from('suppliers').insert({
      ...payload,
      pharmacy_id: staff.pharmacyId,
      is_active: true,
    });
    if (error) return { ok: false, error: error.message };
    revalidatePath('/purchases');
    return { ok: true, message: `Added supplier "${name}".` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save supplier.' };
  }
}

export async function recordSupplierPaymentAction(input: {
  supplierId: string;
  amount: number;
  note?: string;
}): Promise<SimpleResult> {
  try {
    const { supabase, staff } = await requireAuth();
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { ok: false, error: 'Payment amount must be positive.' };
    }

    const { data: supplier, error: fetchErr } = await supabase
      .from('suppliers')
      .select('id, name, current_payable')
      .eq('id', input.supplierId)
      .eq('pharmacy_id', staff.pharmacyId)
      .single();

    if (fetchErr || !supplier) return { ok: false, error: 'Supplier not found.' };

    const currentPayable = Number(supplier.current_payable ?? 0);
    const nextPayable = Math.max(0, Math.round((currentPayable - input.amount) * 100) / 100);

    const { error } = await supabase
      .from('suppliers')
      .update({ current_payable: nextPayable, updated_at: new Date().toISOString() })
      .eq('id', input.supplierId)
      .eq('pharmacy_id', staff.pharmacyId);

    if (error) return { ok: false, error: error.message };

    await supabase.from('audit_logs').insert({
      pharmacy_id: staff.pharmacyId,
      actor_id: staff.staffProfileId,
      action: 'SUPPLIER_PAYMENT',
      entity_type: 'suppliers',
      entity_id: input.supplierId,
      reason: input.note?.trim() || `Paid PKR ${input.amount.toFixed(2)} to ${supplier.name}`,
      metadata: { amount: input.amount, balance_after: nextPayable },
    });

    revalidatePath('/purchases');
    revalidatePath('/admin');
    return { ok: true, message: `Recorded payment of PKR ${input.amount.toFixed(2)} to ${supplier.name}.` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Payment failed.' };
  }
}

export async function receivePurchaseInvoiceAction(input: {
  supplierId: string;
  invoiceNumber: string;
  purchaseDate: string;
  paidAmount: number;
  note?: string;
  items: Array<{
    medicineId: string;
    batchNumber: string;
    expiryDate: string;
    qtyBaseUnits: number;
    unitLabel: string;
    purchaseRate: number;
    retailRate: number;
    discountPercent: number;
    taxPercent: number;
  }>;
}): Promise<SimpleResult> {
  try {
    const { supabase } = await requireAuth();
    const { data, error } = await supabase.rpc('receive_purchase_invoice', {
      p_payload: {
        supplier_id: input.supplierId,
        invoice_number: input.invoiceNumber,
        purchase_date: input.purchaseDate,
        paid_amount: input.paidAmount,
        note: input.note ?? null,
        items: input.items.map((it) => ({
          medicine_id: it.medicineId,
          batch_number: it.batchNumber,
          expiry_date: it.expiryDate,
          qty_base_units: it.qtyBaseUnits,
          unit_label: it.unitLabel,
          purchase_rate: it.purchaseRate,
          retail_rate: it.retailRate,
          discount_percent: it.discountPercent,
          tax_percent: it.taxPercent,
        })),
      },
    });

    if (error) return { ok: false, error: error.message };
    const row = data as { invoice_number?: string; status?: string };

    revalidatePath('/purchases');
    revalidatePath('/inventory');
    revalidatePath('/expiry');
    revalidatePath('/admin');
    return {
      ok: true,
      message: `Saved GRN ${row.invoice_number ?? input.invoiceNumber} (${row.status ?? 'OK'}).`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to receive invoice.' };
  }
}

export async function processPurchaseReturnAction(input: {
  supplierId: string;
  batchId: string;
  qtyBaseUnits: number;
  debitNoteNumber: string;
  reason: string;
  note?: string;
}): Promise<SimpleResult> {
  try {
    const { supabase } = await requireAuth();
    const { data, error } = await supabase.rpc('process_purchase_return', {
      p_payload: {
        supplier_id: input.supplierId,
        batch_id: input.batchId,
        qty_base_units: input.qtyBaseUnits,
        debit_note_number: input.debitNoteNumber,
        reason: input.reason,
        note: input.note ?? null,
      },
    });

    if (error) return { ok: false, error: error.message };
    const row = data as { debit_note_number?: string; total_amount?: number | string };

    revalidatePath('/purchases');
    revalidatePath('/inventory');
    revalidatePath('/expiry');
    revalidatePath('/admin');
    return {
      ok: true,
      message: `Processed Debit Note ${row.debit_note_number ?? input.debitNoteNumber} (PKR ${Number(row.total_amount ?? 0).toFixed(2)}).`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to process return.' };
  }
}
