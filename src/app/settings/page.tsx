import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { AuditLogRow, PharmacySettingsRow, StaffRow } from '@/features/settings';
import { SettingsWorkspace } from '@/features/settings/SettingsWorkspace';

async function SettingsLoader() {
  const { user, staff } = await getAuthAndStaff();
  if (!user) redirect('/login?next=/settings');
  if (!staff) redirect('/setup');

  const supabase = await createSupabaseServerClient();

  const [{ data: pharmacyData }, { data: staffData }, { data: auditData }] = await Promise.all([
    supabase
      .from('pharmacies')
      .select('id, name, branch_name, license_number, drug_license_type, phone, address, fbr_enabled, fbr_pos_id')
      .eq('id', staff.pharmacyId)
      .single(),
    supabase
      .from('staff_profiles')
      .select('id, auth_user_id, full_name, role, counter_code, is_active, created_at')
      .eq('pharmacy_id', staff.pharmacyId)
      .order('created_at', { ascending: true }),
    supabase
      .from('audit_logs')
      .select('id, action, entity_type, reason, metadata, created_at, staff_profiles ( full_name )')
      .eq('pharmacy_id', staff.pharmacyId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const pharmacy: PharmacySettingsRow = (pharmacyData as PharmacySettingsRow) ?? {
    id: staff.pharmacyId,
    name: staff.pharmacyName,
    branch_name: staff.branchName,
    license_number: null,
    drug_license_type: 'PHARMACY',
    phone: null,
    address: null,
    fbr_enabled: false,
    fbr_pos_id: null,
  };

  const auditLogs: AuditLogRow[] = (auditData ?? []).map((row) => {
    const profile = Array.isArray(row.staff_profiles) ? row.staff_profiles[0] : row.staff_profiles;
    return {
      id: row.id as string,
      action: row.action as string,
      entity_type: row.entity_type as string,
      reason: (row.reason as string | null) ?? null,
      metadata: (row.metadata as Record<string, unknown>) ?? {},
      created_at: row.created_at as string,
      staff_profiles: profile ? { full_name: profile.full_name as string } : null,
    };
  });

  return (
    <SettingsWorkspace
      pharmacy={pharmacy}
      currentUserRole={staff.role}
      userName={staff.fullName}
      counterCode={staff.counterCode}
      staffList={(staffData ?? []) as StaffRow[]}
      auditLogs={auditLogs}
    />
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading settings...
        </div>
      }
    >
      <SettingsLoader />
    </Suspense>
  );
}
