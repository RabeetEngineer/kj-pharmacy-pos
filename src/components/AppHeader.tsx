'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, CheckCircle2, LogOut, RefreshCw } from 'lucide-react';
import { signOutAction } from '@/features/auth/actions';
import { clearOfflineSessionMeta } from '@/lib/offline/session-meta';

export const APP_NAV_ITEMS = [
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

export interface AppHeaderProps {
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  isOnline?: boolean;
  pendingSyncCount?: number;
  onSyncStatusClick?: () => void;
}

export function AppHeader({
  pharmacyName,
  branchName,
  userName,
  counterCode,
  isOnline: isOnlineProp,
  pendingSyncCount = 0,
  onSyncStatusClick,
}: AppHeaderProps) {
  const pathname = usePathname();
  const [browserOnline, setBrowserOnline] = useState(true);

  useEffect(() => {
    setBrowserOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isOnline = isOnlineProp ?? browserOnline;
  const isSyncingOnline = isOnline && pendingSyncCount > 0;
  const showOfflineWarning = !isOnline;
  const statusPillClass = `inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ring-1 transition whitespace-nowrap ${
    showOfflineWarning
      ? 'bg-amber-500/25 text-amber-100 ring-amber-300/50 hover:bg-amber-500/35'
      : isSyncingOnline
        ? 'bg-sky-500/25 text-sky-50 ring-sky-200/50 hover:bg-sky-500/35'
        : 'bg-emerald-500/20 text-emerald-100 ring-emerald-300/40 hover:bg-emerald-500/30'
  }`;

  const statusContent = showOfflineWarning ? (
    <>
      <AlertTriangle className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
      <span>{pendingSyncCount > 0 ? `Off·${pendingSyncCount}` : 'Offline'}</span>
    </>
  ) : isSyncingOnline ? (
    <>
      <RefreshCw className="h-3 w-3 shrink-0 animate-spin text-sky-200" aria-hidden="true" />
      <span>Sync·{pendingSyncCount}</span>
    </>
  ) : (
    <>
      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden="true" />
      <span>Online</span>
    </>
  );

  return (
    <header className="no-print h-14 shrink-0 bg-gradient-to-r from-[#095A66] to-[#0E7C86] text-white shadow-sm">
      <div className="mx-auto flex h-full w-full max-w-[1600px] flex-nowrap items-center justify-between gap-3 overflow-x-auto whitespace-nowrap px-4">
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/15 text-sm font-black tracking-tight ring-1 ring-white/25">
            KJ
          </div>
          <div className="flex shrink-0 flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-white">{pharmacyName}</span>
            <span className="text-[11px] font-medium text-teal-100">{branchName}</span>
          </div>

          <nav
            className="ml-1 flex shrink-0 items-center gap-0.5 border-l border-white/20 pl-3"
            aria-label="Workspace navigation"
          >
            {APP_NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className={`inline-flex h-8 shrink-0 items-center rounded-md px-2.5 text-xs transition whitespace-nowrap ${
                    active
                      ? 'bg-white/20 font-semibold text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)]'
                      : 'font-medium text-teal-100 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onSyncStatusClick ? (
            <button
              type="button"
              onClick={onSyncStatusClick}
              className={statusPillClass}
              title="Connection & offline sync queue"
            >
              {statusContent}
            </button>
          ) : (
            <span className={statusPillClass} title="Connection status">
              {statusContent}
            </span>
          )}

          <div className="flex shrink-0 items-center gap-1.5 border-l border-white/20 pl-2">
            <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-white">
              {counterCode}
            </span>
            <span className="max-w-[140px] truncate text-xs font-medium text-teal-50">
              {userName}
            </span>
          </div>

          <form action={signOutAction} className="inline-flex shrink-0">
            <button
              type="submit"
              onClick={() => clearOfflineSessionMeta()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-white/25 bg-[#095A66]/70 px-2.5 text-xs font-semibold text-white transition hover:bg-[#095A66]"
              title="Logout"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Logout
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
