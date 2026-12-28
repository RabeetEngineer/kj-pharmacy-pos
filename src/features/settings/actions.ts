'use server';

import { revalidatePath } from 'next/cache';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { canManageStaff, type StaffRole } from './index';

export interface SettingsActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

export async function updatePharmacySettingsAction(input: {
  name: string;
  branchName: string;
  licenseNumber: string;
  drugLicenseType: 'PHARMACY' | 'MEDICAL_STORE';
  phone: string;
  address: string;
  fbrEnabled: boolean;
  fbrPosId: string;
}): Promise<SettingsActionResult> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized.' };

    const guard = canManageStaff(staff.role);
    if (!guard.allowed) return { ok: false, error: guard.reason };

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from('pharmacies')
      .update({
        name: input.name.trim() || staff.pharmacyName,
        branch_name: input.branchName.trim() || 'Main Branch',
        license_number: input.licenseNumber.trim() || null,
        drug_license_type: input.drugLicenseType,
        phone: input.phone.trim() || null,
        address: input.address.trim() || null,
        fbr_enabled: input.fbrEnabled,
        fbr_pos_id: input.fbrPosId.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', staff.pharmacyId);

    if (error) return { ok: false, error: error.message };

    await supabase.from('audit_logs').insert({
      pharmacy_id: staff.pharmacyId,
      actor_id: staff.staffProfileId,
      action: 'SETTINGS_UPDATED',
      entity_type: 'pharmacies',
      entity_id: staff.pharmacyId,
      reason: `Updated store settings (license=${input.drugLicenseType}, fbr=${input.fbrEnabled})`,
    });

    revalidatePath('/settings');
    revalidatePath('/pos');
    revalidatePath('/compliance');
    return { ok: true, message: 'Pharmacy settings saved.' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update settings.' };
  }
}

export async function createStaffMemberAction(input: {
  email: string;
  password: string;
  fullName: string;
  role: Exclude<StaffRole, 'owner'>;
  counterCode: string;
}): Promise<SettingsActionResult> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized.' };

    const guard = canManageStaff(staff.role);
    if (!guard.allowed) return { ok: false, error: guard.reason };

    if (!input.email.trim() || input.password.length < 6 || !input.fullName.trim()) {
      return { ok: false, error: 'Full name, email, and 6+ char password are required.' };
    }

    const admin = createSupabaseAdminClient();
    const { data: created, error: authErr } = await admin.auth.admin.createUser({
      email: input.email.trim(),
      password: input.password,
      email_confirm: true,
    });

    if (authErr || !created.user) {
      return { ok: false, error: authErr?.message ?? 'Could not create auth user.' };
    }

    const { error: profileErr } = await admin.from('staff_profiles').insert({
      pharmacy_id: staff.pharmacyId,
      auth_user_id: created.user.id,
      full_name: input.fullName.trim(),
      role: input.role,
      counter_code: input.counterCode.trim().toUpperCase() || 'C1',
      is_active: true,
    });

    if (profileErr) {
      await admin.auth.admin.deleteUser(created.user.id);
      return { ok: false, error: profileErr.message };
    }

    await admin.from('audit_logs').insert({
      pharmacy_id: staff.pharmacyId,
      actor_id: staff.staffProfileId,
      action: 'STAFF_CREATED',
      entity_type: 'staff_profiles',
      reason: `Created ${input.role} account for ${input.fullName.trim()}`,
      metadata: { email: input.email.trim(), role: input.role },
    });

    revalidatePath('/settings');
    return { ok: true, message: `Added staff member "${input.fullName.trim()}".` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to create staff member.' };
  }
}

export async function updateStaffMemberAction(input: {
  staffId: string;
  role?: StaffRole;
  isActive?: boolean;
}): Promise<SettingsActionResult> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized.' };

    const guard = canManageStaff(staff.role);
    if (!guard.allowed) return { ok: false, error: guard.reason };

    if (input.staffId === staff.staffProfileId && input.isActive === false) {
      return { ok: false, error: 'You cannot suspend your own owner account.' };
    }

    const supabase = await createSupabaseServerClient();
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.role) patch.role = input.role;
    if (typeof input.isActive === 'boolean') patch.is_active = input.isActive;

    const { error } = await supabase
      .from('staff_profiles')
      .update(patch)
      .eq('id', input.staffId)
      .eq('pharmacy_id', staff.pharmacyId);

    if (error) return { ok: false, error: error.message };

    await supabase.from('audit_logs').insert({
      pharmacy_id: staff.pharmacyId,
      actor_id: staff.staffProfileId,
      action: 'STAFF_UPDATED',
      entity_type: 'staff_profiles',
      entity_id: input.staffId,
      reason: `Updated staff member (${JSON.stringify(patch)})`,
    });

    revalidatePath('/settings');
    return { ok: true, message: 'Staff member updated.' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update staff.' };
  }
}
