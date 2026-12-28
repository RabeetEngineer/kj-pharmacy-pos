'use server';

import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface DbDemandEntry {
  id: string;
  medicine_name: string;
  generic_salt: string | null;
  requested_qty: number;
  customer_phone: string | null;
  note: string | null;
  status: 'PENDING' | 'ORDERED' | 'ARRIVED';
  created_at: string;
}

export async function fetchDemandBookAction(): Promise<{
  ok: boolean;
  entries?: DbDemandEntry[];
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('demand_book')
      .select('id, medicine_name, generic_salt, requested_qty, customer_phone, note, status, created_at')
      .eq('pharmacy_id', staff.pharmacyId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return { ok: false, error: error.message };
    return { ok: true, entries: (data ?? []) as DbDemandEntry[] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to load demand book.' };
  }
}

export async function addDemandBookDbAction(input: {
  medicineName: string;
  genericSalt?: string;
  requestedQty: number;
  customerPhone?: string;
  note?: string;
}): Promise<{ ok: boolean; entry?: DbDemandEntry; error?: string }> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('demand_book')
      .insert({
        pharmacy_id: staff.pharmacyId,
        medicine_name: input.medicineName.trim(),
        generic_salt: input.genericSalt?.trim() || null,
        requested_qty: Math.max(1, Math.floor(input.requestedQty)),
        customer_phone: input.customerPhone?.trim() || null,
        note: input.note?.trim() || null,
        status: 'PENDING',
        created_by: staff.staffProfileId,
      })
      .select('id, medicine_name, generic_salt, requested_qty, customer_phone, note, status, created_at')
      .single();
    if (error) return { ok: false, error: error.message };
    return { ok: true, entry: data as DbDemandEntry };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save demand entry.' };
  }
}

export async function deleteDemandBookDbAction(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from('demand_book')
      .delete()
      .eq('id', id)
      .eq('pharmacy_id', staff.pharmacyId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to delete demand entry.' };
  }
}
