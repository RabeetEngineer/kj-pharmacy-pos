# KJ Pharmacy POS — Project Handoff (`docs/HANDOFF.md`)

**Status:** Phase 1 Complete (Scaffolding, Schema, Core Pure Logic, Tests & v2.5 UI Shell)  
**GitHub Remote:** `https://github.com/RabeetEngineer/kj-pharmacy-pos.git`  
**Database Isolation:** Dedicated Supabase Project #2 (`kj-pharmacy-pos`) — separate from KJ Restaurant SaaS.  
**Design Lock:** v2.5 Hybrid High-Density ERP Grid (Teal `#095A66 -> #0E7C86`, Canvas `#EEF4F6`, Navy `#0F2B33`).  
**Tauri Desktop Wrapper:** Intentionally NOT installed yet (planned for Phase 6).

---

## 1. Completed in Phase 1

- **Project Stack:** Next.js (App Router), TypeScript, Tailwind CSS v4, Lucide React, `@supabase/supabase-js`, `@supabase/ssr`, Vitest.
- **Modular Architecture:**
  - `src/features/catalog` — Generic salt & medicine master types/shell
  - `src/features/pos` — v2.5 High-Density ERP Grid (`PosWorkspace.tsx`, `badges.tsx`, `sample-data.ts`)
  - `src/features/inventory` — Expiry status & day-count helpers + Inventory shell page
  - `src/features/purchases` — Placeholder for Phase 3 (GRN, bonus qty, returns)
  - `src/features/khata` — Placeholder for Phase 3/5 (Customer/supplier credit ledgers)
  - `src/features/sync` — Placeholder for Phase 4 (Offline IndexedDB outbox + sync)
  - `src/lib/supabase/client.ts` & `src/lib/supabase/server.ts` — Browser/Server Supabase SSR clients
  - `src/lib/money/index.ts` — Exact integer-paisa helpers (`toPaisa`, `fromPaisa`, `formatPaisa`, `calcGross`, `calcDiscount`, `calcTax`, `calcLineTotal`, `calcChange`)
  - `src/lib/units/index.ts` — Integer base-unit conversions & FEFO batch selector (`toBaseUnits`, `breakdownBaseUnits`, `formatStockBreakdown`, `isBatchExpired`, `pickFefoBatches`)
- **Database Migration (`supabase/migrations/001_phase1_core.sql`):**
  - Tables: `pharmacies`, `staff_profiles`, `generic_salts`, `medicines`, `batches`, `stock_movements`, `sales`, `sale_items`, `audit_logs`.
  - Strict stock integrity (`INTEGER` base units, `qty_base_units >= 0`).
  - Strict money integrity (`NUMERIC(12,2)` on all money columns).
  - Offline-first idempotency (`sales.client_tx_id UUID NOT NULL` with `UNIQUE (pharmacy_id, client_tx_id)` + `counter_code`).
  - Multi-tenant RLS enabled on all tables using `SECURITY DEFINER` helper `public.current_pharmacy_id()`.
  - FEFO index `(pharmacy_id, medicine_id, expiry_date ASC)` + search indexes on `brand_name`, `barcode`, `batch_number`.
- **Routes Built:**
  - `/` -> redirects cleanly to `/pos`
  - `/pos` -> Full v2.5 High-Density ERP Grid skeleton with sample rows, `Rx`/`OTC` pills, `AI Scan Rx` native `<dialog>` stub, Settlement bar with `Change` pill spacing, and Function-Key bar
  - `/inventory` -> Medicine & Batch list shell with base-unit & pack breakdown
  - `/admin` -> Dashboard shell overview
- **Security & Git Hygiene:**
  - `.gitignore` strictly ignores `.env`, `.env.local`, `.env.*.local`, `node_modules`, `.next` (while keeping `.env.example` tracked).
  - `.env.example` contains blank placeholders only.

---

## 2. Verification Gate Results

- `npx.cmd tsc --noEmit` -> **PASSED** (0 errors)
- `npm.cmd test` -> **PASSED** (2 test files, 9/9 tests passed in 1.46s)
- `npm.cmd run build` -> **PASSED** (Next.js 16.5.3 Turbopack; routes `/`, `/_not-found`, `/admin`, `/inventory`, `/pos`)
- `git status` -> Verified no `.env.local` or secrets staged/tracked.

---

## 3. Pending Manual Steps (Before Phase 2)

1. Create a new dedicated Supabase project named `kj-pharmacy-pos` (**do NOT reuse KJ Restaurant SaaS credentials**).
2. Open the Supabase SQL Editor for `kj-pharmacy-pos` and execute `supabase/migrations/001_phase1_core.sql`.
3. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Verify `.env.local` is never committed (`git status`).
5. Push Phase 1 to GitHub `origin main` (commands provided in the final report).

---

## 4. Exact Phase 2 Next Task

**Phase 2: Authentication + Live Medicine/Batch CRUD + Live POS Checkout**
1. Build `/login` using Supabase Auth + session middleware protecting `/pos`, `/inventory`, and `/admin`.
2. Add onboarding/seed script creating the first pharmacy, owner `staff_profiles` row, and sample Pakistani pharmacy catalog.
3. Connect `/inventory` to live `generic_salts`, `medicines`, and `batches` CRUD with `audit_logs` on stock overrides.
4. Connect `/pos` barcode/name/salt search, `Alt+G` generic substitute modal, and real FEFO checkout writing atomically to `sales`, `sale_items`, `batches`, and `stock_movements`.

---

## 5. Office PC ↔ Home Laptop Sync Checklist

- **Before leaving Office PC:**
  1. `npx.cmd tsc --noEmit`
  2. `npm.cmd test`
  3. `git status` (confirm NO `.env.local` or secrets)
  4. `git add . && git commit -m "chore: end-of-day handoff" && git push origin main`
- **When opening on Home Laptop:**
  1. `git pull origin main`
  2. `npm.cmd install` (only if `package.json` / `package-lock.json` changed)
  3. Ensure local `.env.local` exists with `kj-pharmacy-pos` keys (never committed to Git).
  4. Read `docs/HANDOFF.md` before starting the next phase.
  5. `npm.cmd run dev` and open `http://localhost:3000/pos`.
