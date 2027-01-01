-- =============================================================================
-- KJ Pharmacy POS — Migration 008: DRAP Registration Metadata & Bonus Stock
-- Additive & idempotent. Safe to run in Supabase SQL Editor.
-- Does NOT modify migrations 001–007.
-- =============================================================================

-- 1. Extend global master_medicines with official DRAP columns
alter table public.master_medicines
  add column if not exists drap_reg_no text;

alter table public.master_medicines
  add column if not exists license_no text;

alter table public.master_medicines
  add column if not exists category text;

alter table public.master_medicines
  add column if not exists effective_from date;

-- Unique index so repeat DRAP imports update prices cleanly with zero duplicates
create unique index if not exists uq_master_medicines_drap_reg_pack
  on public.master_medicines (drap_reg_no, pack_size)
  where drap_reg_no is not null;

-- 2. Extend public.purchase_items with Bonus Stock & Effective Unit Cost
alter table public.purchase_items
  add column if not exists bonus_qty numeric not null default 0;

alter table public.purchase_items
  add column if not exists trade_discount_pct numeric not null default 0;

alter table public.purchase_items
  add column if not exists effective_unit_cost numeric;
