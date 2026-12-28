-- =============================================================================
-- KJ Pharmacy POS — 005 Grants Fix (Schema, Tables, Sequences & Routines)
-- Target: Supabase Project #2 (kj-pharmacy-pos)
-- Fixes: "permission denied for table pharmacies" (and related tables)
-- Note: RLS remains enabled on all business tables — authenticated users are
--       still strictly isolated to public.current_pharmacy_id().
-- Idempotent: Safe to re-run.
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- Service role (server-side onboarding / staff creation via admin.ts)
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;

-- Authenticated role (tenant-scoped strictly by RLS policies)
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all routines in schema public to authenticated;

-- Ensure future migrations automatically receive matching grants
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;
alter default privileges in schema public
  grant all on routines to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant execute on routines to authenticated;
