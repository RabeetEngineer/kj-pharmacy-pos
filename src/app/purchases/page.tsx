import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { MedicineRow } from '@/features/inventory';
import type { PurchaseReturnRow, PurchaseRow, SupplierRow } from '@/features/purchases';
import { PurchasesWorkspace } from '@/features/purchases/PurchasesWorkspace';

async function PurchasesLoader({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; batchId?: string }>;
}) {
  const { user, staff } = await getAuthAndStaff();
  if (!user) redirect('/login?next=/purchases');
  if (!staff) redirect('/setup');

  const params = await searchParams;
  const supabase = await createSupabaseServerClient();

  const [{ data: suppliersData }, { data: medsData }, { data: purchasesData }, { data: returnsData }] =
    await Promise.all([
      supabase
        .from('suppliers')
        .select('id, pharmacy_id, name, contact_person, phone, address, ntn_strn, current_payable, is_active, created_at')
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('medicines')
        .select(
          `id, pharmacy_id, salt_id, brand_name, manufacturer, rack_location, schedule_type, rx_type, barcode,
           pack_unit, strip_unit, base_unit, units_per_strip, strips_per_box, tax_rate, reorder_level, is_active,
           generic_salts ( id, name, strength ),
           batches ( id, pharmacy_id, medicine_id, batch_number, expiry_date, purchase_price, retail_price, qty_base_units, is_blocked, created_at )`,
        )
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('is_active', true)
        .order('brand_name', { ascending: true }),
      supabase
        .from('purchases')
        .select('id, supplier_id, invoice_number, purchase_date, net_total, paid_amount, due_amount, status, suppliers ( name )')
        .eq('pharmacy_id', staff.pharmacyId)
        .order('created_at', { ascending: false })
        .limit(40),
      supabase
        .from('purchase_returns')
        .select('id, debit_note_number, qty_base_units, total_amount, reason, created_at, suppliers ( name ), medicines ( brand_name ), batches ( batch_number )')
        .eq('pharmacy_id', staff.pharmacyId)
        .order('created_at', { ascending: false })
        .limit(40),
    ]);

  const medicines = ((medsData ?? []) as unknown as Array<
    Omit<MedicineRow, 'generic_salts'> & {
      generic_salts: { id: string; name: string; strength: string | null } | Array<{ id: string; name: string; strength: string | null }> | null;
    }
  >).map((row) => ({
    ...row,
    generic_salts: Array.isArray(row.generic_salts) ? (row.generic_salts[0] ?? null) : row.generic_salts,
    batches: Array.isArray(row.batches) ? row.batches : [],
  }));

  const purchases = ((purchasesData ?? []) as unknown as Array<
    Omit<PurchaseRow, 'suppliers'> & { suppliers: { name: string } | Array<{ name: string }> | null }
  >).map((p) => ({
    ...p,
    suppliers: Array.isArray(p.suppliers) ? (p.suppliers[0] ?? null) : p.suppliers,
  }));

  const returnsList = ((returnsData ?? []) as unknown as Array<
    Omit<PurchaseReturnRow, 'suppliers' | 'medicines' | 'batches'> & {
      suppliers: { name: string } | Array<{ name: string }> | null;
      medicines: { brand_name: string } | Array<{ brand_name: string }> | null;
      batches: { batch_number: string } | Array<{ batch_number: string }> | null;
    }
  >).map((r) => ({
    ...r,
    suppliers: Array.isArray(r.suppliers) ? (r.suppliers[0] ?? null) : r.suppliers,
    medicines: Array.isArray(r.medicines) ? (r.medicines[0] ?? null) : r.medicines,
    batches: Array.isArray(r.batches) ? (r.batches[0] ?? null) : r.batches,
  }));

  const initialTab =
    params.tab === 'returns' ? 'returns' : params.tab === 'grn' ? 'grn' : 'suppliers';

  return (
    <PurchasesWorkspace
      key={`${initialTab}-${params.batchId ?? ''}`}
      pharmacyName={staff.pharmacyName}
      branchName={staff.branchName}
      userName={staff.fullName}
      counterCode={staff.counterCode}
      initialTab={initialTab}
      prefillBatchId={params.batchId}
      suppliers={(suppliersData ?? []) as SupplierRow[]}
      medicines={medicines}
      purchases={purchases}
      returnsList={returnsList}
    />
  );
}

export default function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; batchId?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading purchases &amp; suppliers...
        </div>
      }
    >
      <PurchasesLoader searchParams={searchParams} />
    </Suspense>
  );
}
