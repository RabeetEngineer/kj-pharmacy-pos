-- =============================================================================
-- KJ Pharmacy POS — Phase 4: Purchases, Suppliers, Returns, Expiry, Khata & Demand Book
-- Target: Supabase Project #2 (kj-pharmacy-pos)
-- Idempotent: Safe to re-run without destructive side effects.
-- =============================================================================

-- =============================================================================
-- 1. TABLES
-- =============================================================================

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  name text not null,
  contact_person text,
  phone text,
  address text,
  ntn_strn text,
  current_payable numeric(12,2) not null default 0.00 check (current_payable >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  invoice_number text not null,
  purchase_date date not null default current_date,
  subtotal numeric(12,2) not null default 0.00 check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0.00 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0.00 check (tax_amount >= 0),
  net_total numeric(12,2) not null default 0.00 check (net_total >= 0),
  paid_amount numeric(12,2) not null default 0.00 check (paid_amount >= 0),
  due_amount numeric(12,2) not null default 0.00 check (due_amount >= 0),
  status text not null default 'DUE' check (status in ('PAID', 'PARTIAL', 'DUE')),
  note text,
  created_by uuid references public.staff_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, supplier_id, invoice_number)
);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  batch_number text not null,
  expiry_date date not null,
  qty_base_units integer not null check (qty_base_units > 0),
  unit_label text not null default 'Box',
  purchase_rate numeric(12,2) not null check (purchase_rate >= 0),
  retail_rate numeric(12,2) not null check (retail_rate >= 0),
  discount_percent numeric(5,2) not null default 0.00 check (discount_percent >= 0 and discount_percent <= 100),
  tax_percent numeric(5,2) not null default 0.00 check (tax_percent >= 0 and tax_percent <= 100),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  medicine_id uuid not null references public.medicines(id) on delete restrict,
  batch_id uuid not null references public.batches(id) on delete restrict,
  debit_note_number text not null,
  qty_base_units integer not null check (qty_base_units > 0),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  reason text not null default 'NEAR_EXPIRY',
  note text,
  processed_by uuid references public.staff_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (pharmacy_id, debit_note_number)
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  name text not null,
  phone text,
  address text,
  credit_limit numeric(12,2) not null default 0.00 check (credit_limit >= 0),
  current_balance numeric(12,2) not null default 0.00 check (current_balance >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_ledger (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  entry_type text not null check (entry_type in ('SALE_CREDIT', 'PAYMENT_RECEIVED', 'RETURN_CREDIT', 'OPENING')),
  debit_amount numeric(12,2) not null default 0.00 check (debit_amount >= 0),
  credit_amount numeric(12,2) not null default 0.00 check (credit_amount >= 0),
  balance_after numeric(12,2) not null check (balance_after >= 0),
  ref_id uuid,
  payment_method text,
  note text,
  created_by uuid references public.staff_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.demand_book (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  medicine_name text not null,
  generic_salt text,
  requested_qty integer not null default 1 check (requested_qty > 0),
  customer_phone text,
  note text,
  status text not null default 'PENDING' check (status in ('PENDING', 'ORDERED', 'ARRIVED')),
  created_by uuid references public.staff_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Link sales cleanly to customers for UDHAAR sales (additive, safe)
alter table public.sales
  add column if not exists customer_id uuid references public.customers(id) on delete set null;

-- =============================================================================
-- 2. INDEXES
-- =============================================================================

create index if not exists idx_suppliers_pharmacy_name
  on public.suppliers (pharmacy_id, lower(name));

create index if not exists idx_purchases_pharmacy_date
  on public.purchases (pharmacy_id, purchase_date desc);

create index if not exists idx_purchase_returns_pharmacy_created
  on public.purchase_returns (pharmacy_id, created_at desc);

create index if not exists idx_customers_pharmacy_name
  on public.customers (pharmacy_id, lower(name));

create index if not exists idx_customer_ledger_customer_created
  on public.customer_ledger (pharmacy_id, customer_id, created_at desc);

create index if not exists idx_demand_book_pharmacy_status
  on public.demand_book (pharmacy_id, status, created_at desc);

-- =============================================================================
-- 3. ROW LEVEL SECURITY
-- =============================================================================

alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.purchase_returns enable row level security;
alter table public.customers enable row level security;
alter table public.customer_ledger enable row level security;
alter table public.demand_book enable row level security;

drop policy if exists suppliers_tenant_all on public.suppliers;
create policy suppliers_tenant_all on public.suppliers
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists purchases_tenant_all on public.purchases;
create policy purchases_tenant_all on public.purchases
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists purchase_items_tenant_all on public.purchase_items;
create policy purchase_items_tenant_all on public.purchase_items
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists purchase_returns_select_tenant on public.purchase_returns;
create policy purchase_returns_select_tenant on public.purchase_returns
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id());

drop policy if exists purchase_returns_insert_tenant on public.purchase_returns;
create policy purchase_returns_insert_tenant on public.purchase_returns
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists customers_tenant_all on public.customers;
create policy customers_tenant_all on public.customers
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

-- Immutable customer ledger: SELECT + INSERT only
drop policy if exists customer_ledger_select_tenant on public.customer_ledger;
create policy customer_ledger_select_tenant on public.customer_ledger
  for select to authenticated
  using (pharmacy_id = public.current_pharmacy_id());

drop policy if exists customer_ledger_insert_tenant on public.customer_ledger;
create policy customer_ledger_insert_tenant on public.customer_ledger
  for insert to authenticated
  with check (pharmacy_id = public.current_pharmacy_id());

drop policy if exists demand_book_tenant_all on public.demand_book;
create policy demand_book_tenant_all on public.demand_book
  for all to authenticated
  using (pharmacy_id = public.current_pharmacy_id())
  with check (pharmacy_id = public.current_pharmacy_id());

-- =============================================================================
-- 4. ATOMIC RPC: receive_purchase_invoice
-- =============================================================================

create or replace function public.receive_purchase_invoice(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pharmacy_id uuid;
  v_staff_id uuid;
  v_supplier_id uuid;
  v_invoice_no text;
  v_purchase_date date;
  v_paid_amount numeric(12,2);
  v_note text;
  v_items jsonb;
  v_item jsonb;
  v_subtotal numeric(12,2) := 0.00;
  v_discount_total numeric(12,2) := 0.00;
  v_tax_total numeric(12,2) := 0.00;
  v_net_total numeric(12,2) := 0.00;
  v_due_amount numeric(12,2);
  v_status text;
  v_purchase_id uuid;
  v_supplier public.suppliers%rowtype;
  v_med_id uuid;
  v_batch_no text;
  v_expiry_date date;
  v_qty_base integer;
  v_unit_label text;
  v_purchase_rate numeric(12,2);
  v_retail_rate numeric(12,2);
  v_disc_pct numeric(5,2);
  v_tax_pct numeric(5,2);
  v_line_gross numeric(12,2);
  v_line_disc numeric(12,2);
  v_line_taxable numeric(12,2);
  v_line_tax numeric(12,2);
  v_line_net numeric(12,2);
  v_batch_id uuid;
  v_new_qty integer;
begin
  v_pharmacy_id := public.current_pharmacy_id();
  if v_pharmacy_id is null then
    raise exception 'UNAUTHORIZED: active staff profile not found';
  end if;

  select id into v_staff_id
  from public.staff_profiles
  where auth_user_id = auth.uid() and pharmacy_id = v_pharmacy_id and is_active = true
  limit 1;

  v_supplier_id := nullif(p_payload->>'supplier_id', '')::uuid;
  v_invoice_no := upper(nullif(trim(p_payload->>'invoice_number'), ''));
  v_purchase_date := coalesce(nullif(p_payload->>'purchase_date', '')::date, current_date);
  v_paid_amount := greatest(coalesce((p_payload->>'paid_amount')::numeric(12,2), 0.00), 0.00);
  v_note := nullif(trim(p_payload->>'note'), '');
  v_items := p_payload->'items';

  if v_supplier_id is null or v_invoice_no is null then
    raise exception 'INVALID_PAYLOAD: supplier_id and invoice_number are required';
  end if;

  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'INVALID_PAYLOAD: at least one purchase item is required';
  end if;

  -- Lock supplier row FOR UPDATE
  select * into v_supplier
  from public.suppliers
  where id = v_supplier_id and pharmacy_id = v_pharmacy_id
  for update;

  if not found then
    raise exception 'SUPPLIER_NOT_FOUND';
  end if;

  -- Pass 1: calculate totals strictly server-side
  for v_item in select value from jsonb_array_elements(v_items)
  loop
    v_qty_base := (v_item->>'qty_base_units')::integer;
    v_purchase_rate := round(coalesce((v_item->>'purchase_rate')::numeric(12,2), 0.00), 2);
    v_disc_pct := least(greatest(coalesce((v_item->>'discount_percent')::numeric(5,2), 0.00), 0.00), 100.00);
    v_tax_pct := least(greatest(coalesce((v_item->>'tax_percent')::numeric(5,2), 0.00), 0.00), 100.00);

    if v_qty_base is null or v_qty_base <= 0 then
      raise exception 'INVALID_QTY: qty_base_units must be positive';
    end if;

    v_line_gross := round(v_purchase_rate * v_qty_base, 2);
    v_line_disc := round(v_line_gross * (v_disc_pct / 100.0), 2);
    v_line_taxable := v_line_gross - v_line_disc;
    v_line_tax := round(v_line_taxable * (v_tax_pct / 100.0), 2);
    v_line_net := v_line_taxable + v_line_tax;

    v_subtotal := v_subtotal + v_line_gross;
    v_discount_total := v_discount_total + v_line_disc;
    v_tax_total := v_tax_total + v_line_tax;
    v_net_total := v_net_total + v_line_net;
  end loop;

  if v_paid_amount > v_net_total then
    v_paid_amount := v_net_total;
  end if;

  v_due_amount := v_net_total - v_paid_amount;
  if v_due_amount = 0 then
    v_status := 'PAID';
  elsif v_paid_amount > 0 then
    v_status := 'PARTIAL';
  else
    v_status := 'DUE';
  end if;

  insert into public.purchases (
    pharmacy_id, supplier_id, invoice_number, purchase_date,
    subtotal, discount_amount, tax_amount, net_total,
    paid_amount, due_amount, status, note, created_by
  )
  values (
    v_pharmacy_id, v_supplier_id, v_invoice_no, v_purchase_date,
    v_subtotal, v_discount_total, v_tax_total, v_net_total,
    v_paid_amount, v_due_amount, v_status, v_note, v_staff_id
  )
  returning id into v_purchase_id;

  -- Pass 2: upsert batches, insert purchase_items, append immutable stock_movements
  for v_item in select value from jsonb_array_elements(v_items)
  loop
    v_med_id := (v_item->>'medicine_id')::uuid;
    v_batch_no := upper(trim(v_item->>'batch_number'));
    v_expiry_date := (v_item->>'expiry_date')::date;
    v_qty_base := (v_item->>'qty_base_units')::integer;
    v_unit_label := coalesce(nullif(trim(v_item->>'unit_label'), ''), 'Tab');
    v_purchase_rate := round(coalesce((v_item->>'purchase_rate')::numeric(12,2), 0.00), 2);
    v_retail_rate := round(coalesce((v_item->>'retail_rate')::numeric(12,2), 0.00), 2);
    v_disc_pct := least(greatest(coalesce((v_item->>'discount_percent')::numeric(5,2), 0.00), 0.00), 100.00);
    v_tax_pct := least(greatest(coalesce((v_item->>'tax_percent')::numeric(5,2), 0.00), 0.00), 100.00);

    v_line_gross := round(v_purchase_rate * v_qty_base, 2);
    v_line_disc := round(v_line_gross * (v_disc_pct / 100.0), 2);
    v_line_taxable := v_line_gross - v_line_disc;
    v_line_tax := round(v_line_taxable * (v_tax_pct / 100.0), 2);
    v_line_net := v_line_taxable + v_line_tax;

    insert into public.batches (
      pharmacy_id, medicine_id, batch_number, expiry_date,
      purchase_price, retail_price, qty_base_units, is_blocked
    )
    values (
      v_pharmacy_id, v_med_id, v_batch_no, v_expiry_date,
      v_purchase_rate, v_retail_rate, v_qty_base, false
    )
    on conflict (pharmacy_id, medicine_id, batch_number)
    do update set
      expiry_date = excluded.expiry_date,
      purchase_price = excluded.purchase_price,
      retail_price = excluded.retail_price,
      qty_base_units = public.batches.qty_base_units + excluded.qty_base_units,
      updated_at = now()
    returning id, qty_base_units into v_batch_id, v_new_qty;

    insert into public.purchase_items (
      pharmacy_id, purchase_id, medicine_id, batch_id,
      batch_number, expiry_date, qty_base_units, unit_label,
      purchase_rate, retail_rate, discount_percent, tax_percent, line_total
    )
    values (
      v_pharmacy_id, v_purchase_id, v_med_id, v_batch_id,
      v_batch_no, v_expiry_date, v_qty_base, v_unit_label,
      v_purchase_rate, v_retail_rate, v_disc_pct, v_tax_pct, v_line_net
    );

    insert into public.stock_movements (
      pharmacy_id, medicine_id, batch_id, movement_type,
      qty_delta_base_units, qty_after_base_units,
      reference_type, reference_id, reason, performed_by
    )
    values (
      v_pharmacy_id, v_med_id, v_batch_id, 'PURCHASE',
      v_qty_base, v_new_qty,
      'PURCHASE_INVOICE', v_purchase_id,
      'GRN ' || v_invoice_no, v_staff_id
    );
  end loop;

  -- Update supplier payable atomically
  update public.suppliers
  set current_payable = current_payable + v_due_amount,
      updated_at = now()
  where id = v_supplier_id
    and pharmacy_id = v_pharmacy_id;

  return jsonb_build_object(
    'ok', true,
    'purchase_id', v_purchase_id,
    'invoice_number', v_invoice_no,
    'net_total', v_net_total,
    'paid_amount', v_paid_amount,
    'due_amount', v_due_amount,
    'status', v_status
  );
end;
$$;

revoke all on function public.receive_purchase_invoice(jsonb) from public;
grant execute on function public.receive_purchase_invoice(jsonb) to authenticated;

-- =============================================================================
-- 5. ATOMIC RPC: process_purchase_return
-- =============================================================================

create or replace function public.process_purchase_return(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pharmacy_id uuid;
  v_staff_id uuid;
  v_supplier_id uuid;
  v_batch_id uuid;
  v_qty_base integer;
  v_debit_note text;
  v_reason text;
  v_note text;
  v_batch public.batches%rowtype;
  v_supplier public.suppliers%rowtype;
  v_new_qty integer;
  v_total numeric(12,2);
  v_return_id uuid;
begin
  v_pharmacy_id := public.current_pharmacy_id();
  if v_pharmacy_id is null then
    raise exception 'UNAUTHORIZED: active staff profile not found';
  end if;

  select id into v_staff_id
  from public.staff_profiles
  where auth_user_id = auth.uid() and pharmacy_id = v_pharmacy_id and is_active = true
  limit 1;

  v_supplier_id := nullif(p_payload->>'supplier_id', '')::uuid;
  v_batch_id := nullif(p_payload->>'batch_id', '')::uuid;
  v_qty_base := (p_payload->>'qty_base_units')::integer;
  v_debit_note := upper(nullif(trim(p_payload->>'debit_note_number'), ''));
  v_reason := coalesce(nullif(trim(p_payload->>'reason'), ''), 'NEAR_EXPIRY');
  v_note := nullif(trim(p_payload->>'note'), '');

  if v_supplier_id is null or v_batch_id is null or v_debit_note is null then
    raise exception 'INVALID_PAYLOAD: supplier_id, batch_id, and debit_note_number are required';
  end if;

  if v_qty_base is null or v_qty_base <= 0 then
    raise exception 'INVALID_QTY: qty_base_units must be positive';
  end if;

  select * into v_supplier
  from public.suppliers
  where id = v_supplier_id and pharmacy_id = v_pharmacy_id
  for update;

  if not found then
    raise exception 'SUPPLIER_NOT_FOUND';
  end if;

  select * into v_batch
  from public.batches
  where id = v_batch_id and pharmacy_id = v_pharmacy_id
  for update;

  if not found then
    raise exception 'BATCH_NOT_FOUND';
  end if;

  if v_batch.qty_base_units < v_qty_base then
    raise exception 'INSUFFICIENT_STOCK: batch % only has % base unit(s)', v_batch.batch_number, v_batch.qty_base_units;
  end if;

  v_new_qty := v_batch.qty_base_units - v_qty_base;
  v_total := round(v_batch.purchase_price * v_qty_base, 2);

  update public.batches
  set qty_base_units = v_new_qty,
      updated_at = now()
  where id = v_batch_id and pharmacy_id = v_pharmacy_id;

  insert into public.purchase_returns (
    pharmacy_id, supplier_id, medicine_id, batch_id, debit_note_number,
    qty_base_units, unit_cost, total_amount, reason, note, processed_by
  )
  values (
    v_pharmacy_id, v_supplier_id, v_batch.medicine_id, v_batch_id, v_debit_note,
    v_qty_base, v_batch.purchase_price, v_total, v_reason, v_note, v_staff_id
  )
  returning id into v_return_id;

  insert into public.stock_movements (
    pharmacy_id, medicine_id, batch_id, movement_type,
    qty_delta_base_units, qty_after_base_units,
    reference_type, reference_id, reason, performed_by
  )
  values (
    v_pharmacy_id, v_batch.medicine_id, v_batch_id, 'PURCHASE_RETURN',
    -v_qty_base, v_new_qty,
    'DEBIT_NOTE', v_return_id,
    'Return ' || v_debit_note || ' (' || v_reason || ')',
    v_staff_id
  );

  update public.suppliers
  set current_payable = greatest(current_payable - v_total, 0.00),
      updated_at = now()
  where id = v_supplier_id and pharmacy_id = v_pharmacy_id;

  return jsonb_build_object(
    'ok', true,
    'return_id', v_return_id,
    'debit_note_number', v_debit_note,
    'total_amount', v_total,
    'remaining_batch_qty', v_new_qty
  );
end;
$$;

revoke all on function public.process_purchase_return(jsonb) from public;
grant execute on function public.process_purchase_return(jsonb) to authenticated;

-- =============================================================================
-- 6. ATOMIC RPC: record_customer_payment
-- =============================================================================

create or replace function public.record_customer_payment(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pharmacy_id uuid;
  v_staff_id uuid;
  v_customer_id uuid;
  v_amount numeric(12,2);
  v_payment_method text;
  v_note text;
  v_customer public.customers%rowtype;
  v_new_balance numeric(12,2);
  v_ledger_id uuid;
begin
  v_pharmacy_id := public.current_pharmacy_id();
  if v_pharmacy_id is null then
    raise exception 'UNAUTHORIZED: active staff profile not found';
  end if;

  select id into v_staff_id
  from public.staff_profiles
  where auth_user_id = auth.uid() and pharmacy_id = v_pharmacy_id and is_active = true
  limit 1;

  v_customer_id := nullif(p_payload->>'customer_id', '')::uuid;
  v_amount := round(coalesce((p_payload->>'amount')::numeric(12,2), 0.00), 2);
  v_payment_method := upper(coalesce(nullif(trim(p_payload->>'payment_method'), ''), 'CASH'));
  v_note := nullif(trim(p_payload->>'note'), '');

  if v_customer_id is null or v_amount <= 0 then
    raise exception 'INVALID_PAYLOAD: customer_id and positive amount are required';
  end if;

  select * into v_customer
  from public.customers
  where id = v_customer_id and pharmacy_id = v_pharmacy_id
  for update;

  if not found then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;

  if v_amount > v_customer.current_balance then
    raise exception 'OVERPAYMENT: payment % exceeds current balance %', v_amount, v_customer.current_balance;
  end if;

  v_new_balance := v_customer.current_balance - v_amount;

  update public.customers
  set current_balance = v_new_balance,
      updated_at = now()
  where id = v_customer_id and pharmacy_id = v_pharmacy_id;

  insert into public.customer_ledger (
    pharmacy_id, customer_id, entry_type,
    debit_amount, credit_amount, balance_after,
    payment_method, note, created_by
  )
  values (
    v_pharmacy_id, v_customer_id, 'PAYMENT_RECEIVED',
    0.00, v_amount, v_new_balance,
    v_payment_method, v_note, v_staff_id
  )
  returning id into v_ledger_id;

  return jsonb_build_object(
    'ok', true,
    'ledger_id', v_ledger_id,
    'balance_after', v_new_balance
  );
end;
$$;

revoke all on function public.record_customer_payment(jsonb) from public;
grant execute on function public.record_customer_payment(jsonb) to authenticated;
