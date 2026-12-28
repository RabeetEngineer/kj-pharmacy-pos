import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { toPaisa } from '@/lib/money';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { MedicineRow } from '@/features/inventory';
import type { CustomerRow } from '@/features/khata';
import { PosWorkspace } from '@/features/pos/PosWorkspace';

async function PosLoader() {
  const { user, staff } = await getAuthAndStaff();

  if (!user) {
    redirect('/login?next=/pos');
  }
  if (!staff) {
    redirect('/setup');
  }

  const supabase = await createSupabaseServerClient();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [{ data: pharmacyInfo }, { data: medsData }, { data: todaySalesData }, { data: customersData }] =
    await Promise.all([
      supabase
        .from('pharmacies')
        .select('license_number, phone, address, drug_license_type')
        .eq('id', staff.pharmacyId)
        .maybeSingle(),
      supabase
        .from('medicines')
        .select(
          `
          id, pharmacy_id, salt_id, brand_name, manufacturer, rack_location,
          schedule_type, rx_type, barcode, pack_unit, strip_unit, base_unit,
          units_per_strip, strips_per_box, tax_rate, reorder_level, is_active,
          generic_salts ( id, name, strength ),
          batches (
            id, pharmacy_id, medicine_id, batch_number, expiry_date,
            purchase_price, retail_price, qty_base_units, is_blocked, created_at
          )
          `,
        )
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('is_active', true)
        .order('brand_name', { ascending: true }),
      supabase
        .from('sales')
        .select('bill_type, net_payable')
        .eq('pharmacy_id', staff.pharmacyId)
        .gte('created_at', startOfDay.toISOString()),
      supabase
        .from('customers')
        .select('id, pharmacy_id, name, phone, address, credit_limit, current_balance, is_active, created_at')
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('is_active', true)
        .order('name', { ascending: true }),
    ]);

  const medicines = ((medsData ?? []) as unknown as Array<
    Omit<MedicineRow, 'generic_salts'> & {
      generic_salts:
        | { id: string; name: string; strength: string | null }
        | Array<{ id: string; name: string; strength: string | null }>
        | null;
    }
  >).map((row) => ({
    ...row,
    generic_salts: Array.isArray(row.generic_salts)
      ? (row.generic_salts[0] ?? null)
      : row.generic_salts,
    batches: Array.isArray(row.batches) ? row.batches : [],
  }));

  const initialTodaySalesPaisa = (todaySalesData ?? []).reduce((sum, s) => {
    const amt = toPaisa(s.net_payable ?? 0);
    return s.bill_type === 'RETURN' ? sum - amt : sum + amt;
  }, 0);

  return (
    <PosWorkspace
      pharmacyId={staff.pharmacyId}
      drugLicenseType={
        (pharmacyInfo?.drug_license_type as 'PHARMACY' | 'MEDICAL_STORE') ?? 'PHARMACY'
      }
      pharmacyName={staff.pharmacyName}
      branchName={staff.branchName}
      licenseNumber={(pharmacyInfo?.license_number as string | null) ?? null}
      phone={(pharmacyInfo?.phone as string | null) ?? null}
      address={(pharmacyInfo?.address as string | null) ?? null}
      cashierName={staff.fullName}
      counterCode={staff.counterCode}
      referenceDate={new Date().toISOString().slice(0, 10)}
      initialMedicines={medicines}
      initialCustomers={(customersData ?? []) as CustomerRow[]}
      initialTodaySalesPaisa={initialTodaySalesPaisa}
    />
  );
}

export default function PosPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading live POS workspace...
        </div>
      }
    >
      <PosLoader />
    </Suspense>
  );
}
