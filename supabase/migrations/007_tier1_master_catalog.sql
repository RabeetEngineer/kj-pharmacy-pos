-- =============================================================================
-- KJ Pharmacy POS — Migration 007: Tier 1 Global Master Medicine Catalog
-- Additive & idempotent. Safe to run in Supabase SQL Editor.
-- Does NOT modify migrations 001–006.
-- Safety: Updating master_medicines.reference_mrp NEVER overwrites historical
--         sales/invoices or existing batches.purchase_price (cost price).
-- =============================================================================

create table if not exists public.master_medicines (
  id uuid primary key default gen_random_uuid(),
  brand_name text not null,
  generic_salt text not null default '',
  manufacturer text not null default 'Unknown',
  dosage_form text not null default 'Tablet',
  pack_size text not null default '10x10',
  barcode text,
  reference_mrp numeric(12,2) not null default 0.00 check (reference_mrp >= 0),
  trade_price numeric(12,2) not null default 0.00 check (trade_price >= 0),
  gst_rate numeric(5,2) not null default 0.00 check (gst_rate >= 0 and gst_rate <= 100),
  schedule_type text not null default 'STANDARD',
  updated_at timestamptz not null default now()
);

create index if not exists idx_master_medicines_brand_name
  on public.master_medicines (lower(brand_name));

create index if not exists idx_master_medicines_generic_salt
  on public.master_medicines (lower(generic_salt));

create index if not exists idx_master_medicines_barcode
  on public.master_medicines (barcode)
  where barcode is not null;

-- Unique constraint for idempotent bulk DRAP CSV upserts
create unique index if not exists uq_master_medicines_brand_pack_mfr
  on public.master_medicines (lower(brand_name), lower(pack_size), lower(manufacturer));

-- Updated-at trigger
create or replace function public.touch_master_medicines_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_master_medicines_updated_at on public.master_medicines;
create trigger trg_master_medicines_updated_at
  before update on public.master_medicines
  for each row execute function public.touch_master_medicines_updated_at();

-- Enable RLS
alter table public.master_medicines enable row level security;

-- Authenticated users can read global master catalog
drop policy if exists master_medicines_select_authenticated on public.master_medicines;
create policy master_medicines_select_authenticated
  on public.master_medicines
  for select
  to authenticated
  using (true);

-- Only platform super_admin (JWT app_metadata.role = 'super_admin') or service_role can mutate
drop policy if exists master_medicines_insert_super_admin on public.master_medicines;
create policy master_medicines_insert_super_admin
  on public.master_medicines
  for insert
  to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin');

drop policy if exists master_medicines_update_super_admin on public.master_medicines;
create policy master_medicines_update_super_admin
  on public.master_medicines
  for update
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin');

drop policy if exists master_medicines_delete_super_admin on public.master_medicines;
create policy master_medicines_delete_super_admin
  on public.master_medicines
  for delete
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin');

-- Explicit grants
grant select on public.master_medicines to authenticated;
grant insert, update, delete on public.master_medicines to authenticated;
grant all on public.master_medicines to service_role;

-- =============================================================================
-- Additive nullable columns on public.medicines
-- =============================================================================
alter table public.medicines
  add column if not exists master_medicine_id uuid references public.master_medicines(id) on delete set null;

alter table public.medicines
  add column if not exists auto_sync_master_price boolean not null default false;

alter table public.medicines
  add column if not exists master_price_synced_at timestamptz;

create index if not exists idx_medicines_master_medicine_id
  on public.medicines (master_medicine_id)
  where master_medicine_id is not null;
