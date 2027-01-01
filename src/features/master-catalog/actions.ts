'use server';

import { revalidatePath } from 'next/cache';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { MasterMedicineCsvRow } from './csv';
import { rankMasterMatches } from './search';

export interface MasterMedicineRow {
  id: string;
  brand_name: string;
  generic_salt: string;
  manufacturer: string;
  dosage_form: string;
  pack_size: string;
  barcode: string | null;
  reference_mrp: number;
  trade_price: number;
  gst_rate: number;
  schedule_type: string;
  updated_at: string;
}

function isMissingMigrationError(message: string): boolean {
  return /relation .*master_medicines.* does not exist|column .*master_medicine_id.* does not exist|column .*auto_sync_master_price.* does not exist/i.test(
    message,
  );
}

export async function listMasterMedicinesAction(search = '', limit = 50): Promise<{
  ok: boolean;
  rows?: MasterMedicineRow[];
  migrationMissing?: boolean;
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    let query = supabase
      .from('master_medicines')
      .select(
        'id, brand_name, generic_salt, manufacturer, dosage_form, pack_size, barcode, reference_mrp, trade_price, gst_rate, schedule_type, updated_at',
      )
      .order('updated_at', { ascending: false })
      .limit(Math.min(200, Math.max(1, limit)));

    const q = search.trim();
    if (q) {
      query = query.or(
        `brand_name.ilike.%${q}%,generic_salt.ilike.%${q}%,manufacturer.ilike.%${q}%,barcode.ilike.%${q}%`,
      );
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingMigrationError(error.message)) {
        return {
          ok: false,
          migrationMissing: true,
          error: 'Run supabase/migrations/007_tier1_master_catalog.sql in Supabase SQL Editor to enable Global Master Catalog.',
        };
      }
      return { ok: false, error: error.message };
    }

    const rawRows = (data ?? []) as MasterMedicineRow[];
    const rows = q ? rankMasterMatches(rawRows, q) : rawRows;
    return { ok: true, rows };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load master catalog.',
    };
  }
}

export async function upsertMasterMedicineAction(
  input: MasterMedicineCsvRow & { id?: string },
): Promise<{ ok: boolean; row?: MasterMedicineRow; migrationMissing?: boolean; error?: string }> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    const payload = {
      brand_name: input.brand_name.trim(),
      generic_salt: input.generic_salt.trim(),
      manufacturer: input.manufacturer.trim() || 'Unknown',
      dosage_form: input.dosage_form.trim() || 'Tablet',
      pack_size: input.pack_size.trim() || '10x10',
      barcode: input.barcode?.trim() || null,
      reference_mrp: Math.max(0, Number(input.reference_mrp) || 0),
      trade_price: Math.max(0, Number(input.trade_price) || 0),
      gst_rate: Math.min(100, Math.max(0, Number(input.gst_rate) || 0)),
      schedule_type: input.schedule_type.trim() || 'STANDARD',
    };

    const result = input.id
      ? await supabase
          .from('master_medicines')
          .update(payload)
          .eq('id', input.id)
          .select()
          .single()
      : await supabase.from('master_medicines').insert(payload).select().single();

    if (result.error) {
      if (isMissingMigrationError(result.error.message)) {
        return {
          ok: false,
          migrationMissing: true,
          error: 'Run migration 007_tier1_master_catalog.sql first.',
        };
      }
      return { ok: false, error: result.error.message };
    }

    revalidatePath('/admin');
    return { ok: true, row: result.data as MasterMedicineRow };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save master medicine.',
    };
  }
}

export async function bulkImportMasterMedicinesChunkAction(
  rows: MasterMedicineCsvRow[],
): Promise<{ ok: boolean; imported?: number; migrationMissing?: boolean; error?: string }> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };
    if (rows.length === 0) return { ok: true, imported: 0 };

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from('master_medicines').insert(
      rows.map((r) => ({
        brand_name: r.brand_name.trim(),
        generic_salt: r.generic_salt.trim(),
        manufacturer: r.manufacturer.trim() || 'Unknown',
        dosage_form: r.dosage_form.trim() || 'Tablet',
        pack_size: r.pack_size.trim() || '10x10',
        barcode: r.barcode?.trim() || null,
        reference_mrp: Math.max(0, Number(r.reference_mrp) || 0),
        trade_price: Math.max(0, Number(r.trade_price) || 0),
        gst_rate: Math.min(100, Math.max(0, Number(r.gst_rate) || 0)),
        schedule_type: r.schedule_type.trim() || 'STANDARD',
      })),
    );

    if (error) {
      if (isMissingMigrationError(error.message)) {
        return {
          ok: false,
          migrationMissing: true,
          error: 'Run migration 007_tier1_master_catalog.sql first.',
        };
      }
      return { ok: false, error: error.message };
    }

    return { ok: true, imported: rows.length };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Chunk import failed.',
    };
  }
}

export async function toggleMedicineAutoSyncAction(
  medicineId: string,
  enabled: boolean,
): Promise<{ ok: boolean; migrationMissing?: boolean; error?: string }> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from('medicines')
      .update({ auto_sync_master_price: enabled })
      .eq('id', medicineId)
      .eq('pharmacy_id', staff.pharmacyId);

    if (error) {
      if (isMissingMigrationError(error.message)) {
        return {
          ok: false,
          migrationMissing: true,
          error: 'Run migration 007_tier1_master_catalog.sql to enable Auto-sync MRP.',
        };
      }
      return { ok: false, error: error.message };
    }

    revalidatePath('/inventory');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update toggle.',
    };
  }
}

/**
 * Syncs retail_price ONLY for active batches of medicines opted into auto_sync_master_price.
 * NEVER overwrites historical invoices (sale_items) or batches.purchase_price (cost price).
 */
export async function syncPharmacyMasterPricesAction(): Promise<{
  ok: boolean;
  updatedMedicines?: number;
  updatedBatches?: number;
  migrationMissing?: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    const { data: linkedMeds, error: medErr } = await supabase
      .from('medicines')
      .select('id, master_medicine_id, auto_sync_master_price')
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('is_active', true)
      .eq('auto_sync_master_price', true)
      .not('master_medicine_id', 'is', null);

    if (medErr) {
      if (isMissingMigrationError(medErr.message)) {
        return {
          ok: false,
          migrationMissing: true,
          error: 'Run supabase/migrations/007_tier1_master_catalog.sql in Supabase SQL Editor to enable Sync Master Prices.',
        };
      }
      return { ok: false, error: medErr.message };
    }

    if (!linkedMeds || linkedMeds.length === 0) {
      return {
        ok: true,
        updatedMedicines: 0,
        updatedBatches: 0,
        message: 'No medicines have Auto-sync MRP enabled with a linked master record.',
      };
    }

    const masterIds = Array.from(
      new Set(linkedMeds.map((m) => m.master_medicine_id as string)),
    );
    const { data: masterRows, error: masterErr } = await supabase
      .from('master_medicines')
      .select('id, reference_mrp')
      .in('id', masterIds);

    if (masterErr) {
      return { ok: false, error: masterErr.message };
    }

    const mrpByMasterId = new Map<string, number>(
      (masterRows ?? []).map((r) => [r.id as string, Number(r.reference_mrp ?? 0)]),
    );

    const nowIso = new Date().toISOString();
    let updatedMedicines = 0;
    let updatedBatches = 0;

    for (const med of linkedMeds) {
      const mrp = mrpByMasterId.get(med.master_medicine_id as string);
      if (mrp === undefined || mrp <= 0) continue;

      // Update retail_price ONLY (never touch purchase_price or historical sales)
      const { data: touchedBatches } = await supabase
        .from('batches')
        .update({ retail_price: mrp, updated_at: nowIso })
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('medicine_id', med.id as string)
        .gt('qty_base_units', 0)
        .select('id');

      await supabase
        .from('medicines')
        .update({ master_price_synced_at: nowIso })
        .eq('id', med.id as string)
        .eq('pharmacy_id', staff.pharmacyId);

      updatedMedicines += 1;
      updatedBatches += touchedBatches?.length ?? 0;
    }

    revalidatePath('/inventory');
    revalidatePath('/pos');
    return {
      ok: true,
      updatedMedicines,
      updatedBatches,
      message: `Synced MRP for ${updatedMedicines} medicine(s) (${updatedBatches} active batch(es)). Historical invoices & purchase costs untouched.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Master price sync failed.',
    };
  }
}

/**
 * Safe app-level backfill: links generic_salts for any pharmacy medicines created
 * from master_medicines that still have salt_id IS NULL. Non-destructive.
 */
export async function backfillGenericSaltsFromMasterAction(): Promise<{
  ok: boolean;
  linkedCount?: number;
  message?: string;
  error?: string;
}> {
  try {
    const { user, staff } = await getAuthAndStaff();
    if (!user || !staff) return { ok: false, error: 'Unauthorized' };

    const supabase = await createSupabaseServerClient();
    const { data: unlinked, error } = await supabase
      .from('medicines')
      .select('id, master_medicine_id')
      .eq('pharmacy_id', staff.pharmacyId)
      .is('salt_id', null)
      .not('master_medicine_id', 'is', null);

    if (error) {
      if (isMissingMigrationError(error.message)) {
        return { ok: false, error: 'Run migration 007_tier1_master_catalog.sql first.' };
      }
      return { ok: false, error: error.message };
    }

    if (!unlinked || unlinked.length === 0) {
      return { ok: true, linkedCount: 0, message: 'All master-linked medicines already have generic salts linked.' };
    }

    const masterIds = Array.from(new Set(unlinked.map((m) => m.master_medicine_id as string)));
    const { data: masterRows } = await supabase
      .from('master_medicines')
      .select('id, generic_salt')
      .in('id', masterIds);

    const saltByMasterId = new Map<string, string>(
      (masterRows ?? []).map((r) => [r.id as string, String(r.generic_salt ?? '').trim()]),
    );

    let linkedCount = 0;
    for (const med of unlinked) {
      const saltName = saltByMasterId.get(med.master_medicine_id as string);
      if (!saltName) continue;

      let saltId: string | null = null;
      const { data: existing } = await supabase
        .from('generic_salts')
        .select('id')
        .eq('pharmacy_id', staff.pharmacyId)
        .ilike('name', saltName)
        .maybeSingle();

      if (existing?.id) {
        saltId = existing.id as string;
      } else {
        const { data: created } = await supabase
          .from('generic_salts')
          .insert({ pharmacy_id: staff.pharmacyId, name: saltName, strength: null, is_active: true })
          .select('id')
          .single();
        saltId = (created?.id as string) ?? null;
      }

      if (!saltId) continue;

      await supabase
        .from('medicines')
        .update({ salt_id: saltId })
        .eq('id', med.id as string)
        .eq('pharmacy_id', staff.pharmacyId);
      linkedCount += 1;
    }

    revalidatePath('/inventory');
    revalidatePath('/pos');
    return {
      ok: true,
      linkedCount,
      message: `Linked generic salt for ${linkedCount} medicine(s). POS Alt+G substitutes are ready.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Backfill failed.',
    };
  }
}
