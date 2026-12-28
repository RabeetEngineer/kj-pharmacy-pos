-- =============================================================================
-- KJ Pharmacy POS — Phase 5: Compliance, DRAP Schedule B/D/G, Recall & FBR Hook
-- Target: Supabase Project #2 (kj-pharmacy-pos)
-- Idempotent: Safe to re-run without destructive side effects.
-- =============================================================================

-- 1. Extend pharmacies with FBR & DRAP license type columns (additive, safe)
alter table public.pharmacies
  add column if not exists fbr_enabled boolean not null default false;

alter table public.pharmacies
  add column if not exists fbr_pos_id text;

alter table public.pharmacies
  add column if not exists drug_license_type text not null default 'PHARMACY'
  check (drug_license_type in ('PHARMACY', 'MEDICAL_STORE'));

-- 2. DRAP Schedule B & D Prescription Register
create table if not exists public.prescription_registers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete set null,
  sale_item_id uuid references public.sale_items(id) on delete set null,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_number text not null,
  manufacturer text not null default 'Unknown',
  prescriber_name text not null,
  patient_name text not null,
  patient_phone text,
  qty_base_units integer not null check (qty_base_units > 0),
  balance_after integer not null default 0 check (balance_after >= 0),
  qualified_person_name text not null,
  dispensed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 3. FBR Tier-1 Digital Invoicing Log (Ready Hook)
create table if not exists public.fbr_invoice_logs (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  invoice_number text not null,
  fbr_invoice_number text,
  qr_payload text,
  tax_breakdown jsonb not null default '{}'::jsonb,
  status text not null default 'NOT_CONFIGURED'
    check (status in ('NOT_CONFIGURED', 'PENDING', 'REPORTED', 'FAILED')),
  last_error text,
  created_at timestamptz not null default now()
);

-- 4. Indexes
create index if not exists idx_rx_registers_pharmacy_batch
  on public.prescription_registers (pharmacy_id, batch_number);

create index if not exists idx_rx_registers_pharmacy_dispensed
  on public.prescription_registers (pharmacy_id, dispensed_at desc);

create index if not exists idx_fbr_logs_pharmacy_status
  on public.fbr_invoice_logs (pharmacy_id, status, created_at desc);

-- 5. Row Level Security (Strict Multi-Tenant Isolation)
alter table public.prescription_registers enable row level security;
alter table public.fbr_invoice_logs enable row level security;

drop policy if exists rx_registers_select_tenant on public.prescription_registers;
create policy rx_registers_select_tenant on public.prescription_registers
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id());

drop policy if exists rx_registers_insert_tenant on public.prescription_registers;
create policy rx_registers_insert_tenant on public.prescription_registers
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists fbr_logs_tenant_all on public.fbr_invoice_logs;
create policy fbr_logs_tenant_all on public.fbr_invoice_logs
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());
