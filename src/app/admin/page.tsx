import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Database,
  ShieldCheck,
  Users,
} from 'lucide-react';

const PHASE_CARDS = [
  {
    title: 'Multi-Tenant Isolation',
    status: 'Schema Ready',
    description:
      'Every table enforces pharmacy_id with SECURITY DEFINER helper current_pharmacy_id() and strict RLS policies.',
    icon: ShieldCheck,
  },
  {
    title: 'Staff Roles & Shifts',
    status: 'Phase 2',
    description:
      'Owner, Pharmacist, Cashier, and Storekeeper role-based access with counter code assignment (C1, C2).',
    icon: Users,
  },
  {
    title: 'Dedicated Database',
    status: 'Pending Env',
    description:
      'Isolated Supabase Project #2 (kj-pharmacy-pos). Run supabase/migrations/001_phase1_core.sql and fill .env.local.',
    icon: Database,
  },
  {
    title: 'Offline Outbox & Sync',
    status: 'Phase 4',
    description:
      'client_tx_id UUID idempotency key is already wired on public.sales for safe offline-first multi-counter replay.',
    icon: Activity,
  },
];

export default function AdminPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      <header className="bg-gradient-to-r from-[#095A66] to-[#0E7C86] text-white shadow-sm">
        <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white/15 text-sm font-black ring-1 ring-white/25">
              KJ
            </div>
            <div className="leading-tight">
              <h1 className="text-sm font-bold tracking-tight">Admin Dashboard</h1>
              <p className="text-[11px] text-teal-100">
                Phase 1 architecture overview &amp; SaaS control shell
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5" aria-label="Workspace navigation">
            <Link
              href="/pos"
              className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-teal-100 hover:bg-white/15 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              POS
            </Link>
            <Link
              href="/inventory"
              className="rounded px-2.5 py-1 text-xs font-medium text-teal-100 hover:bg-white/15 hover:text-white"
            >
              Inventory
            </Link>
            <Link
              href="/admin"
              className="rounded bg-white/20 px-2.5 py-1 text-xs font-semibold text-white"
            >
              Admin
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-5">
        <div className="rounded-lg border border-[#D5E2E6] bg-white p-4">
          <h2 className="text-sm font-bold text-[#0F2B33]">KJ Pharmacy POS — Phase 1 Status</h2>
          <p className="mt-1 text-xs text-[#527079]">
            Core database migration, integer-paisa money engine, integer base-unit conversions, FEFO
            batch allocation (blocking expired stock), and the v2.5 High-Density ERP POS shell are
            scaffolded. Live authentication and reports start in Phase 2.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {PHASE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <article
                key={card.title}
                className="flex flex-col gap-2 rounded-lg border border-[#D5E2E6] bg-white p-4 shadow-[0_1px_2px_rgba(15,43,51,0.04)]"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E2F4F6] text-[#095A66]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <span className="rounded-full border border-[#D5E2E6] bg-[#F3F8F9] px-2 py-0.5 text-[10px] font-semibold text-[#095A66]">
                    {card.status}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[#14313A]">{card.title}</h3>
                <p className="text-xs leading-relaxed text-[#527079]">{card.description}</p>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}
