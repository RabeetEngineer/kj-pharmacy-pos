import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { CustomerRow } from '@/features/khata';
import { KhataWorkspace } from '@/features/khata/KhataWorkspace';

async function KhataLoader() {
  const { user, staff } = await getAuthAndStaff();
  if (!user) redirect('/login?next=/khata');
  if (!staff) redirect('/setup');

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from('customers')
    .select('id, pharmacy_id, name, phone, address, credit_limit, current_balance, is_active, created_at')
    .eq('pharmacy_id', staff.pharmacyId)
    .eq('is_active', true)
    .order('name', { ascending: true });

  return (
    <KhataWorkspace
      pharmacyName={staff.pharmacyName}
      branchName={staff.branchName}
      userName={staff.fullName}
      counterCode={staff.counterCode}
      referenceDate={new Date().toISOString().slice(0, 10)}
      customers={(data ?? []) as CustomerRow[]}
    />
  );
}

export default function KhataPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading customer khata...
        </div>
      }
    >
      <KhataLoader />
    </Suspense>
  );
}
