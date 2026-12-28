'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { signOutAction } from '@/features/auth/actions';

const NAV_ITEMS = [
  { href: '/pos', label: 'POS' },
  { href: '/inventory', label: 'Inventory' },
  { href: '/purchases', label: 'Purchases' },
  { href: '/expiry', label: 'Expiry' },
  { href: '/khata', label: 'Khata' },
  { href: '/compliance', label: 'Compliance' },
  { href: '/reports', label: 'Reports' },
  { href: '/settings', label: 'Settings' },
  { href: '/admin', label: 'Admin' },
] as const;

export function AppHeader({
  pharmacyName,
  branchName,
  userName,
  counterCode,
  subtitle,
}: {
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  subtitle?: string;
}) {
  const pathname = usePathname();

  return (
    <header className="bg-gradient-to-r from-[#095A66] to-[#0E7C86] text-white shadow-sm">
      <div className="mx-auto flex w-full max-w-[1600px] flex-nowrap items-center justify-between gap-2 overflow-x-auto whitespace-nowrap px-3 py-1.5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white/15 text-sm font-black ring-1 ring-white/25">
            KJ
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight">{pharmacyName}</div>
            <div className="text-[11px] text-teal-100">
              {subtitle ?? branchName}
            </div>
          </div>

          <nav
            className="ml-2 hidden items-center gap-1 border-l border-white/20 pl-3 md:flex"
            aria-label="Workspace navigation"
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded px-2 py-1 text-[11px] transition ${
                    active
                      ? 'bg-white/20 font-semibold text-white'
                      : 'font-medium text-teal-100 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 text-[11px] sm:flex">
            <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono font-semibold">
              {counterCode}
            </span>
            <span className="text-teal-50">{userName}</span>
          </div>
          <form action={signOutAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-[#095A66]/60 px-2.5 py-1 text-[11px] font-semibold transition hover:bg-[#095A66]"
            >
              <LogOut className="h-3 w-3" aria-hidden="true" />
              Logout
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
