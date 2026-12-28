-- =============================================================================
-- KJ Pharmacy POS — 006 Checkout RPC Block Critical Expiry (<=30d) & Udhaar Sync
-- Target: Supabase Project #2 (kj-pharmacy-pos)
-- Idempotent: Safe to re-run.
-- =============================================================================

create or replace function public.complete_pharmacy_sale(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pharmacy_id uuid;
  v_cashier_id uuid;
  v_client_tx_id uuid;
  v_counter_code text;
  v_bill_type text;
  v_payment_mode text;
  v_customer_id uuid;
  v_customer_name text;
  v_customer_phone text;
  v_prescriber_name text;
  v_cash_received numeric(12,2);
  v_change_amount numeric(12,2);
  v_existing_sale public.sales%rowtype;
  v_next_seq bigint;
  v_invoice_number text;
  v_sale_id uuid;
  v_gross_total numeric(12,2) := 0.00;
  v_discount_total numeric(12,2) := 0.00;
  v_tax_total numeric(12,2) := 0.00;
  v_net_total numeric(12,2) := 0.00;
  v_item jsonb;
  v_items jsonb;
  v_med_id uuid;
  v_batch_id uuid;
  v_batch public.batches%rowtype;
  v_customer public.customers%rowtype;
  v_new_balance numeric(12,2);
  v_qty_base integer;
  v_unit_label text;
  v_unit_price numeric(12,2);
  v_disc_pct numeric(5,2);
  v_tax_pct numeric(5,2);
  v_line_gross numeric(12,2);
  v_line_disc numeric(12,2);
  v_line_taxable numeric(12,2);
  v_line_tax numeric(12,2);
  v_line_net numeric(12,2);
  v_new_qty integer;
  v_delta integer;
  v_updated_batches jsonb := '[]'::jsonb;
begin
  v_pharmacy_id := public.current_pharmacy_id();
  if v_pharmacy_id is null then
    raise exception 'UNAUTHORIZED: active staff profile not found for current user';
  end if;

  select sp.id into v_cashier_id
  from public.staff_profiles sp
  where sp.auth_user_id = auth.uid()
    and sp.pharmacy_id = v_pharmacy_id
    and sp.is_active = true
  limit 1;

  v_client_tx_id := nullif(p_payload->>'client_tx_id', '')::uuid;
  if v_client_tx_id is null then
    raise exception 'INVALID_PAYLOAD: client_tx_id is required';
  end if;

  select * into v_existing_sale
  from public.sales s
  where s.pharmacy_id = v_pharmacy_id
    and s.client_tx_id = v_client_tx_id
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'sale_id', v_existing_sale.id,
      'invoice_number', v_existing_sale.invoice_number,
      'net_payable', v_existing_sale.net_payable,
      'cash_received', v_existing_sale.cash_received,
      'change_amount', v_existing_sale.change_amount,
      'created_at', v_existing_sale.created_at,
      'updated_batches', '[]'::jsonb
    );
  end if;

  v_counter_code := upper(coalesce(nullif(trim(p_payload->>'counter_code'), ''), 'C1'));
  v_bill_type := upper(coalesce(nullif(trim(p_payload->>'bill_type'), ''), 'SALE'));
  if v_bill_type not in ('SALE', 'RETURN') then
    raise exception 'INVALID_PAYLOAD: bill_type must be SALE or RETURN';
  end if;

  v_payment_mode := upper(coalesce(nullif(trim(p_payload->>'payment_mode'), ''), 'CASH'));
  if v_payment_mode not in ('CASH', 'CARD', 'UDHAAR', 'SPLIT') then
    raise exception 'INVALID_PAYLOAD: invalid payment_mode';
  end if;

  v_customer_id := nullif(trim(p_payload->>'customer_id'), '')::uuid;
  v_customer_name := coalesce(nullif(trim(p_payload->>'customer_name'), ''), 'Walk-in Patient');
  v_customer_phone := nullif(trim(p_payload->>'customer_phone'), '');
  v_prescriber_name := nullif(trim(p_payload->>'prescriber_name'), '');
  v_cash_received := greatest(coalesce((p_payload->>'cash_received')::numeric(12,2), 0.00), 0.00);
  v_items := p_payload->'items';

  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'INVALID_PAYLOAD: at least one sale item is required';
  end if;

  insert into public.counter_sequences (pharmacy_id, counter_code, last_number)
  values (v_pharmacy_id, v_counter_code, 1)
  on conflict (pharmacy_id, counter_code)
  do update set
    last_number = public.counter_sequences.last_number + 1,
    updated_at = now()
  returning last_number into v_next_seq;

  v_invoice_number := v_counter_code || '-' || lpad(v_next_seq::text, 4, '0');

  -- Pass 1: lock batches FOR UPDATE & strictly reject blocked / expired / <=30d critical expiry
  for v_item in
    select value from jsonb_array_elements(v_items) order by (value->>'batch_id')
  loop
    v_med_id := (v_item->>'medicine_id')::uuid;
    v_batch_id := (v_item->>'batch_id')::uuid;
    v_qty_base := (v_item->>'qty_base_units')::integer;
    v_unit_price := round(coalesce((v_item->>'unit_price')::numeric(12,2), 0.00), 2);
    v_disc_pct := least(greatest(coalesce((v_item->>'discount_percent')::numeric(5,2), 0.00), 0.00), 100.00);
    v_tax_pct := least(greatest(coalesce((v_item->>'tax_percent')::numeric(5,2), 0.00), 0.00), 100.00);

    if v_qty_base is null or v_qty_base <= 0 then
      raise exception 'INVALID_QTY: qty_base_units must be positive';
    end if;

    select * into v_batch
    from public.batches b
    where b.id = v_batch_id and b.pharmacy_id = v_pharmacy_id and b.medicine_id = v_med_id
    for update;

    if not found then
      raise exception 'BATCH_NOT_FOUND:%:%', v_med_id, v_batch_id;
    end if;

    if v_bill_type = 'SALE' then
      if v_batch.is_blocked then
        raise exception 'BATCH_BLOCKED:%:%', v_med_id, v_batch.batch_number;
      end if;

      if v_batch.expiry_date < current_date then
        raise exception 'BATCH_EXPIRED:%:%', v_med_id, v_batch.batch_number;
      end if;

      if v_batch.expiry_date <= (current_date + 30) then
        raise exception 'BATCH_CRITICAL_EXPIRY:%:%', v_med_id, v_batch.batch_number;
      end if;

      if v_batch.qty_base_units < v_qty_base then
        raise exception 'INSUFFICIENT_STOCK:%:%:%', v_med_id, v_batch.batch_number, v_batch.qty_base_units;
      end if;
    end if;

    v_line_gross := round(v_unit_price * v_qty_base, 2);
    v_line_disc := round(v_line_gross * (v_disc_pct / 100.0), 2);
    v_line_taxable := v_line_gross - v_line_disc;
    v_line_tax := round(v_line_taxable * (v_tax_pct / 100.0), 2);
    v_line_net := v_line_taxable + v_line_tax;

    v_gross_total := v_gross_total + v_line_gross;
    v_discount_total := v_discount_total + v_line_disc;
    v_tax_total := v_tax_total + v_line_tax;
    v_net_total := v_net_total + v_line_net;
  end loop;

  v_change_amount := greatest(v_cash_received - v_net_total, 0.00);

  insert into public.sales (
    pharmacy_id, client_tx_id, invoice_number, counter_code, cashier_id,
    bill_type, payment_mode, customer_id, customer_name, customer_phone, prescriber_name,
    gross_amount, discount_amount, tax_amount, net_payable,
    cash_received, change_amount, sync_status
  )
  values (
    v_pharmacy_id, v_client_tx_id, v_invoice_number, v_counter_code, v_cashier_id,
    v_bill_type, v_payment_mode, v_customer_id, v_customer_name, v_customer_phone, v_prescriber_name,
    v_gross_total, v_discount_total, v_tax_total, v_net_total,
    v_cash_received, v_change_amount, 'SYNCED'
  )
  returning id into v_sale_id;

  -- Pass 2: insert sale_items, update batches, append stock_movements & audit overrides
  for v_item in
    select value from jsonb_array_elements(v_items) order by (value->>'batch_id')
  loop
    v_med_id := (v_item->>'medicine_id')::uuid;
    v_batch_id := (v_item->>'batch_id')::uuid;
    v_qty_base := (v_item->>'qty_base_units')::integer;
    v_unit_label := coalesce(nullif(trim(v_item->>'unit_label'), ''), 'Tab');
    v_unit_price := round(coalesce((v_item->>'unit_price')::numeric(12,2), 0.00), 2);
    v_disc_pct := least(greatest(coalesce((v_item->>'discount_percent')::numeric(5,2), 0.00), 0.00), 100.00);
    v_tax_pct := least(greatest(coalesce((v_item->>'tax_percent')::numeric(5,2), 0.00), 0.00), 100.00);

    select * into v_batch
    from public.batches b
    where b.id = v_batch_id and b.pharmacy_id = v_pharmacy_id and b.medicine_id = v_med_id;

    v_line_gross := round(v_unit_price * v_qty_base, 2);
    v_line_disc := round(v_line_gross * (v_disc_pct / 100.0), 2);
    v_line_taxable := v_line_gross - v_line_disc;
    v_line_tax := round(v_line_taxable * (v_tax_pct / 100.0), 2);
    v_line_net := v_line_taxable + v_line_tax;

    if v_bill_type = 'SALE' then
      v_delta := -v_qty_base;
      v_new_qty := v_batch.qty_base_units - v_qty_base;
      if v_new_qty < 0 then
        raise exception 'INSUFFICIENT_STOCK:%:%:%', v_med_id, v_batch.batch_number, v_batch.qty_base_units;
      end if;
    else
      v_delta := v_qty_base;
      v_new_qty := v_batch.qty_base_units + v_qty_base;
    end if;

    insert into public.sale_items (
      pharmacy_id, sale_id, medicine_id, batch_id,
      qty_base_units, unit_label, unit_price, cost_price_snapshot,
      discount_percent, tax_percent, discount_amount, tax_amount, line_total
    )
    values (
      v_pharmacy_id, v_sale_id, v_med_id, v_batch_id,
      v_qty_base, v_unit_label, v_unit_price, v_batch.purchase_price,
      v_disc_pct, v_tax_pct, v_line_disc, v_line_tax, v_line_net
    );

    update public.batches set qty_base_units = v_new_qty, updated_at = now()
    where id = v_batch_id and pharmacy_id = v_pharmacy_id;

    insert into public.stock_movements (
      pharmacy_id, medicine_id, batch_id, movement_type,
      qty_delta_base_units, qty_after_base_units,
      reference_type, reference_id, reason, performed_by
    )
    values (
      v_pharmacy_id, v_med_id, v_batch_id,
      case when v_bill_type = 'SALE' then 'SALE' else 'SALE_RETURN' end,
      v_delta, v_new_qty, 'POS_INVOICE', v_sale_id,
      v_invoice_number || ' (' || v_bill_type || ')', v_cashier_id
    );

    if v_bill_type = 'SALE' and v_unit_price < v_batch.purchase_price then
      insert into public.audit_logs (
        pharmacy_id, actor_id, action, entity_type, entity_id, reason, metadata
      )
      values (
        v_pharmacy_id, v_cashier_id, 'PRICE_BELOW_COST_OVERRIDE', 'sale_items', v_sale_id,
        'Sold below batch purchase cost on invoice ' || v_invoice_number,
        jsonb_build_object('invoice_number', v_invoice_number, 'batch_number', v_batch.batch_number, 'unit_price', v_unit_price, 'cost_price', v_batch.purchase_price)
      );
    end if;

    v_updated_batches := v_updated_batches || jsonb_build_array(
      jsonb_build_object('batch_id', v_batch_id, 'medicine_id', v_med_id, 'qty_base_units', v_new_qty)
    );
  end loop;

  -- Post UDHAAR debit/credit atomically to customer_ledger (mandatory customer_id + credit limit check)
  if v_payment_mode = 'UDHAAR' then
    if v_customer_id is null then
      raise exception 'UDHAAR_CUSTOMER_REQUIRED: Select a Khata customer for Udhaar bills';
    end if;

    select * into v_customer
    from public.customers
    where id = v_customer_id and pharmacy_id = v_pharmacy_id
    for update;

    if not found then
      raise exception 'CUSTOMER_NOT_FOUND';
    end if;

    if v_bill_type = 'SALE' then
      v_new_balance := v_customer.current_balance + v_net_total;
      if v_customer.credit_limit > 0 and v_new_balance > v_customer.credit_limit then
        raise exception 'CREDIT_LIMIT_EXCEEDED: Balance % exceeds limit %', v_new_balance, v_customer.credit_limit;
      end if;

      update public.customers set current_balance = v_new_balance, updated_at = now()
      where id = v_customer_id and pharmacy_id = v_pharmacy_id;

      insert into public.customer_ledger (
        pharmacy_id, customer_id, entry_type, debit_amount, credit_amount,
        balance_after, ref_id, payment_method, note, created_by
      )
      values (
        v_pharmacy_id, v_customer_id, 'SALE_CREDIT', v_net_total, 0.00,
        v_new_balance, v_sale_id, 'UDHAAR', 'POS Sale ' || v_invoice_number, v_cashier_id
      );
    else
      v_new_balance := greatest(v_customer.current_balance - v_net_total, 0.00);
      update public.customers set current_balance = v_new_balance, updated_at = now()
      where id = v_customer_id and pharmacy_id = v_pharmacy_id;

      insert into public.customer_ledger (
        pharmacy_id, customer_id, entry_type, debit_amount, credit_amount,
        balance_after, ref_id, payment_method, note, created_by
      )
      values (
        v_pharmacy_id, v_customer_id, 'RETURN_CREDIT', 0.00, v_net_total,
        v_new_balance, v_sale_id, 'UDHAAR', 'POS Return ' || v_invoice_number, v_cashier_id
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'sale_id', v_sale_id,
    'invoice_number', v_invoice_number,
    'net_payable', v_net_total,
    'cash_received', v_cash_received,
    'change_amount', v_change_amount,
    'created_at', now(),
    'updated_batches', v_updated_batches
  );
end;
$$;

revoke all on function public.complete_pharmacy_sale(jsonb) from public;
grant execute on function public.complete_pharmacy_sale(jsonb) to authenticated;
