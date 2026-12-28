'use server';

import { revalidatePath } from 'next/cache';
import { fromPaisa, toPaisa } from '@/lib/money';
import type { UnitLevel } from '@/lib/units';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { convertStockInQty } from './index';
import type { CsvMedicineRow } from './csv';

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

async function requireStaff() {
  const { user, staff } = await getAuthAndStaff();
  if (!user || !staff) {
    throw new Error('Unauthorized: please sign in and complete pharmacy setup.');
  }
  const supabase = await createSupabaseServerClient();
  return { supabase, staff };
}

export async function saveSaltAction(input: {
  id?: string;
  name: string;
  strength?: string;
  therapeuticClass?: string;
}): Promise<ActionResult> {
  try {
    const { supabase, staff } = await requireStaff();
    const name = input.name.trim();
    const strength = input.strength?.trim() || null;
    const therapeuticClass = input.therapeuticClass?.trim() || null;

    if (!name) {
      return { ok: false, error: 'Salt name is required.' };
    }

    if (input.id) {
      const { error } = await supabase
        .from('generic_salts')
        .update({ name, strength, therapeutic_class: therapeuticClass })
        .eq('id', input.id)
        .eq('pharmacy_id', staff.pharmacyId);
      if (error) return { ok: false, error: error.message };
      revalidatePath('/inventory');
      return { ok: true, message: `Updated salt "${name}".` };
    }

    const { error } = await supabase.from('generic_salts').insert({
      pharmacy_id: staff.pharmacyId,
      name,
      strength,
      therapeutic_class: therapeuticClass,
      is_active: true,
    });
    if (error) return { ok: false, error: error.message };

    revalidatePath('/inventory');
    return { ok: true, message: `Added salt "${name}".` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save salt.' };
  }
}

export async function saveMedicineAction(input: {
  id?: string;
  brandName: string;
  saltId?: string | null;
  newSaltName?: string;
  newSaltStrength?: string;
  manufacturer: string;
  rackLocation: string;
  scheduleType: string;
  rxType: 'Rx' | 'OTC';
  barcode?: string | null;
  packUnit: string;
  stripUnit: string;
  baseUnit: string;
  unitsPerStrip: number;
  stripsPerBox: number;
  taxRate: number;
  reorderLevel: number;
}): Promise<ActionResult> {
  try {
    const { supabase, staff } = await requireStaff();

    const brandName = input.brandName.trim();
    if (!brandName) {
      return { ok: false, error: 'Brand name is required.' };
    }

    if (!Number.isSafeInteger(input.unitsPerStrip) || input.unitsPerStrip <= 0) {
      return { ok: false, error: 'Units per strip must be a positive whole number.' };
    }
    if (!Number.isSafeInteger(input.stripsPerBox) || input.stripsPerBox <= 0) {
      return { ok: false, error: 'Strips per box must be a positive whole number.' };
    }
    if (!Number.isSafeInteger(input.reorderLevel) || input.reorderLevel < 0) {
      return { ok: false, error: 'Reorder level must be a non-negative whole number.' };
    }
    if (!Number.isFinite(input.taxRate) || input.taxRate < 0 || input.taxRate > 100) {
      return { ok: false, error: 'Tax rate must be between 0 and 100%.' };
    }

    let resolvedSaltId: string | null = input.saltId || null;

    if (!resolvedSaltId && input.newSaltName?.trim()) {
      const saltName = input.newSaltName.trim();
      const saltStrength = input.newSaltStrength?.trim() || null;

      const { data: insertedSalt, error: saltError } = await supabase
        .from('generic_salts')
        .insert({
          pharmacy_id: staff.pharmacyId,
          name: saltName,
          strength: saltStrength,
          is_active: true,
        })
        .select('id')
        .single();

      if (saltError) {
        return { ok: false, error: `Could not create generic salt: ${saltError.message}` };
      }
      resolvedSaltId = insertedSalt.id as string;
    }

    const payload = {
      brand_name: brandName,
      salt_id: resolvedSaltId,
      manufacturer: input.manufacturer.trim() || 'Unknown',
      rack_location: input.rackLocation.trim() || 'A-01',
      schedule_type: input.scheduleType.trim() || 'STANDARD',
      rx_type: input.rxType,
      barcode: input.barcode?.trim() || null,
      pack_unit: input.packUnit.trim() || 'Box',
      strip_unit: input.stripUnit.trim() || 'Strip',
      base_unit: input.baseUnit.trim() || 'Tab',
      units_per_strip: input.unitsPerStrip,
      strips_per_box: input.stripsPerBox,
      tax_rate: fromPaisa(toPaisa(input.taxRate)),
      reorder_level: input.reorderLevel,
      updated_at: new Date().toISOString(),
    };

    if (input.id) {
      const { error } = await supabase
        .from('medicines')
        .update(payload)
        .eq('id', input.id)
        .eq('pharmacy_id', staff.pharmacyId);
      if (error) return { ok: false, error: error.message };
      revalidatePath('/inventory');
      return { ok: true, message: `Updated "${brandName}".` };
    }

    const { error } = await supabase.from('medicines').insert({
      ...payload,
      pharmacy_id: staff.pharmacyId,
      is_active: true,
    });
    if (error) return { ok: false, error: error.message };

    revalidatePath('/inventory');
    return { ok: true, message: `Added "${brandName}" to catalog.` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save medicine.' };
  }
}

export async function receiveStockAction(input: {
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  purchasePrice: string;
  retailPrice: string;
  enteredQty: number;
  unitLevel: UnitLevel;
}): Promise<ActionResult> {
  try {
    const { supabase, staff } = await requireStaff();

    const batchNumber = input.batchNumber.trim().toUpperCase();
    const expiryDate = input.expiryDate.trim();
    if (!batchNumber) return { ok: false, error: 'Batch number is required.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
      return { ok: false, error: 'Expiry date must be YYYY-MM-DD.' };
    }

    const purchasePricePaisa = toPaisa(input.purchasePrice);
    const retailPricePaisa = toPaisa(input.retailPrice);
    if (purchasePricePaisa < 0 || retailPricePaisa < 0) {
      return { ok: false, error: 'Prices must be non-negative.' };
    }

    const { data: medicine, error: medError } = await supabase
      .from('medicines')
      .select('id, brand_name, units_per_strip, strips_per_box')
      .eq('id', input.medicineId)
      .eq('pharmacy_id', staff.pharmacyId)
      .single();

    if (medError || !medicine) {
      return { ok: false, error: 'Selected medicine not found.' };
    }

    const conversion = convertStockInQty(input.enteredQty, input.unitLevel, {
      unitsPerStrip: medicine.units_per_strip as number,
      stripsPerBox: medicine.strips_per_box as number,
    });

    // Check if batch already exists for this medicine (unique per pharmacy/medicine/batch_number)
    const { data: existingBatch } = await supabase
      .from('batches')
      .select('id, qty_base_units')
      .eq('pharmacy_id', staff.pharmacyId)
      .eq('medicine_id', medicine.id)
      .eq('batch_number', batchNumber)
      .maybeSingle();

    let batchId: string;
    let qtyAfter: number;

    if (existingBatch) {
      batchId = existingBatch.id as string;
      qtyAfter = (existingBatch.qty_base_units as number) + conversion.qtyBaseUnits;
      const { error: updateErr } = await supabase
        .from('batches')
        .update({
          expiry_date: expiryDate,
          purchase_price: fromPaisa(purchasePricePaisa),
          retail_price: fromPaisa(retailPricePaisa),
          qty_base_units: qtyAfter,
          updated_at: new Date().toISOString(),
        })
        .eq('id', batchId)
        .eq('pharmacy_id', staff.pharmacyId);
      if (updateErr) return { ok: false, error: updateErr.message };
    } else {
      qtyAfter = conversion.qtyBaseUnits;
      const { data: insertedBatch, error: insertErr } = await supabase
        .from('batches')
        .insert({
          pharmacy_id: staff.pharmacyId,
          medicine_id: medicine.id,
          batch_number: batchNumber,
          expiry_date: expiryDate,
          purchase_price: fromPaisa(purchasePricePaisa),
          retail_price: fromPaisa(retailPricePaisa),
          qty_base_units: qtyAfter,
          is_blocked: false,
        })
        .select('id')
        .single();
      if (insertErr || !insertedBatch) {
        return { ok: false, error: insertErr?.message ?? 'Failed to insert batch.' };
      }
      batchId = insertedBatch.id as string;
    }

    // Append immutable ledger entry in stock_movements (DB check uses 'PURCHASE')
    const { error: movementErr } = await supabase.from('stock_movements').insert({
      pharmacy_id: staff.pharmacyId,
      medicine_id: medicine.id,
      batch_id: batchId,
      movement_type: 'PURCHASE',
      qty_delta_base_units: conversion.qtyBaseUnits,
      qty_after_base_units: qtyAfter,
      reference_type: 'INVENTORY_STOCK_IN',
      reference_id: batchId,
      reason: `purchase_in: ${conversion.enteredQty} ${conversion.unitLevel} (+${conversion.qtyBaseUnits} base units)`,
      performed_by: staff.staffProfileId,
    });

    if (movementErr) {
      return {
        ok: false,
        error: `Batch saved, but stock movement log failed: ${movementErr.message}`,
      };
    }

    revalidatePath('/inventory');
    return {
      ok: true,
      message: `Received +${conversion.qtyBaseUnits} base units for ${medicine.brand_name} (Batch ${batchNumber}).`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to receive stock.' };
  }
}

export async function toggleBatchBlockAction(input: {
  batchId: string;
  isBlocked: boolean;
  batchNumber: string;
}): Promise<ActionResult> {
  try {
    const { supabase, staff } = await requireStaff();
    const { error } = await supabase
      .from('batches')
      .update({ is_blocked: input.isBlocked, updated_at: new Date().toISOString() })
      .eq('id', input.batchId)
      .eq('pharmacy_id', staff.pharmacyId);

    if (error) return { ok: false, error: error.message };

    await supabase.from('audit_logs').insert({
      pharmacy_id: staff.pharmacyId,
      actor_id: staff.staffProfileId,
      action: input.isBlocked ? 'BATCH_BLOCKED' : 'BATCH_UNBLOCKED',
      entity_type: 'batches',
      entity_id: input.batchId,
      reason: `Manual toggle on batch ${input.batchNumber}`,
    });

    revalidatePath('/inventory');
    return {
      ok: true,
      message: `Batch ${input.batchNumber} ${input.isBlocked ? 'blocked' : 'unblocked'}.`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update batch.' };
  }
}

interface DemoMedicineSpec {
  saltName: string;
  saltStrength: string;
  therapeuticClass: string;
  brandName: string;
  manufacturer: string;
  rackLocation: string;
  rxType: 'Rx' | 'OTC';
  barcode: string;
  packUnit: string;
  stripUnit: string;
  baseUnit: string;
  unitsPerStrip: number;
  stripsPerBox: number;
  taxRate: number;
  reorderLevel: number;
  batches: Array<{
    batchNumber: string;
    expiryDate: string;
    purchasePrice: number;
    retailPrice: number;
    qtyBaseUnits: number;
    isBlocked?: boolean;
  }>;
}

const DEMO_CATALOG: DemoMedicineSpec[] = [
  {
    saltName: 'Paracetamol + Caffeine',
    saltStrength: '500mg/65mg',
    therapeuticClass: 'Analgesic / Antipyretic',
    brandName: 'Panadol Extra',
    manufacturer: 'Haleon Pakistan',
    rackLocation: 'B-02',
    rxType: 'OTC',
    barcode: '8964002318',
    packUnit: 'Box',
    stripUnit: 'Strip',
    baseUnit: 'Tab',
    unitsPerStrip: 10,
    stripsPerBox: 20,
    taxRate: 0,
    reorderLevel: 100,
    batches: [
      {
        batchNumber: 'PN-27A',
        expiryDate: '2027-02-20',
        purchasePrice: 3.1,
        retailPrice: 4.5,
        qtyBaseUnits: 140,
      },
      {
        batchNumber: 'PN-28B',
        expiryDate: '2028-06-30',
        purchasePrice: 3.4,
        retailPrice: 5.0,
        qtyBaseUnits: 400,
      },
    ],
  },
  {
    saltName: 'Co-Amoxiclav',
    saltStrength: '625mg',
    therapeuticClass: 'Antibiotic',
    brandName: 'Augmentin 625mg',
    manufacturer: 'GSK Pakistan',
    rackLocation: 'A-04',
    rxType: 'Rx',
    barcode: '8964001201',
    packUnit: 'Box',
    stripUnit: 'Strip',
    baseUnit: 'Tab',
    unitsPerStrip: 6,
    stripsPerBox: 1,
    taxRate: 0,
    reorderLevel: 30,
    batches: [
      {
        batchNumber: 'AG-27C',
        expiryDate: '2027-01-15',
        purchasePrice: 68.0,
        retailPrice: 82.5,
        qtyBaseUnits: 18,
      },
      {
        batchNumber: 'AG-28D',
        expiryDate: '2028-04-30',
        purchasePrice: 71.5,
        retailPrice: 86.0,
        qtyBaseUnits: 96,
      },
    ],
  },
  {
    saltName: 'Metronidazole',
    saltStrength: '400mg',
    therapeuticClass: 'Antibacterial / Antiprotozoal',
    brandName: 'Flagyl 400mg',
    manufacturer: 'Sanofi Pakistan',
    rackLocation: 'A-09',
    rxType: 'Rx',
    barcode: '8964003310',
    packUnit: 'Box',
    stripUnit: 'Strip',
    baseUnit: 'Tab',
    unitsPerStrip: 10,
    stripsPerBox: 10,
    taxRate: 0,
    reorderLevel: 60,
    batches: [
      {
        batchNumber: 'FG-26X',
        expiryDate: '2026-11-30',
        purchasePrice: 4.1,
        retailPrice: 5.5,
        qtyBaseUnits: 30,
        isBlocked: true,
      },
      {
        batchNumber: 'FG-27K',
        expiryDate: '2027-11-15',
        purchasePrice: 4.5,
        retailPrice: 6.0,
        qtyBaseUnits: 200,
      },
    ],
  },
  {
    saltName: 'Omeprazole',
    saltStrength: '20mg',
    therapeuticClass: 'PPI / Antacid',
    brandName: 'Risek 20mg',
    manufacturer: 'Getz Pharma',
    rackLocation: 'C-04',
    rxType: 'Rx',
    barcode: '8964005412',
    packUnit: 'Box',
    stripUnit: 'Strip',
    baseUnit: 'Cap',
    unitsPerStrip: 7,
    stripsPerBox: 2,
    taxRate: 0,
    reorderLevel: 42,
    batches: [
      {
        batchNumber: 'RK-27M',
        expiryDate: '2027-03-01',
        purchasePrice: 18.5,
        retailPrice: 24.0,
        qtyBaseUnits: 28,
      },
      {
        batchNumber: 'RK-28N',
        expiryDate: '2028-02-28',
        purchasePrice: 20.0,
        retailPrice: 26.5,
        qtyBaseUnits: 140,
      },
    ],
  },
  {
    saltName: 'Multivitamin + Zinc',
    saltStrength: 'B-Complex + Zn',
    therapeuticClass: 'Dietary Supplement',
    brandName: 'Surbex-Z',
    manufacturer: 'Abbott Laboratories',
    rackLocation: 'B-09',
    rxType: 'OTC',
    barcode: '8964011022',
    packUnit: 'Box',
    stripUnit: 'Strip',
    baseUnit: 'Tab',
    unitsPerStrip: 15,
    stripsPerBox: 2,
    taxRate: 18,
    reorderLevel: 45,
    batches: [
      {
        batchNumber: 'SZ-27P',
        expiryDate: '2027-07-31',
        purchasePrice: 18.0,
        retailPrice: 23.5,
        qtyBaseUnits: 60,
      },
      {
        batchNumber: 'SZ-28Q',
        expiryDate: '2028-08-31',
        purchasePrice: 19.5,
        retailPrice: 25.0,
        qtyBaseUnits: 150,
      },
    ],
  },
];

/**
 * Non-destructive demo seed loader: creates 5 Pakistani medicines with 2 batches each.
 * Skips any medicine or batch that already exists in this pharmacy.
 */
export async function loadDemoInventoryAction(): Promise<ActionResult> {
  try {
    const { supabase, staff } = await requireStaff();
    let createdMedicines = 0;
    let createdBatches = 0;

    for (const item of DEMO_CATALOG) {
      // 1. Find or create generic salt
      const { data: existingSalt } = await supabase
        .from('generic_salts')
        .select('id')
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('name', item.saltName)
        .eq('strength', item.saltStrength)
        .maybeSingle();

      let saltId: string;
      if (existingSalt) {
        saltId = existingSalt.id as string;
      } else {
        const { data: newSalt, error: saltErr } = await supabase
          .from('generic_salts')
          .insert({
            pharmacy_id: staff.pharmacyId,
            name: item.saltName,
            strength: item.saltStrength,
            therapeutic_class: item.therapeuticClass,
            is_active: true,
          })
          .select('id')
          .single();
        if (saltErr || !newSalt) {
          return { ok: false, error: saltErr?.message ?? 'Failed to seed salt.' };
        }
        saltId = newSalt.id as string;
      }

      // 2. Find or create medicine
      const { data: existingMed } = await supabase
        .from('medicines')
        .select('id')
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('brand_name', item.brandName)
        .maybeSingle();

      let medId: string;
      if (existingMed) {
        medId = existingMed.id as string;
      } else {
        const { data: newMed, error: medErr } = await supabase
          .from('medicines')
          .insert({
            pharmacy_id: staff.pharmacyId,
            salt_id: saltId,
            brand_name: item.brandName,
            manufacturer: item.manufacturer,
            rack_location: item.rackLocation,
            schedule_type: 'STANDARD',
            rx_type: item.rxType,
            barcode: item.barcode,
            pack_unit: item.packUnit,
            strip_unit: item.stripUnit,
            base_unit: item.baseUnit,
            units_per_strip: item.unitsPerStrip,
            strips_per_box: item.stripsPerBox,
            tax_rate: item.taxRate,
            reorder_level: item.reorderLevel,
            is_active: true,
          })
          .select('id')
          .single();
        if (medErr || !newMed) {
          return { ok: false, error: medErr?.message ?? 'Failed to seed medicine.' };
        }
        medId = newMed.id as string;
        createdMedicines += 1;
      }

      // 3. Find or create both batches + immutable PURCHASE ledger row
      for (const batch of item.batches) {
        const { data: existingBatch } = await supabase
          .from('batches')
          .select('id')
          .eq('pharmacy_id', staff.pharmacyId)
          .eq('medicine_id', medId)
          .eq('batch_number', batch.batchNumber)
          .maybeSingle();

        if (existingBatch) continue;

        const { data: newBatch, error: batchErr } = await supabase
          .from('batches')
          .insert({
            pharmacy_id: staff.pharmacyId,
            medicine_id: medId,
            batch_number: batch.batchNumber,
            expiry_date: batch.expiryDate,
            purchase_price: batch.purchasePrice,
            retail_price: batch.retailPrice,
            qty_base_units: batch.qtyBaseUnits,
            is_blocked: batch.isBlocked ?? false,
          })
          .select('id')
          .single();

        if (batchErr || !newBatch) {
          return { ok: false, error: batchErr?.message ?? 'Failed to seed batch.' };
        }

        await supabase.from('stock_movements').insert({
          pharmacy_id: staff.pharmacyId,
          medicine_id: medId,
          batch_id: newBatch.id,
          movement_type: 'PURCHASE',
          qty_delta_base_units: batch.qtyBaseUnits,
          qty_after_base_units: batch.qtyBaseUnits,
          reference_type: 'DEMO_SEED',
          reference_id: newBatch.id,
          reason: 'purchase_in: demo seed batch',
          performed_by: staff.staffProfileId,
        });

        createdBatches += 1;
      }
    }

    revalidatePath('/inventory');
    if (createdMedicines === 0 && createdBatches === 0) {
      return { ok: true, message: 'Demo medicines and batches are already loaded.' };
    }
    return {
      ok: true,
      message: `Loaded ${createdMedicines} demo medicine(s) and ${createdBatches} batch(es).`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to load demo data.' };
  }
}

/**
 * Bulk-inserts validated CSV medicine rows cleanly in chunks (skips duplicates).
 */
export async function bulkImportMedicinesAction(rows: CsvMedicineRow[]): Promise<ActionResult> {
  try {
    const { supabase, staff } = await requireStaff();
    const validRows = rows.filter((r) => r.valid && r.brandName.trim().length > 0);
    if (validRows.length === 0) {
      return { ok: false, error: 'No valid rows to import.' };
    }

    const { data: existingMeds } = await supabase
      .from('medicines')
      .select('brand_name')
      .eq('pharmacy_id', staff.pharmacyId);
    const existingMedSet = new Set(
      (existingMeds ?? []).map((m) => String(m.brand_name).trim().toLowerCase()),
    );

    const { data: existingSalts } = await supabase
      .from('generic_salts')
      .select('id, name, strength')
      .eq('pharmacy_id', staff.pharmacyId);
    const saltMap = new Map<string, string>();
    for (const s of existingSalts ?? []) {
      saltMap.set(`${String(s.name).trim().toLowerCase()}|${String(s.strength ?? '').trim().toLowerCase()}`, s.id as string);
    }

    let imported = 0;
    let skipped = 0;
    const toInsert: Array<Record<string, unknown>> = [];

    for (const row of validRows) {
      const brandKey = row.brandName.trim().toLowerCase();
      if (existingMedSet.has(brandKey)) {
        skipped += 1;
        continue;
      }

      let saltId: string | null = null;
      if (row.saltName.trim()) {
        const sKey = `${row.saltName.trim().toLowerCase()}|${row.saltStrength.trim().toLowerCase()}`;
        if (saltMap.has(sKey)) {
          saltId = saltMap.get(sKey) ?? null;
        } else {
          const { data: newSalt } = await supabase
            .from('generic_salts')
            .insert({
              pharmacy_id: staff.pharmacyId,
              name: row.saltName.trim(),
              strength: row.saltStrength.trim() || null,
              is_active: true,
            })
            .select('id')
            .single();
          if (newSalt?.id) {
            saltId = newSalt.id as string;
            saltMap.set(sKey, saltId);
          }
        }
      }

      toInsert.push({
        pharmacy_id: staff.pharmacyId,
        salt_id: saltId,
        brand_name: row.brandName.trim(),
        manufacturer: row.manufacturer.trim() || 'Unknown',
        rack_location: row.rackLocation.trim() || 'A-01',
        schedule_type: 'STANDARD',
        rx_type: row.rxType,
        barcode: row.barcode.trim() || null,
        pack_unit: row.packUnit.trim() || 'Box',
        strip_unit: row.stripUnit.trim() || 'Strip',
        base_unit: row.baseUnit.trim() || 'Tab',
        units_per_strip: row.unitsPerStrip,
        strips_per_box: row.stripsPerBox,
        tax_rate: fromPaisa(toPaisa(row.taxRate)),
        reorder_level: row.reorderLevel,
        is_active: true,
      });
      existingMedSet.add(brandKey);
    }

    // Chunk insert (25 rows per chunk)
    for (let i = 0; i < toInsert.length; i += 25) {
      const chunk = toInsert.slice(i, i + 25);
      const { error } = await supabase.from('medicines').insert(chunk);
      if (error) return { ok: false, error: error.message };
      imported += chunk.length;
    }

    revalidatePath('/inventory');
    revalidatePath('/pos');
    return {
      ok: true,
      message: `Imported ${imported} medicine(s)${skipped > 0 ? ` (${skipped} duplicate(s) skipped)` : ''}.`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Bulk import failed.' };
  }
}

const PK_STARTER_25: CsvMedicineRow[] = [
  ['Panadol 500mg', 'Paracetamol', '500mg', 'Haleon Pakistan', 'B-01', 'OTC', '8964002301', 'Box', 'Strip', 'Tab', 10, 20, 0, 100],
  ['Panadol Extra', 'Paracetamol + Caffeine', '500/65mg', 'Haleon Pakistan', 'B-02', 'OTC', '8964002318', 'Box', 'Strip', 'Tab', 10, 20, 0, 100],
  ['Augmentin 625mg', 'Co-Amoxiclav', '625mg', 'GSK Pakistan', 'A-04', 'Rx', '8964001201', 'Box', 'Strip', 'Tab', 6, 1, 0, 30],
  ['Augmentin DS Syrup', 'Co-Amoxiclav', '312mg/5ml', 'GSK Pakistan', 'D-02', 'Rx', '8964001202', 'Box', 'Pack', 'Bot', 1, 1, 0, 15],
  ['Flagyl 400mg', 'Metronidazole', '400mg', 'Sanofi Pakistan', 'A-09', 'Rx', '8964003310', 'Box', 'Strip', 'Tab', 10, 10, 0, 60],
  ['Risek 20mg', 'Omeprazole', '20mg', 'Getz Pharma', 'C-04', 'Rx', '8964005412', 'Box', 'Strip', 'Cap', 7, 2, 0, 42],
  ['Risek 40mg', 'Omeprazole', '40mg', 'Getz Pharma', 'C-05', 'Rx', '8964005413', 'Box', 'Strip', 'Cap', 7, 2, 0, 42],
  ['Brufen 400mg', 'Ibuprofen', '400mg', 'Abbott Laboratories', 'B-04', 'OTC', '8964004401', 'Box', 'Strip', 'Tab', 10, 10, 0, 60],
  ['Disprin 300mg', 'Aspirin', '300mg', 'Reckitt Benckiser', 'B-05', 'OTC', '8964004402', 'Box', 'Strip', 'Tab', 10, 10, 0, 80],
  ['Arinac Forte', 'Ibuprofen + Pseudoephedrine', '400/60mg', 'Abbott Laboratories', 'B-06', 'OTC', '8964009914', 'Box', 'Strip', 'Tab', 10, 10, 0, 50],
  ['Surbex-Z', 'Multivitamin + Zinc', 'B-Complex + Zn', 'Abbott Laboratories', 'B-09', 'OTC', '8964011022', 'Box', 'Strip', 'Tab', 15, 2, 18, 45],
  ['Calpol Syrup 60ml', 'Paracetamol', '120mg/5ml', 'GSK Pakistan', 'D-01', 'OTC', '8964006680', 'Carton', 'Pack', 'Bot', 1, 12, 0, 15],
  ['Glucophage 500mg', 'Metformin', '500mg', 'Martin Dow', 'C-01', 'Rx', '8964005502', 'Box', 'Strip', 'Tab', 10, 5, 0, 60],
  ['Lipitor 10mg', 'Atorvastatin', '10mg', 'Pfizer Pakistan', 'C-08', 'Rx', '8964007101', 'Box', 'Strip', 'Tab', 10, 1, 0, 30],
  ['Concor 5mg', 'Bisoprolol', '5mg', 'Merck Pakistan', 'C-09', 'Rx', '8964007201', 'Box', 'Strip', 'Tab', 14, 1, 0, 28],
  ['Nexium 40mg', 'Esomeprazole', '40mg', 'AstraZeneca / Hilton', 'C-06', 'Rx', '8964005420', 'Box', 'Strip', 'Cap', 7, 2, 0, 28],
  ['Velosef 500mg', 'Cephradine', '500mg', 'GSK Pakistan', 'A-06', 'Rx', '8964001301', 'Box', 'Strip', 'Cap', 12, 1, 0, 24],
  ['Leflox 500mg', 'Levofloxacin', '500mg', 'Getz Pharma', 'A-07', 'Rx', '8964001401', 'Box', 'Strip', 'Tab', 10, 1, 0, 20],
  ['Ciproxin 500mg', 'Ciprofloxacin', '500mg', 'Bayer Pakistan', 'A-08', 'Rx', '8964001501', 'Box', 'Strip', 'Tab', 10, 1, 0, 20],
  ['Entamizole', 'Diloxanide + Metronidazole', '250/200mg', 'Searle Pakistan', 'A-10', 'Rx', '8964003320', 'Box', 'Strip', 'Tab', 10, 10, 0, 50],
  ['Rigix 10mg', 'Cetirizine', '10mg', 'AGP Pharma', 'B-10', 'OTC', '8964008101', 'Box', 'Strip', 'Tab', 10, 1, 0, 30],
  ['Softin 10mg', 'Loratadine', '10mg', 'Werrick Pharma', 'B-11', 'OTC', '8964008201', 'Box', 'Strip', 'Tab', 10, 1, 0, 30],
  ['Nuberol Forte', 'Orphenadrine + Paracetamol', '50/650mg', 'Searle Pakistan', 'B-07', 'Rx', '8964004501', 'Box', 'Strip', 'Tab', 10, 5, 0, 40],
  ['Ponstan 500mg', 'Mefenamic Acid', '500mg', 'Pfizer Pakistan', 'B-08', 'OTC', '8964004601', 'Box', 'Strip', 'Tab', 10, 20, 0, 60],
  ['ORS Sachet', 'Oral Rehydration Salts', 'Low Osmolarity', 'Searle Pakistan', 'D-05', 'OTC', '8964009101', 'Box', 'Pack', 'Tab', 1, 20, 0, 40],
].map((arr, idx) => ({
  rowNumber: idx + 2,
  brandName: arr[0] as string,
  saltName: arr[1] as string,
  saltStrength: arr[2] as string,
  manufacturer: arr[3] as string,
  rackLocation: arr[4] as string,
  rxType: arr[5] as 'Rx' | 'OTC',
  barcode: arr[6] as string,
  packUnit: arr[7] as string,
  stripUnit: arr[8] as string,
  baseUnit: arr[9] as string,
  unitsPerStrip: arr[10] as number,
  stripsPerBox: arr[11] as number,
  taxRate: arr[12] as number,
  reorderLevel: arr[13] as number,
  valid: true,
  errors: [],
}));

export async function loadPakistanStarter25Action(): Promise<ActionResult> {
  const importRes = await bulkImportMedicinesAction(PK_STARTER_25);
  if (!importRes.ok) return importRes;

  try {
    const { supabase, staff } = await requireStaff();
    const { data: meds } = await supabase
      .from('medicines')
      .select('id, brand_name, units_per_strip, strips_per_box')
      .eq('pharmacy_id', staff.pharmacyId)
      .in(
        'brand_name',
        PK_STARTER_25.map((m) => m.brandName),
      );

    let seededBatches = 0;
    const today = new Date();
    const isoPlusDays = (days: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + days);
      return d.toISOString().slice(0, 10);
    };

    for (let idx = 0; idx < (meds ?? []).length; idx += 1) {
      const med = meds![idx]!;
      const { data: existingBatch } = await supabase
        .from('batches')
        .select('id')
        .eq('pharmacy_id', staff.pharmacyId)
        .eq('medicine_id', med.id)
        .limit(1)
        .maybeSingle();

      if (existingBatch) continue;

      // Mix a few near-expiry batches (<= 60d) with safe (> 365d) batches for live QA
      const daysToExpiry = idx % 7 === 0 ? 45 : idx % 11 === 0 ? 22 : 420;
      const qtyBaseUnits = Math.max(
        20,
        (med.units_per_strip as number) * Math.min(2, med.strips_per_box as number),
      );
      const purchasePrice = 10 + (idx % 6) * 5;
      const retailPrice = purchasePrice + 4 + (idx % 4) * 2;
      const batchNumber = `ST-${String(idx + 1).padStart(2, '0')}A`;

      const { data: insertedBatch, error: batchErr } = await supabase
        .from('batches')
        .insert({
          pharmacy_id: staff.pharmacyId,
          medicine_id: med.id,
          batch_number: batchNumber,
          expiry_date: isoPlusDays(daysToExpiry),
          purchase_price: purchasePrice,
          retail_price: retailPrice,
          qty_base_units: qtyBaseUnits,
          is_blocked: false,
        })
        .select('id')
        .single();

      if (!batchErr && insertedBatch) {
        await supabase.from('stock_movements').insert({
          pharmacy_id: staff.pharmacyId,
          medicine_id: med.id,
          batch_id: insertedBatch.id,
          movement_type: 'PURCHASE',
          qty_delta_base_units: qtyBaseUnits,
          qty_after_base_units: qtyBaseUnits,
          reference_type: 'STARTER_SEED',
          reference_id: insertedBatch.id,
          reason: 'purchase_in: 25 PK Starter sample batch',
          performed_by: staff.staffProfileId,
        });
        seededBatches += 1;
      }
    }

    revalidatePath('/inventory');
    revalidatePath('/pos');
    revalidatePath('/expiry');
    return {
      ok: true,
      message: `${importRes.message ?? 'Starter catalog ready.'} Seeded ${seededBatches} sample batch(es) for immediate POS billing.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Starter batch seeding failed.',
    };
  }
}
