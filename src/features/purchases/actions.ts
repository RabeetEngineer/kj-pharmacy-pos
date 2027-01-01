'use server';

import { revalidatePath } from 'next/cache';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { parseDrapPackSize } from '@/lib/drap/pack-size';

export interface SimpleResult {
  ok: boolean;
  error?: string;
  message?: string;
  netTotal?: number;
  dueAmount?: number;
  purchaseId?: string;
  invoiceNumber?: string;
}

async function requireAuth() {
  const { user, staff } = await getAuthAndStaff();
  if (!user || !staff) {
    throw new Error('Unauthorized: please sign in.');
  }
  const supabase = await createSupabaseServerClient();
  return { supabase, staff };
}

export async function saveSupplierAction(input: {
  id?: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  ntnStrn?: string;
}): Promise<SimpleResult> {
  try {
    const { supabase, staff } = await requireAuth();
    const name = input.name.trim();
    if (!name) return { ok: false, error: 'Supplier name is required.' };

    const payload = {
      name,
      contact_person: input.contactPerson?.trim() || null,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      ntn_strn: input.ntnStrn?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    if (input.id) {
      const { error } = await supabase
        .from('suppliers')
        .update(payload)
        .eq('id', input.id)
        .eq('pharmacy_id', staff.pharmacyId);
      if (error) return { ok: false, error: error.message };
      revalidatePath('/purchases');
      return { ok: true, message: `Updated supplier "${name}".` };
    }

    const { error } = await supabase.from('suppliers').insert({
      ...payload,
      pharmacy_id: staff.pharmacyId,
      is_active: true,
    });
    if (error) return { ok: false, error: error.message };
    revalidatePath('/purchases');
    return { ok: true, message: `Added supplier "${name}".` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save supplier.' };
  }
}

export async function recordSupplierPaymentAction(input: {
  supplierId: string;
  amount: number;
  note?: string;
}): Promise<SimpleResult> {
  try {
    const { supabase, staff } = await requireAuth();
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { ok: false, error: 'Payment amount must be positive.' };
    }

    const { data: supplier, error: fetchErr } = await supabase
      .from('suppliers')
      .select('id, name, current_payable')
      .eq('id', input.supplierId)
      .eq('pharmacy_id', staff.pharmacyId)
      .single();

    if (fetchErr || !supplier) return { ok: false, error: 'Supplier not found.' };

    const currentPayable = Number(supplier.current_payable ?? 0);
    const nextPayable = Math.max(0, Math.round((currentPayable - input.amount) * 100) / 100);

    const { error } = await supabase
      .from('suppliers')
      .update({ current_payable: nextPayable, updated_at: new Date().toISOString() })
      .eq('id', input.supplierId)
      .eq('pharmacy_id', staff.pharmacyId);

    if (error) return { ok: false, error: error.message };

    await supabase.from('audit_logs').insert({
      pharmacy_id: staff.pharmacyId,
      actor_id: staff.staffProfileId,
      action: 'SUPPLIER_PAYMENT',
      entity_type: 'suppliers',
      entity_id: input.supplierId,
      reason: input.note?.trim() || `Paid PKR ${input.amount.toFixed(2)} to ${supplier.name}`,
      metadata: { amount: input.amount, balance_after: nextPayable },
    });

    revalidatePath('/purchases');
    revalidatePath('/admin');
    return { ok: true, message: `Recorded payment of PKR ${input.amount.toFixed(2)} to ${supplier.name}.` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Payment failed.' };
  }
}

async function ensureGenericSaltId(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  pharmacyId: string,
  genericSaltRaw: string,
): Promise<string | null> {
  const name = genericSaltRaw.trim().replace(/\s+/g, ' ');
  if (!name) return null;

  const { data: existing } = await supabase
    .from('generic_salts')
    .select('id')
    .eq('pharmacy_id', pharmacyId)
    .ilike('name', name)
    .maybeSingle();

  if (existing?.id) return existing.id as string;

  const { data: created, error } = await supabase
    .from('generic_salts')
    .insert({
      pharmacy_id: pharmacyId,
      name,
      strength: null,
      is_active: true,
    })
    .select('id')
    .single();

  if (error || !created?.id) {
    // Handle race condition if inserted concurrently
    const { data: retry } = await supabase
      .from('generic_salts')
      .select('id')
      .eq('pharmacy_id', pharmacyId)
      .ilike('name', name)
      .maybeSingle();
    return (retry?.id as string) ?? null;
  }

  return created.id as string;
}

export async function ensurePharmacyMedicineFromMasterAction(input: {
  masterMedicineId: string;
  brandName: string;
  genericSalt: string;
  manufacturer: string;
  dosageForm: string;
  packSize: string;
  barcode?: string | null;
  scheduleType?: string;
}): Promise<{ ok: boolean; medicineId?: string; created?: boolean; saltId?: string | null; error?: string }> {
  try {
    const { supabase, staff } = await requireAuth();

    // Always resolve/upsert generic salt so /inventory and POS Alt+G substitutes work immediately
    const saltId = await ensureGenericSaltId(supabase, staff.pharmacyId, input.genericSalt);
    const parsedPack = parseDrapPackSize(input.packSize, input.dosageForm);

    // Check if already linked to this master_medicine_id
    const { data: existingByMaster } = await supabase
      .from('medicines')
      .select('id, salt_id')
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('master_medicine_id', input.masterMedicineId)
      .maybeSingle();

    if (existingByMaster?.id) {
      if (!existingByMaster.salt_id && saltId) {
        await supabase
          .from('medicines')
          .update({ salt_id: saltId })
          .eq('id', existingByMaster.id as string)
          .eq('pharmacy_id', staff.pharmacyId);
      }
      return {
        ok: true,
        medicineId: existingByMaster.id as string,
        saltId: (existingByMaster.salt_id as string | null) ?? saltId,
        created: false,
      };
    }

    // Fallback: match by brand_name within pharmacy (handles pre-migration-007 rows)
    const { data: existingByBrand } = await supabase
      .from('medicines')
      .select('id, salt_id')
      .eq('pharmacy_id', staff.pharmacyId)
      .ilike('brand_name', input.brandName.trim())
      .maybeSingle();

    if (existingByBrand?.id) {
      if (!existingByBrand.salt_id && saltId) {
        await supabase
          .from('medicines')
          .update({ salt_id: saltId })
          .eq('id', existingByBrand.id as string)
          .eq('pharmacy_id', staff.pharmacyId);
      }
      return {
        ok: true,
        medicineId: existingByBrand.id as string,
        saltId: (existingByBrand.salt_id as string | null) ?? saltId,
        created: false,
      };
    }

    const basePayload = {
      pharmacy_id: staff.pharmacyId,
      salt_id: saltId,
      brand_name: input.brandName.trim(),
      manufacturer: input.manufacturer.trim() || 'Unknown',
      rack_location: 'A-01',
      schedule_type: input.scheduleType || 'STANDARD',
      rx_type: input.scheduleType && input.scheduleType !== 'STANDARD' ? 'Rx' : 'OTC',
      barcode: input.barcode || null,
      pack_unit: 'Box',
      strip_unit: 'Strip',
      base_unit: parsedPack.baseUnit,
      units_per_strip: parsedPack.unitsPerStrip,
      strips_per_box: parsedPack.stripsPerBox,
      tax_rate: 0,
      reorder_level: parsedPack.totalUnitsPerPack * 2,
      is_active: true,
    };

    // Try inserting with master_medicine_id (post-migration-007); fall back cleanly if column absent
    let insertRes = await supabase
      .from('medicines')
      .insert({
        ...basePayload,
        master_medicine_id: input.masterMedicineId,
        auto_sync_master_price: true,
      })
      .select('id')
      .single();

    if (insertRes.error && /master_medicine_id|auto_sync_master_price/i.test(insertRes.error.message)) {
      insertRes = await supabase.from('medicines').insert(basePayload).select('id').single();
    }

    if (insertRes.error || !insertRes.data?.id) {
      return { ok: false, error: insertRes.error?.message ?? 'Could not create medicine record.' };
    }

    revalidatePath('/inventory');
    revalidatePath('/purchases');
    revalidatePath('/pos');
    return { ok: true, medicineId: insertRes.data.id as string, saltId, created: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to link master medicine.',
    };
  }
}

export async function receivePurchaseInvoiceAction(input: {
  supplierId: string;
  invoiceNumber: string;
  purchaseDate: string;
  paidAmount: number;
  note?: string;
  items: Array<{
    medicineId: string;
    batchNumber: string;
    expiryDate: string;
    qtyBaseUnits: number;
    unitLabel: string;
    purchaseRate: number;
    retailRate: number;
    discountPercent: number;
    taxPercent: number;
    bonusQty?: number;
    tradeDiscountPct?: number;
    effectiveUnitCost?: number;
  }>;
}): Promise<SimpleResult> {
  try {
    const { supabase, staff } = await requireAuth();
    const { data, error } = await supabase.rpc('receive_purchase_invoice', {
      p_payload: {
        supplier_id: input.supplierId,
        invoice_number: input.invoiceNumber,
        purchase_date: input.purchaseDate,
        paid_amount: input.paidAmount,
        note: input.note ?? null,
        items: input.items.map((it) => ({
          medicine_id: it.medicineId,
          batch_number: it.batchNumber,
          expiry_date: it.expiryDate,
          qty_base_units: it.qtyBaseUnits,
          unit_label: it.unitLabel,
          purchase_rate: it.purchaseRate,
          retail_rate: it.retailRate,
          discount_percent: it.discountPercent,
          tax_percent: it.taxPercent,
        })),
      },
    });

    if (error) return { ok: false, error: error.message };
    const row = data as {
      purchase_id?: string;
      invoice_number?: string;
      status?: string;
      net_total?: number | string;
      due_amount?: number | string;
    };

    // Additive: persist migration 008 bonus metadata onto purchase_items when available
    if (row.purchase_id) {
      for (const it of input.items) {
        if (
          (it.bonusQty ?? 0) > 0 ||
          (it.tradeDiscountPct ?? 0) > 0 ||
          it.effectiveUnitCost !== undefined
        ) {
          const { error: bonusErr } = await supabase
            .from('purchase_items')
            .update({
              bonus_qty: it.bonusQty ?? 0,
              trade_discount_pct: it.tradeDiscountPct ?? 0,
              effective_unit_cost: it.effectiveUnitCost ?? it.purchaseRate,
            })
            .eq('pharmacy_id', staff.pharmacyId)
            .eq('purchase_id', row.purchase_id)
            .eq('medicine_id', it.medicineId)
            .eq('batch_number', it.batchNumber);
          if (bonusErr && !/bonus_qty|trade_discount_pct|effective_unit_cost/i.test(bonusErr.message)) {
            console.warn('[GRN] bonus metadata update skipped:', bonusErr.message);
          }
        }
      }
    }

    revalidatePath('/purchases');
    revalidatePath('/inventory');
    revalidatePath('/pos');
    revalidatePath('/expiry');
    revalidatePath('/admin');
    return {
      ok: true,
      purchaseId: row.purchase_id,
      invoiceNumber: row.invoice_number ?? input.invoiceNumber,
      netTotal: row.net_total !== undefined ? Number(row.net_total) : undefined,
      dueAmount: row.due_amount !== undefined ? Number(row.due_amount) : undefined,
      message: `Saved GRN ${row.invoice_number ?? input.invoiceNumber} (${row.status ?? 'OK'}).`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to receive invoice.' };
  }
}

export async function processPurchaseReturnAction(input: {
  supplierId: string;
  batchId: string;
  qtyBaseUnits: number;
  debitNoteNumber: string;
  reason: string;
  note?: string;
}): Promise<SimpleResult> {
  try {
    const { supabase } = await requireAuth();
    const { data, error } = await supabase.rpc('process_purchase_return', {
      p_payload: {
        supplier_id: input.supplierId,
        batch_id: input.batchId,
        qty_base_units: input.qtyBaseUnits,
        debit_note_number: input.debitNoteNumber,
        reason: input.reason,
        note: input.note ?? null,
      },
    });

    if (error) return { ok: false, error: error.message };
    const row = data as { debit_note_number?: string; total_amount?: number | string };

    revalidatePath('/purchases');
    revalidatePath('/inventory');
    revalidatePath('/expiry');
    revalidatePath('/admin');
    return {
      ok: true,
      message: `Processed Debit Note ${row.debit_note_number ?? input.debitNoteNumber} (PKR ${Number(row.total_amount ?? 0).toFixed(2)}).`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to process return.' };
  }
}
