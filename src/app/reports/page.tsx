import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { toPaisa } from '@/lib/money';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { calcProfitLossSummary } from '@/features/reports';
import { ReportsWorkspace } from '@/features/reports/ReportsWorkspace';

async function ReportsLoader() {
  const { user, staff } = await getAuthAndStaff();
  if (!user) redirect('/login?next=/reports');
  if (!staff) redirect('/setup');

  const now = new Date();
  const initialTo = now.toISOString().slice(0, 10);
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const initialFrom = startOfMonth.toISOString().slice(0, 10);

  const supabase = await createSupabaseServerClient();
  const [{ data: salesData }, { data: itemsData }] = await Promise.all([
    supabase
      .from('sales')
      .select('bill_type, payment_mode, gross_amount, discount_amount, tax_amount, net_payable')
      .eq('pharmacy_id', staff.pharmacyId)
      .gte('created_at', `${initialFrom}T00:00:00.000Z`)
      .lte('created_at', `${initialTo}T23:59:59.999Z`),
    supabase
      .from('sale_items')
      .select(
        'qty_base_units, unit_price, cost_price_snapshot, discount_amount, tax_amount, line_total, medicines ( brand_name )',
      )
      .eq('pharmacy_id', staff.pharmacyId)
      .gte('created_at', `${initialFrom}T00:00:00.000Z`)
      .lte('created_at', `${initialTo}T23:59:59.999Z`),
  ]);

  const initialSummary = calcProfitLossSummary(
    (salesData ?? []).map((s) => ({
      billType: (s.bill_type as 'SALE' | 'RETURN') ?? 'SALE',
      paymentMode: (s.payment_mode as string) ?? 'CASH',
      grossPaisa: toPaisa(s.gross_amount ?? 0),
      discountPaisa: toPaisa(s.discount_amount ?? 0),
      taxPaisa: toPaisa(s.tax_amount ?? 0),
      netPayablePaisa: toPaisa(s.net_payable ?? 0),
    })),
    (itemsData ?? []).map((it) => {
      const med = Array.isArray(it.medicines) ? it.medicines[0] : it.medicines;
      return {
        medicineName: (med?.brand_name as string) ?? 'Medicine',
        qtyBaseUnits: (it.qty_base_units as number) ?? 0,
        unitPricePaisa: toPaisa(it.unit_price ?? 0),
        costPriceSnapshotPaisa: toPaisa(it.cost_price_snapshot ?? 0),
        discountPaisa: toPaisa(it.discount_amount ?? 0),
        taxPaisa: toPaisa(it.tax_amount ?? 0),
        lineTotalPaisa: toPaisa(it.line_total ?? 0),
      };
    }),
  );

  return (
    <ReportsWorkspace
      pharmacyName={staff.pharmacyName}
      branchName={staff.branchName}
      userName={staff.fullName}
      counterCode={staff.counterCode}
      initialFrom={initialFrom}
      initialTo={initialTo}
      initialSummary={initialSummary}
    />
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading profit &amp; loss reports...
        </div>
      }
    >
      <ReportsLoader />
    </Suspense>
  );
}
