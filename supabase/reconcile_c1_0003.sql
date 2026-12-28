-- =============================================================================
-- Safe one-shot reconciliation for invoice C1-0003 (haji akram, PKR 35.00)
-- Only links C1-0003 if its customer_id is currently NULL.
-- =============================================================================
do $$
declare
  v_sale record;
  v_customer record;
  v_new_balance numeric(12,2);
begin
  select * into v_sale
  from public.sales
  where invoice_number = 'C1-0003'
    and payment_mode = 'UDHAAR'
    and customer_id is null
  limit 1;

  if not found then
    raise notice 'Invoice C1-0003 is already linked or not found.';
    return;
  end if;

  select * into v_customer
  from public.customers
  where pharmacy_id = v_sale.pharmacy_id
    and lower(trim(name)) = lower(trim('haji akram'))
  limit 1
  for update;

  if not found then
    raise notice 'Customer Haji Akram not found in pharmacy %', v_sale.pharmacy_id;
    return;
  end if;

  v_new_balance := v_customer.current_balance + v_sale.net_payable;

  update public.sales
  set customer_id = v_customer.id
  where id = v_sale.id;

  update public.customers
  set current_balance = v_new_balance, updated_at = now()
  where id = v_customer.id;

  insert into public.customer_ledger (
    pharmacy_id, customer_id, entry_type, debit_amount, credit_amount,
    balance_after, ref_id, payment_method, note
  )
  values (
    v_sale.pharmacy_id, v_customer.id, 'SALE_CREDIT', v_sale.net_payable, 0.00,
    v_new_balance, v_sale.id, 'UDHAAR', 'Reconciled POS Sale ' || v_sale.invoice_number
  );

  raise notice 'Reconciled C1-0003 (PKR %) to % — new balance: %', v_sale.net_payable, v_customer.name, v_new_balance;
end $$;
