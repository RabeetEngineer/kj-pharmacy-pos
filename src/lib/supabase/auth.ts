import 'server-only';
import { connection } from 'next/server';
import { createSupabaseServerClient } from './server';

export interface StaffContext {
  authUserId: string;
  email: string | null;
  staffProfileId: string;
  pharmacyId: string;
  fullName: string;
  role: 'owner' | 'pharmacist' | 'cashier' | 'storekeeper';
  counterCode: string;
  pharmacyName: string;
  branchName: string;
}

export interface AuthLookupResult {
  user: { id: string; email: string | null } | null;
  staff: StaffContext | null;
}

/**
 * Looks up the current authenticated user and their active staff_profiles row.
 * Returns staff: null if the user is signed in but hasn't completed /setup yet.
 */
export async function getAuthAndStaff(): Promise<AuthLookupResult> {
  // Ensure Next.js 16 Cache Components never prerender session/JWT time checks.
  await connection();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, staff: null };
  }

  const { data: profile } = await supabase
    .from('staff_profiles')
    .select(
      'id, pharmacy_id, full_name, role, counter_code, pharmacies ( name, branch_name )',
    )
    .eq('auth_user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (!profile) {
    return {
      user: { id: user.id, email: user.email ?? null },
      staff: null,
    };
  }

  const pharmacyRel = Array.isArray(profile.pharmacies)
    ? profile.pharmacies[0]
    : profile.pharmacies;

  return {
    user: { id: user.id, email: user.email ?? null },
    staff: {
      authUserId: user.id,
      email: user.email ?? null,
      staffProfileId: profile.id as string,
      pharmacyId: profile.pharmacy_id as string,
      fullName: profile.full_name as string,
      role: profile.role as StaffContext['role'],
      counterCode: (profile.counter_code as string) || 'C1',
      pharmacyName: pharmacyRel?.name ?? 'KJ Pharmacy POS',
      branchName: pharmacyRel?.branch_name ?? 'Main Branch',
    },
  };
}
