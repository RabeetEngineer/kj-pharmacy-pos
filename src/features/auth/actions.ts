'use server';

import { redirect } from 'next/navigation';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface SetupActionState {
  error: string | null;
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}

/**
 * Creates the first Pharmacy and owner staff_profiles row for a newly signed-up user.
 * Uses SUPABASE_SERVICE_ROLE_KEY strictly on the server after verifying auth.getUser().
 */
export async function completeOwnerSetupAction(
  _prevState: SetupActionState,
  formData: FormData,
): Promise<SetupActionState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: 'Please sign in first before setting up your pharmacy.' };
  }

  const pharmacyName = String(formData.get('name') ?? '').trim();
  const branchName = String(formData.get('branch_name') ?? '').trim() || 'Main Branch';
  const licenseNumber = String(formData.get('license_number') ?? '').trim() || null;
  const phone = String(formData.get('phone') ?? '').trim() || null;
  const address = String(formData.get('address') ?? '').trim() || null;
  const fullName = String(formData.get('full_name') ?? '').trim() || 'Owner';
  const counterCode = String(formData.get('counter_code') ?? '').trim().toUpperCase() || 'C1';

  if (pharmacyName.length < 2) {
    return { error: 'Pharmacy name must be at least 2 characters.' };
  }

  const admin = createSupabaseAdminClient();

  // Guard against duplicate onboarding for the same auth user.
  const { data: existingProfile } = await admin
    .from('staff_profiles')
    .select('id, pharmacy_id')
    .eq('auth_user_id', user.id)
    .maybeSingle();

  if (existingProfile) {
    redirect('/inventory');
  }

  const { data: pharmacy, error: pharmacyError } = await admin
    .from('pharmacies')
    .insert({
      name: pharmacyName,
      branch_name: branchName,
      license_number: licenseNumber,
      phone,
      address,
      currency_code: 'PKR',
      is_active: true,
    })
    .select('id')
    .single();

  if (pharmacyError || !pharmacy) {
    return { error: pharmacyError?.message ?? 'Failed to create pharmacy record.' };
  }

  const { error: profileError } = await admin.from('staff_profiles').insert({
    pharmacy_id: pharmacy.id,
    auth_user_id: user.id,
    full_name: fullName,
    role: 'owner',
    counter_code: counterCode,
    is_active: true,
  });

  if (profileError) {
    // Roll back the pharmacy row so onboarding remains atomic and retryable.
    await admin.from('pharmacies').delete().eq('id', pharmacy.id);
    return { error: profileError.message };
  }

  await admin.from('audit_logs').insert({
    pharmacy_id: pharmacy.id,
    action: 'PHARMACY_ONBOARDED',
    entity_type: 'pharmacies',
    entity_id: pharmacy.id,
    reason: 'Initial owner setup completed',
    metadata: { auth_user_id: user.id, email: user.email ?? null },
  });

  redirect('/inventory');
}
