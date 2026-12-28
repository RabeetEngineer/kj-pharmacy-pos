import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ExpiryCenter, type ExpiryBatchItem } from '@/features/expiry/ExpiryCenter';

async function ExpiryLoader() {
  const { user, staff } = await getAuthAndStaff();
  if (!user) redirect('/login?next=/expiry');
  if (!staff) redirect('/setup');

  const supabase = await createSupabaseServerClient();
  const referenceDate = new Date().toISOString().slice(0, 10);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() + 90);
  const cutoffIso = cutoff.toISOString().slice(0, 10);

  const { data } = await supabase
    .from('batches')
    .select(
      `
      id, medicine_id, batch_number, expiry_date, qty_base_units,
      purchase_price, retail_price, is_blocked,
      medicines ( brand_name, manufacturer, rx_type, rack_location, base_unit )
      `,
    )
    .eq('pharmacy_id', staff.pharmacyId)
    .gt('qty_base_units', 0)
    .or(`expiry_date.lte.${cutoffIso},is_blocked.eq.true`)
    .order('expiry_date', { ascending: true });

  const items: ExpiryBatchItem[] = (data ?? []).map((row) => {
    const med = Array.isArray(row.medicines) ? row.medicines[0] : row.medicines;
    return {
      batchId: row.id as string,
      medicineId: row.medicine_id as string,
      brandName: (med?.brand_name as string) ?? 'Medicine',
      manufacturer: (med?.manufacturer as string) ?? 'Unknown',
      rxType: ((med?.rx_type as 'Rx' | 'OTC') ?? 'OTC'),
      rack: (med?.rack_location as string) ?? '-',
      baseUnit: (med?.base_unit as string) ?? 'Tab',
      batchNumber: row.batch_number as string,
      expiryDate: row.expiry_date as string,
      qtyBaseUnits: row.qty_base_units as number,
      purchasePrice: row.purchase_price as number | string,
      retailPrice: row.retail_price as number | string,
      isBlocked: Boolean(row.is_blocked),
    };
  });

  return (
    <ExpiryCenter
      pharmacyName={staff.pharmacyName}
      branchName={staff.branchName}
      userName={staff.fullName}
      counterCode={staff.counterCode}
      referenceDate={referenceDate}
      items={items}
    />
  );
}

export default function ExpiryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading expiry control center...
        </div>
      }
    >
      <ExpiryLoader />
    </Suspense>
  );
}
