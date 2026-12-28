# KJ Pharmacy POS — Project Handoff (`docs/HANDOFF.md`)

**Status:** Phases 1–6 Complete Locally (Commercial Polish Ready)  
**GitHub Remote:** `https://github.com/RabeetEngineer/kj-pharmacy-pos.git` (last push: `943976c`)  
**Database Isolation:** Dedicated Supabase Project #2 (`kj-pharmacy-pos`).  
**New SQL Migration Needed for Phase 6?** **NO** — all tables and columns required by Phase 6 already exist in `001`–`004`.

---

## 1. SQL Migration Order (Supabase SQL Editor)

All four migrations must be applied in order on `kj-pharmacy-pos`:
1. `supabase/migrations/001_phase1_core.sql`
2. `supabase/migrations/002_phase3_checkout_rpc.sql`
3. `supabase/migrations/003_phase4_purchases_khata.sql`
4. `supabase/migrations/004_phase5_compliance.sql`

Optional demo seed: `supabase/seed_demo.sql` (5 Pakistani medicines × 2 batches each).  
UI starter pack: `25 PK Starter` button on `/inventory` loads 25 common Pakistani medicines cleanly.

---

## 2. Complete Route & Feature Map

| Route | Purpose |
| :--- | :--- |
| `/login` | Supabase Auth email/password Sign In & Create Owner Account |
| `/setup` | Atomic owner onboarding (creates first Pharmacy + `owner` staff profile) |
| `/pos` | Locked v2.5 Hybrid High-Density ERP Grid, `F1`–`F12`, `5*panadol`, GS1 2D scan, FEFO auto-split, Schedule G enforcement, Offline Dexie queue, `Alt+G` substitutes, `F6` Demand Book, `F9`/`F11` Hold/Recall, `Cash Book`, `Recent Bills`, 80mm thermal receipt print |
| `/inventory` | Live Salts, Medicines CRUD, Bulk CSV Import, 25 PK Starter Pack, Demo Data, Batches & Stock-In (with GS1 auto-fill), expiry pills, block/unblock |
| `/purchases` | Suppliers directory, payable tracking, quick payment, multi-line Receive Purchase Bill (GRN RPC), Distributor Batch Returns (Debit Note RPC) |
| `/expiry` | 30 / 60 / 90-day Expiry Control Center with cost-at-risk KPIs, manufacturer filter, one-click Return to Distributor |
| `/khata` | Customer Udhaar Khata, aging buckets (`0-30d`/`31-60d`/`60+`), Receive Payment RPC, Ledger Statement, zero-cost WhatsApp reminder links |
| `/compliance` | DRAP Schedule B & D Register (filter + CSV + print), Schedule G license guard, Batch Recall Traceability, Tax & FBR Tier-1 Readiness summary |
| `/reports` | Profit, Loss & Tax Reports (`Today`/`7d`/`Month`/Custom), exact integer-paisa COGS from `cost_price_snapshot`, Gross Profit, Margin %, Top 10 Medicines, CSV & A4 Print |
| `/settings` | Store Settings (`drug_license_type`, `fbr_enabled`, `fbr_pos_id`), Owner-only Staff Team creation/role/suspend management, Read-only Audit Logs viewer |
| `/admin` | Responsive owner dashboard with live KPIs |
| `/manifest.webmanifest` | Installable PWA manifest (`#0E7C86` theme, `#EEF4F6` background) |

---

## 3. Live QA Checklist

- [ ] Sign up / Sign in at `/login` -> complete `/setup`
- [ ] Click `Load Demo Data` & `25 PK Starter` on `/inventory`
- [ ] Test **Import CSV** with sample template + verify duplicate skipping
- [ ] Test GS1 DataMatrix scan in `/inventory` Stock-In & `/pos` `F1` search
- [ ] Complete a cash sale (`F12`) & verify 80mm print receipt + stock deduction
- [ ] Toggle browser offline -> queue a sale -> reconnect -> verify auto-sync in `Sync Queue`
- [ ] Receive a Purchase Bill on `/purchases`, view `/expiry`, and click `Return to Distributor`
- [ ] Add a Khata customer, receive partial payment, test WhatsApp reminder link
- [ ] Trace a batch in `/compliance` Recall tab & verify `/reports` COGS + Margin %
- [ ] Add a cashier in `/settings` -> confirm owner-only protection

---

## 4. Verification Gate Results

- `npx.cmd tsc --noEmit` -> **PASSED** (0 errors)
- `npm.cmd test` -> **PASSED** (12 test files, 38/38 tests passed in 2.05s)
- `npm.cmd run build` -> **PASSED** (Next.js 16.5.3 Turbopack; 14 app routes + `/manifest.webmanifest`, `ƒ Proxy (Middleware)` active)
- `git status` -> Confirmed `.env.local` is ignored and NOT tracked.

---

## 5. End-of-Day Push & Home Laptop Sync

```powershell
git status
git add .
git commit -m "feat: phases 2-6 complete kj-pharmacy-pos commercial saas"
git push origin main
```

On Home Laptop: `git pull origin main`, `npm.cmd install`, ensure local `.env.local` exists with `kj-pharmacy-pos` keys, then `npm.cmd run dev`.
