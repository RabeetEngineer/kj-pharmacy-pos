-- =============================================================================
-- KJ Pharmacy POS — Optional Non-Destructive Demo Seed SQL
-- Loads 5 Pakistani medicines with 2 different batches (prices & expiry dates)
-- into the FIRST active pharmacy found in public.pharmacies.
-- Safe to re-run (uses ON CONFLICT DO NOTHING / checks existing records).
-- =============================================================================

do $$
declare
  v_pharmacy_id uuid;
  v_staff_id uuid;
  v_salt_id uuid;
  v_med_id uuid;
  v_batch_id uuid;
begin
  select id into v_pharmacy_id from public.pharmacies where is_active = true order by created_at asc limit 1;
  if v_pharmacy_id is null then
    raise exception 'No active pharmacy found. Complete /setup first.';
  end if;

  select id into v_staff_id from public.staff_profiles where pharmacy_id = v_pharmacy_id order by created_at asc limit 1;

  -- 1. Panadol Extra
  insert into public.generic_salts (pharmacy_id, name, strength, therapeutic_class)
  values (v_pharmacy_id, 'Paracetamol + Caffeine', '500mg/65mg', 'Analgesic / Antipyretic')
  on conflict (pharmacy_id, name, strength) do nothing;
  select id into v_salt_id from public.generic_salts where pharmacy_id = v_pharmacy_id and name = 'Paracetamol + Caffeine' and strength = '500mg/65mg';

  select id into v_med_id from public.medicines where pharmacy_id = v_pharmacy_id and brand_name = 'Panadol Extra' limit 1;
  if v_med_id is null then
    insert into public.medicines (pharmacy_id, salt_id, brand_name, manufacturer, rack_location, rx_type, barcode, pack_unit, strip_unit, base_unit, units_per_strip, strips_per_box, tax_rate, reorder_level)
    values (v_pharmacy_id, v_salt_id, 'Panadol Extra', 'Haleon Pakistan', 'B-02', 'OTC', '8964002318', 'Box', 'Strip', 'Tab', 10, 20, 0, 100)
    returning id into v_med_id;
  end if;

  insert into public.batches (pharmacy_id, medicine_id, batch_number, expiry_date, purchase_price, retail_price, qty_base_units)
  values (v_pharmacy_id, v_med_id, 'PN-27A', '2027-02-20', 3.10, 4.50, 140),
         (v_pharmacy_id, v_med_id, 'PN-28B', '2028-06-30', 3.40, 5.00, 400)
  on conflict (pharmacy_id, medicine_id, batch_number) do nothing;

  -- 2. Augmentin 625mg
  insert into public.generic_salts (pharmacy_id, name, strength, therapeutic_class)
  values (v_pharmacy_id, 'Co-Amoxiclav', '625mg', 'Antibiotic')
  on conflict (pharmacy_id, name, strength) do nothing;
  select id into v_salt_id from public.generic_salts where pharmacy_id = v_pharmacy_id and name = 'Co-Amoxiclav' and strength = '625mg';

  select id into v_med_id from public.medicines where pharmacy_id = v_pharmacy_id and brand_name = 'Augmentin 625mg' limit 1;
  if v_med_id is null then
    insert into public.medicines (pharmacy_id, salt_id, brand_name, manufacturer, rack_location, rx_type, barcode, pack_unit, strip_unit, base_unit, units_per_strip, strips_per_box, tax_rate, reorder_level)
    values (v_pharmacy_id, v_salt_id, 'Augmentin 625mg', 'GSK Pakistan', 'A-04', 'Rx', '8964001201', 'Box', 'Strip', 'Tab', 6, 1, 0, 30)
    returning id into v_med_id;
  end if;

  insert into public.batches (pharmacy_id, medicine_id, batch_number, expiry_date, purchase_price, retail_price, qty_base_units)
  values (v_pharmacy_id, v_med_id, 'AG-27C', '2027-01-15', 68.00, 82.50, 18),
         (v_pharmacy_id, v_med_id, 'AG-28D', '2028-04-30', 71.50, 86.00, 96)
  on conflict (pharmacy_id, medicine_id, batch_number) do nothing;

  -- 3. Flagyl 400mg
  insert into public.generic_salts (pharmacy_id, name, strength, therapeutic_class)
  values (v_pharmacy_id, 'Metronidazole', '400mg', 'Antibacterial / Antiprotozoal')
  on conflict (pharmacy_id, name, strength) do nothing;
  select id into v_salt_id from public.generic_salts where pharmacy_id = v_pharmacy_id and name = 'Metronidazole' and strength = '400mg';

  select id into v_med_id from public.medicines where pharmacy_id = v_pharmacy_id and brand_name = 'Flagyl 400mg' limit 1;
  if v_med_id is null then
    insert into public.medicines (pharmacy_id, salt_id, brand_name, manufacturer, rack_location, rx_type, barcode, pack_unit, strip_unit, base_unit, units_per_strip, strips_per_box, tax_rate, reorder_level)
    values (v_pharmacy_id, v_salt_id, 'Flagyl 400mg', 'Sanofi Pakistan', 'A-09', 'Rx', '8964003310', 'Box', 'Strip', 'Tab', 10, 10, 0, 60)
    returning id into v_med_id;
  end if;

  insert into public.batches (pharmacy_id, medicine_id, batch_number, expiry_date, purchase_price, retail_price, qty_base_units, is_blocked)
  values (v_pharmacy_id, v_med_id, 'FG-26X', '2026-11-30', 4.10, 5.50, 30, true),
         (v_pharmacy_id, v_med_id, 'FG-27K', '2027-11-15', 4.50, 6.00, 200, false)
  on conflict (pharmacy_id, medicine_id, batch_number) do nothing;

  -- 4. Risek 20mg
  insert into public.generic_salts (pharmacy_id, name, strength, therapeutic_class)
  values (v_pharmacy_id, 'Omeprazole', '20mg', 'PPI / Antacid')
  on conflict (pharmacy_id, name, strength) do nothing;
  select id into v_salt_id from public.generic_salts where pharmacy_id = v_pharmacy_id and name = 'Omeprazole' and strength = '20mg';

  select id into v_med_id from public.medicines where pharmacy_id = v_pharmacy_id and brand_name = 'Risek 20mg' limit 1;
  if v_med_id is null then
    insert into public.medicines (pharmacy_id, salt_id, brand_name, manufacturer, rack_location, rx_type, barcode, pack_unit, strip_unit, base_unit, units_per_strip, strips_per_box, tax_rate, reorder_level)
    values (v_pharmacy_id, v_salt_id, 'Risek 20mg', 'Getz Pharma', 'C-04', 'Rx', '8964005412', 'Box', 'Strip', 'Cap', 7, 2, 0, 42)
    returning id into v_med_id;
  end if;

  insert into public.batches (pharmacy_id, medicine_id, batch_number, expiry_date, purchase_price, retail_price, qty_base_units)
  values (v_pharmacy_id, v_med_id, 'RK-27M', '2027-03-01', 18.50, 24.00, 28),
         (v_pharmacy_id, v_med_id, 'RK-28N', '2028-02-28', 20.00, 26.50, 140)
  on conflict (pharmacy_id, medicine_id, batch_number) do nothing;

  -- 5. Surbex-Z
  insert into public.generic_salts (pharmacy_id, name, strength, therapeutic_class)
  values (v_pharmacy_id, 'Multivitamin + Zinc', 'B-Complex + Zn', 'Dietary Supplement')
  on conflict (pharmacy_id, name, strength) do nothing;
  select id into v_salt_id from public.generic_salts where pharmacy_id = v_pharmacy_id and name = 'Multivitamin + Zinc' and strength = 'B-Complex + Zn';

  select id into v_med_id from public.medicines where pharmacy_id = v_pharmacy_id and brand_name = 'Surbex-Z' limit 1;
  if v_med_id is null then
    insert into public.medicines (pharmacy_id, salt_id, brand_name, manufacturer, rack_location, rx_type, barcode, pack_unit, strip_unit, base_unit, units_per_strip, strips_per_box, tax_rate, reorder_level)
    values (v_pharmacy_id, v_salt_id, 'Surbex-Z', 'Abbott Laboratories', 'B-09', 'OTC', '8964011022', 'Box', 'Strip', 'Tab', 15, 2, 18, 45)
    returning id into v_med_id;
  end if;

  insert into public.batches (pharmacy_id, medicine_id, batch_number, expiry_date, purchase_price, retail_price, qty_base_units)
  values (v_pharmacy_id, v_med_id, 'SZ-27P', '2027-07-31', 18.00, 23.50, 60),
         (v_pharmacy_id, v_med_id, 'SZ-28Q', '2028-08-31', 19.50, 25.00, 150)
  on conflict (pharmacy_id, medicine_id, batch_number) do nothing;

  -- Backfill initial PURCHASE stock_movements for any seeded batch missing a movement log
  for v_batch_id, v_med_id in
    select b.id, b.medicine_id
    from public.batches b
    where b.pharmacy_id = v_pharmacy_id
      and b.qty_base_units > 0
      and not exists (
        select 1 from public.stock_movements sm
        where sm.batch_id = b.id and sm.pharmacy_id = v_pharmacy_id
      )
  loop
    insert into public.stock_movements (
      pharmacy_id, medicine_id, batch_id, movement_type,
      qty_delta_base_units, qty_after_base_units, reference_type, reference_id, reason, performed_by
    )
    select v_pharmacy_id, b.medicine_id, b.id, 'PURCHASE',
           b.qty_base_units, b.qty_base_units, 'DEMO_SEED', b.id, 'purchase_in: seed_demo.sql', v_staff_id
    from public.batches b where b.id = v_batch_id;
  end loop;
end $$;
