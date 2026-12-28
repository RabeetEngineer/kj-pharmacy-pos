import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { InventoryWorkspace } from '@/features/inventory/InventoryWorkspace';
import type { GenericSaltRow, MedicineRow } from '@/features/inventory';

async function InventoryLoader() {
  const { user, staff } = await getAuthAndStaff();

  if (!user) {
    redirect('/login?next=/inventory');
  }
  if (!staff) {
    redirect('/setup');
  }

  const supabase = await createSupabaseServerClient();

  const [{ data: medicinesData }, { data: saltsData }] = await Promise.all([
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
      .from('generic_salts')
      .select('id, pharmacy_id, name, strength, therapeutic_class, is_active')
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('is_active', true)
      .order('name', { ascending: true }),
  ]);

  const medicines = ((medicinesData ?? []) as unknown as Array<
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

  const salts = (saltsData ?? []) as GenericSaltRow[];
  const referenceDate = new Date().toISOString().slice(0, 10);

  return (
    <InventoryWorkspace
      pharmacyName={staff.pharmacyName}
      branchName={staff.branchName}
      cashierName={staff.fullName}
      counterCode={staff.counterCode}
      referenceDate={referenceDate}
      medicines={medicines}
      salts={salts}
    />
  );
}

export default function InventoryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading live inventory...
        </div>
      }
    >
      <InventoryLoader />
    </Suspense>
  );
}
