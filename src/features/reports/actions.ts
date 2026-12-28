'use server';

import { toPaisa } from '@/lib/money';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { calcProfitLossSummary, type ProfitLossSummary } from './index';

export async function fetchProfitLossReportAction(
  fromIso: string,
  toIso: string,
): Promise<{ ok: boolean; summary?: ProfitLossSummary; error?: string }> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized.' };

    const supabase = await createSupabaseServerClient();
    const startTs = `${fromIso.slice(0, 10)}T00:00:00.000Z`;
    const endTs = `${toIso.slice(0, 10)}T23:59:59.999Z`;

    const [{ data: salesData, error: sErr }, { data: itemsData, error: iErr }] = await Promise.all([
      supabase
        .from('sales')
        .select('bill_type, payment_mode, gross_amount, discount_amount, tax_amount, net_payable')
        .eq('pharmacy_id', staff.pharmacyId)
        .gte('created_at', startTs)
        .lte('created_at', endTs),
      supabase
        .from('sale_items')
        .select(
          'qty_base_units, unit_price, cost_price_snapshot, discount_amount, tax_amount, line_total, medicines ( brand_name )',
        )
        .eq('pharmacy_id', staff.pharmacyId)
        .gte('created_at', startTs)
        .lte('created_at', endTs),
    ]);

    if (sErr) return { ok: false, error: sErr.message };
    if (iErr) return { ok: false, error: iErr.message };

    const sales = (salesData ?? []).map((s) => ({
      billType: (s.bill_type as 'SALE' | 'RETURN') ?? 'SALE',
      paymentMode: (s.payment_mode as string) ?? 'CASH',
      grossPaisa: toPaisa(s.gross_amount ?? 0),
      discountPaisa: toPaisa(s.discount_amount ?? 0),
      taxPaisa: toPaisa(s.tax_amount ?? 0),
      netPayablePaisa: toPaisa(s.net_payable ?? 0),
    }));

    const items = (itemsData ?? []).map((it) => {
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
    });

    return { ok: true, summary: calcProfitLossSummary(sales, items) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to load report.' };
  }
}
