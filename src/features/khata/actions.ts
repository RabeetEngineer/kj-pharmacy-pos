'use server';

import { revalidatePath } from 'next/cache';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { CustomerLedgerRow } from './index';

async function requireAuth() {
  const { user, staff } = await getAuthAndStaff();
  if (!user || !staff) {
    throw new Error('Unauthorized: please sign in.');
  }
  const supabase = await createSupabaseServerClient();
  return { supabase, staff };
}

export async function saveCustomerAction(input: {
  id?: string;
  name: string;
  phone?: string;
  address?: string;
  creditLimit: number;
  openingBalance?: number;
}): Promise<{ ok: boolean; error?: string; message?: string }> {
  try {
    const { supabase, staff } = await requireAuth();
    const name = input.name.trim();
    if (!name) return { ok: false, error: 'Customer name is required.' };

    if (input.id) {
      const { error } = await supabase
        .from('customers')
        .update({
          name,
          phone: input.phone?.trim() || null,
          address: input.address?.trim() || null,
          credit_limit: Math.max(0, input.creditLimit),
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.id)
        .eq('pharmacy_id', staff.pharmacyId);
      if (error) return { ok: false, error: error.message };
      revalidatePath('/khata');
      return { ok: true, message: `Updated customer "${name}".` };
    }

    const opening = Math.max(0, input.openingBalance ?? 0);
    const { data: customer, error } = await supabase
      .from('customers')
      .insert({
        pharmacy_id: staff.pharmacyId,
        name,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        credit_limit: Math.max(0, input.creditLimit),
        current_balance: opening,
        is_active: true,
      })
      .select('id')
      .single();

    if (error || !customer) return { ok: false, error: error?.message ?? 'Failed to add customer.' };

    if (opening > 0) {
      await supabase.from('customer_ledger').insert({
        pharmacy_id: staff.pharmacyId,
        customer_id: customer.id,
        entry_type: 'OPENING',
        debit_amount: opening,
        credit_amount: 0,
        balance_after: opening,
        note: 'Opening Udhaar balance',
        created_by: staff.staffProfileId,
      });
    }

    revalidatePath('/khata');
    revalidatePath('/admin');
    return { ok: true, message: `Added customer "${name}".` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save customer.' };
  }
}

export async function recordCustomerPaymentAction(input: {
  customerId: string;
  amount: number;
  paymentMethod: string;
  note?: string;
}): Promise<{ ok: boolean; error?: string; message?: string; balanceAfter?: number }> {
  try {
    const { supabase } = await requireAuth();
    const { data, error } = await supabase.rpc('record_customer_payment', {
      p_payload: {
        customer_id: input.customerId,
        amount: input.amount,
        payment_method: input.paymentMethod,
        note: input.note ?? null,
      },
    });
    if (error) return { ok: false, error: error.message };
    const row = data as { balance_after?: number | string };
    revalidatePath('/khata');
    revalidatePath('/admin');
    return {
      ok: true,
      message: `Recorded payment of PKR ${input.amount.toFixed(2)}.`,
      balanceAfter: Number(row.balance_after ?? 0),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Payment failed.' };
  }
}

export async function fetchCustomerLedgerAction(customerId: string): Promise<{
  ok: boolean;
  entries?: CustomerLedgerRow[];
  error?: string;
}> {
  try {
    const { supabase, staff } = await requireAuth();
    const { data, error } = await supabase
      .from('customer_ledger')
      .select(
        'id, customer_id, entry_type, debit_amount, credit_amount, balance_after, payment_method, note, created_at',
      )
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) return { ok: false, error: error.message };
    return { ok: true, entries: (data ?? []) as CustomerLedgerRow[] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to load ledger.' };
  }
}
