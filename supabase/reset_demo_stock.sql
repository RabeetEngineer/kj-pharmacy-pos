-- =============================================================================
-- KJ Pharmacy POS — MANUAL Demo Data Reset Script (DO NOT AUTO-EXECUTE)
-- Purpose: Safely clear dummy medicines, batches, test sales, ledgers, and
--          demand book rows for "Al-Shifa Demo Pharmacy" while keeping:
--            - pharmacy record & branch
--            - auth user & staff_profiles
--            - suppliers
--            - global master_medicines catalog
--
-- Review carefully before running in Supabase SQL Editor!
-- =============================================================================

begin;

do $$
declare
  v_pharmacy_id uuid;
begin
  select id into v_pharmacy_id
  from public.pharmacies
  where name ilike '%Al-Shifa%'
  order by created_at asc
  limit 1;

  if v_pharmacy_id is null then
    raise exception 'Al-Shifa Demo Pharmacy not found — aborting without changes.';
  end if;

  raise notice 'Clearing demo operational data for pharmacy_id = %', v_pharmacy_id;

  -- 1. Sales & ledger records
  delete from public.sale_items where pharmacy_id = v_pharmacy_id;
  delete from public.sales where pharmacy_id = v_pharmacy_id;
  delete from public.customer_ledger where pharmacy_id = v_pharmacy_id;
  delete from public.demand_book where pharmacy_id = v_pharmacy_id;
  delete from public.stock_movements where pharmacy_id = v_pharmacy_id;

  -- 2. Purchase bills & returns (suppliers are KEPT intact)
  delete from public.purchase_returns where pharmacy_id = v_pharmacy_id;
  delete from public.purchase_items where pharmacy_id = v_pharmacy_id;
  delete from public.purchases where pharmacy_id = v_pharmacy_id;

  -- 3. Demo batches & medicines (global master_medicines is KEPT intact)
  delete from public.batches where pharmacy_id = v_pharmacy_id;
  delete from public.medicines where pharmacy_id = v_pharmacy_id;

  -- 4. Reset supplier payable balances to 0
  update public.suppliers
  set current_payable = 0.00,
      updated_at = now()
  where pharmacy_id = v_pharmacy_id;

  raise notice 'Demo reset complete. Pharmacy, staff/auth, suppliers, and master_medicines preserved.';
end $$;

commit;
