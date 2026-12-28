import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { toPaisa } from '@/lib/money';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { DrugLicenseType } from '@/features/compliance';
import {
  ComplianceWorkspace,
  type RxRegisterRow,
} from '@/features/compliance/ComplianceWorkspace';

async function ComplianceLoader() {
  const { user, staff } = await getAuthAndStaff();
  if (!user) redirect('/login?next=/compliance');
  if (!staff) redirect('/setup');

  const supabase = await createSupabaseServerClient();

  const [{ data: pharmacyInfo }, { data: registerData }, { data: salesTaxData }] =
    await Promise.all([
      supabase
        .from('pharmacies')
        .select('drug_license_type, fbr_enabled, fbr_pos_id')
        .eq('id', staff.pharmacyId)
        .maybeSingle(),
      supabase
        .from('prescription_registers')
        .select(
          `id, dispensed_at, batch_number, manufacturer, prescriber_name, patient_name,
           patient_phone, qty_base_units, balance_after, qualified_person_name,
           medicines ( brand_name )`,
        )
        .eq('pharmacy_id', staff.pharmacyId)
        .order('dispensed_at', { ascending: false })
        .limit(100),
      supabase
        .from('sales')
        .select('net_payable, tax_amount')
        .eq('pharmacy_id', staff.pharmacyId),
    ]);

  const registerRows: RxRegisterRow[] = (registerData ?? []).map((r) => {
    const med = Array.isArray(r.medicines) ? r.medicines[0] : r.medicines;
    return {
      id: r.id as string,
      dispensedAt: r.dispensed_at as string,
      medicineName: (med?.brand_name as string) ?? 'Medicine',
      batchNumber: r.batch_number as string,
      manufacturer: r.manufacturer as string,
      prescriberName: r.prescriber_name as string,
      patientName: r.patient_name as string,
      patientPhone: (r.patient_phone as string | null) ?? null,
      qtyBaseUnits: r.qty_base_units as number,
      balanceAfter: r.balance_after as number,
      qualifiedPersonName: r.qualified_person_name as string,
    };
  });

  let exemptSalesPaisa = 0;
  let taxedSalesPaisa = 0;
  let totalGstPaisa = 0;
  for (const s of salesTaxData ?? []) {
    const tax = toPaisa(s.tax_amount ?? 0);
    const net = toPaisa(s.net_payable ?? 0);
    totalGstPaisa += tax;
    if (tax > 0) taxedSalesPaisa += net;
    else exemptSalesPaisa += net;
  }

  return (
    <ComplianceWorkspace
      pharmacyName={staff.pharmacyName}
      branchName={staff.branchName}
      userName={staff.fullName}
      counterCode={staff.counterCode}
      drugLicenseType={((pharmacyInfo?.drug_license_type as DrugLicenseType) ?? 'PHARMACY')}
      fbrEnabled={Boolean(pharmacyInfo?.fbr_enabled)}
      fbrPosId={(pharmacyInfo?.fbr_pos_id as string | null) ?? null}
      registerRows={registerRows}
      taxStats={{
        exemptSalesPaisa,
        taxedSalesPaisa,
        totalGstPaisa,
        totalInvoices: (salesTaxData ?? []).length,
      }}
    />
  );
}

export default function CompliancePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading compliance &amp; recall center...
        </div>
      }
    >
      <ComplianceLoader />
    </Suspense>
  );
}
