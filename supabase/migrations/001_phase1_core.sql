-- =============================================================================
-- KJ Pharmacy POS — Phase 1 Core Schema (Multi-Tenant, Offline-First Ready)
-- Target: Supabase Project #2 (Dedicated kj-pharmacy-pos database)
-- Idempotent: Safe to re-run without destructive side effects.
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. CORE TABLES
-- =============================================================================

create table if not exists public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  branch_name text not null default 'Main Branch',
  license_number text,
  phone text,
  address text,
  currency_code text not null default 'PKR',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_profiles (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  auth_user_id uuid not null unique,
  full_name text not null,
  role text not null check (role in ('owner', 'pharmacist', 'cashier', 'storekeeper')),
  counter_code text not null default 'C1',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- 2. MULTI-TENANT RLS HELPER (SECURITY DEFINER)
-- =============================================================================

create or replace function public.current_pharmacy_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select sp.pharmacy_id
  from public.staff_profiles sp
  where sp.auth_user_id = auth.uid()
    and sp.is_active = true
  limit 1;
$$;

revoke all on function public.current_pharmacy_id() from public;
grant execute on function public.current_pharmacy_id() to authenticated;

-- =============================================================================
-- 3. CATALOG & INVENTORY TABLES
-- =============================================================================

create table if not exists public.generic_salts (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  name text not null,
  strength text,
  therapeutic_class text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, name, strength)
);

create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  salt_id uuid references public.generic_salts(id) on delete set null,
  brand_name text not null,
  manufacturer text not null default 'Unknown',
  rack_location text not null default 'A-01',
  schedule_type text not null default 'STANDARD',
  rx_type text not null default 'OTC' check (rx_type in ('Rx', 'OTC')),
  barcode text,
  pack_unit text not null default 'Box',
  strip_unit text not null default 'Strip',
  base_unit text not null default 'Tab',
  units_per_strip integer not null default 10 check (units_per_strip > 0),
  strips_per_box integer not null default 10 check (strips_per_box > 0),
  tax_rate numeric(5,2) not null default 0.00 check (tax_rate >= 0 and tax_rate <= 100),
  reorder_level integer not null default 20 check (reorder_level >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_number text not null,
  expiry_date date not null,
  purchase_price numeric(12,2) not null default 0.00 check (purchase_price >= 0),
  retail_price numeric(12,2) not null default 0.00 check (retail_price >= 0),
  qty_base_units integer not null default 0 check (qty_base_units >= 0),
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pharmacy_id, medicine_id, batch_number)
);

-- =============================================================================
-- 4. IMMUTABLE STOCK LEDGER & SALES TABLES
-- =============================================================================

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  movement_type text not null check (
    movement_type in ('PURCHASE', 'SALE', 'SALE_RETURN', 'PURCHASE_RETURN', 'ADJUSTMENT', 'EXPIRED_WRITE_OFF')
  ),
  qty_delta_base_units integer not null check (qty_delta_base_units <> 0),
  qty_after_base_units integer not null check (qty_after_base_units >= 0),
  reference_type text,
  reference_id uuid,
  reason text,
  performed_by uuid references public.staff_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  client_tx_id uuid not null,
  invoice_number text not null,
  counter_code text not null default 'C1',
  cashier_id uuid references public.staff_profiles(id) on delete set null,
  bill_type text not null default 'SALE' check (bill_type in ('SALE', 'RETURN')),
  payment_mode text not null default 'CASH' check (payment_mode in ('CASH', 'CARD', 'UDHAAR', 'SPLIT')),
  customer_name text not null default 'Walk-in Patient',
  customer_phone text,
  prescriber_name text,
  gross_amount numeric(12,2) not null default 0.00 check (gross_amount >= 0),
  discount_amount numeric(12,2) not null default 0.00 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0.00 check (tax_amount >= 0),
  net_payable numeric(12,2) not null default 0.00 check (net_payable >= 0),
  cash_received numeric(12,2) not null default 0.00 check (cash_received >= 0),
  change_amount numeric(12,2) not null default 0.00 check (change_amount >= 0),
  sync_status text not null default 'SYNCED' check (sync_status in ('PENDING', 'SYNCED', 'FAILED')),
  created_at timestamptz not null default now(),
  unique (pharmacy_id, client_tx_id),
  unique (pharmacy_id, invoice_number)
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  qty_base_units integer not null check (qty_base_units > 0),
  unit_label text not null default 'Tab',
  unit_price numeric(12,2) not null check (unit_price >= 0),
  cost_price_snapshot numeric(12,2) not null default 0.00 check (cost_price_snapshot >= 0),
  discount_percent numeric(5,2) not null default 0.00 check (discount_percent >= 0 and discount_percent <= 100),
  tax_percent numeric(5,2) not null default 0.00 check (tax_percent >= 0 and tax_percent <= 100),
  discount_amount numeric(12,2) not null default 0.00 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0.00 check (tax_amount >= 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  actor_id uuid references public.staff_profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 5. PERFORMANCE INDEXES (FEFO & FAST POS SEARCH)
-- =============================================================================

-- FEFO lookup index: earliest expiry first per medicine within a pharmacy
create index if not exists idx_batches_fefo
  on public.batches (pharmacy_id, medicine_id, expiry_date asc);

-- Fast search indexes
create index if not exists idx_medicines_brand_name
  on public.medicines (pharmacy_id, lower(brand_name));

create index if not exists idx_medicines_barcode
  on public.medicines (pharmacy_id, barcode)
  where barcode is not null;

create index if not exists idx_batches_batch_number
  on public.batches (pharmacy_id, batch_number);

create index if not exists idx_stock_movements_ledger
  on public.stock_movements (pharmacy_id, medicine_id, created_at desc);

create index if not exists idx_sales_created_at
  on public.sales (pharmacy_id, created_at desc);

create index if not exists idx_sale_items_sale_id
  on public.sale_items (pharmacy_id, sale_id);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (pharmacy_id, created_at desc);

-- =============================================================================
-- 6. ROW LEVEL SECURITY (STRICT MULTI-TENANT ISOLATION)
-- =============================================================================

alter table public.pharmacies enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.generic_salts enable row level security;
alter table public.medicines enable row level security;
alter table public.batches enable row level security;
alter table public.stock_movements enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.audit_logs enable row level security;

-- pharmacies
drop policy if exists pharmacies_select_own on public.pharmacies;
create policy pharmacies_select_own on public.pharmacies
  for select to authenticated
  using (id = public.current_pharmacy_id());

drop policy if exists pharmacies_update_own on public.pharmacies;
create policy pharmacies_update_own on public.pharmacies
  for update to authenticated
  using (id = public.current_pharmacy_id())
  with check (id = public.current_pharmacy_id());

-- staff_profiles
drop policy if exists staff_profiles_select_tenant on public.staff_profiles;
create policy staff_profiles_select_tenant on public.staff_profiles
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id() or auth_user_id = auth.uid());

drop policy if exists staff_profiles_insert_tenant on public.staff_profiles;
create policy staff_profiles_insert_tenant on public.staff_profiles
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists staff_profiles_update_tenant on public.staff_profiles;
create policy staff_profiles_update_tenant on public.staff_profiles
  for update to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

-- generic_salts
drop policy if exists generic_salts_tenant_all on public.generic_salts;
create policy generic_salts_tenant_all on public.generic_salts
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

-- medicines
drop policy if exists medicines_tenant_all on public.medicines;
create policy medicines_tenant_all on public.medicines
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

-- batches
drop policy if exists batches_tenant_all on public.batches;
create policy batches_tenant_all on public.batches
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

-- stock_movements (immutable: SELECT + INSERT only)
drop policy if exists stock_movements_select_tenant on public.stock_movements;
create policy stock_movements_select_tenant on public.stock_movements
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id());

drop policy if exists stock_movements_insert_tenant on public.stock_movements;
create policy stock_movements_insert_tenant on public.stock_movements
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());

-- sales
drop policy if exists sales_select_tenant on public.sales;
create policy sales_select_tenant on public.sales
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id());

drop policy if exists sales_insert_tenant on public.sales;
create policy sales_insert_tenant on public.sales
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists sales_update_tenant on public.sales;
create policy sales_update_tenant on public.sales
  for update to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

-- sale_items (immutable snapshot: SELECT + INSERT only)
drop policy if exists sale_items_select_tenant on public.sale_items;
create policy sale_items_select_tenant on public.sale_items
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id());

drop policy if exists sale_items_insert_tenant on public.sale_items;
create policy sale_items_insert_tenant on public.sale_items
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());

-- audit_logs (immutable: SELECT + INSERT only)
drop policy if exists audit_logs_select_tenant on public.audit_logs;
create policy audit_logs_select_tenant on public.audit_logs
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id());

drop policy if exists audit_logs_insert_tenant on public.audit_logs;
create policy audit_logs_insert_tenant on public.audit_logs
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());
