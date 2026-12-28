import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  AlertTriangle,
  BookOpen,
  Boxes,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { calcGross, formatPaisa, toPaisa } from '@/lib/money';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

async function AdminLoader() {
  const { user, staff } = await getAuthAndStaff();
  if (!user) redirect('/login?next=/admin');
  if (!staff) redirect('/setup');

  const supabase = await createSupabaseServerClient();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const in30Days = new Date();
  in30Days.setDate(in30Days.getDate() + 30);
  const in30Iso = in30Days.toISOString().slice(0, 10);

  const [
    { data: salesData },
    { data: batchesData },
    { data: customersData },
    { data: suppliersData },
    { count: pendingDemandCount },
  ] = await Promise.all([
    supabase
      .from('sales')
      .select('bill_type, net_payable')
      .eq('pharmacy_id', staff.pharmacyId)
      .gte('created_at', startOfDay.toISOString()),
    supabase
      .from('batches')
      .select('qty_base_units, purchase_price, retail_price, expiry_date, is_blocked')
      .eq('pharmacy_id', staff.pharmacyId)
      .gt('qty_base_units', 0),
    supabase
      .from('customers')
      .select('current_balance')
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('is_active', true),
    supabase
      .from('suppliers')
      .select('current_payable')
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('is_active', true),
    supabase
      .from('demand_book')
      .select('id', { count: 'exact', head: true })
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('status', 'PENDING'),
  ]);

  const todaySalesPaisa = (salesData ?? []).reduce((sum, s) => {
    const amt = toPaisa(s.net_payable ?? 0);
    return s.bill_type === 'RETURN' ? sum - amt : sum + amt;
  }, 0);

  let totalStockCostPaisa = 0;
  let expiring30Count = 0;
  for (const b of batchesData ?? []) {
    totalStockCostPaisa += calcGross(toPaisa(b.purchase_price ?? 0), b.qty_base_units as number);
    if (b.is_blocked || (b.expiry_date as string) <= in30Iso) {
      expiring30Count += 1;
    }
  }

  const totalReceivablePaisa = (customersData ?? []).reduce(
    (sum, c) => sum + toPaisa(c.current_balance ?? 0),
    0,
  );
  const totalPayablePaisa = (suppliersData ?? []).reduce(
    (sum, s) => sum + toPaisa(s.current_payable ?? 0),
    0,
  );

  const kpis = [
    {
      label: "Today's Net Sales",
      value: formatPaisa(todaySalesPaisa),
      href: '/pos',
      icon: TrendingUp,
      tone: 'text-[#095A66]',
    },
    {
      label: 'Total Stock Value (Cost)',
      value: formatPaisa(totalStockCostPaisa),
      href: '/inventory',
      icon: Boxes,
      tone: 'text-[#14313A]',
    },
    {
      label: 'Expiring <= 30d / Blocked',
      value: `${expiring30Count} batch(es)`,
      href: '/expiry',
      icon: AlertTriangle,
      tone: expiring30Count > 0 ? 'text-red-700' : 'text-emerald-700',
    },
    {
      label: 'Customer Receivable (Udhaar)',
      value: formatPaisa(totalReceivablePaisa),
      href: '/khata',
      icon: Users,
      tone: 'text-amber-700',
    },
    {
      label: 'Supplier Payable',
      value: formatPaisa(totalPayablePaisa),
      href: '/purchases',
      icon: Truck,
      tone: 'text-[#0F2B33]',
    },
    {
      label: 'Pending Demand Items',
      value: `${pendingDemandCount ?? 0} item(s)`,
      href: '/pos',
      icon: BookOpen,
      tone: 'text-[#0E7C86]',
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      <AppHeader
        pharmacyName={staff.pharmacyName}
        branchName={staff.branchName}
        userName={staff.fullName}
        counterCode={staff.counterCode}
        subtitle={`Owner KPIs & Dashboard · ${staff.role}`}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-5">
        <div className="rounded-lg border border-[#D5E2E6] bg-white p-4">
          <h2 className="text-sm font-bold text-[#0F2B33]">KJ Pharmacy POS — Live Operations</h2>
          <p className="mt-1 text-xs text-[#527079]">
            Live snapshot across POS sales, inventory batches, 30/60/90-day expiry risk, Udhaar
            Khata receivables, supplier payables, and customer demand requests.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <Link
                key={kpi.label}
                href={kpi.href}
                className="flex flex-col gap-2 rounded-lg border border-[#D5E2E6] bg-white p-4 shadow-[0_1px_2px_rgba(15,43,51,0.04)] transition hover:border-[#0E7C86]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
                    {kpi.label}
                  </span>
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E2F4F6] text-[#095A66]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className={`text-2xl font-extrabold tabular-nums ${kpi.tone}`}>
                  {kpi.value}
                </div>
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EEF4F6] text-sm text-[#527079]">
          Loading admin dashboard...
        </div>
      }
    >
      <AdminLoader />
    </Suspense>
  );
}
