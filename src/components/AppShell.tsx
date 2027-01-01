import type { ReactNode } from 'react';
import { AppHeader, type AppHeaderProps } from '@/components/AppHeader';

export interface AppShellProps extends AppHeaderProps {
  children: ReactNode;
  hideMainOnPrint?: boolean;
}

export function AppShell({
  children,
  hideMainOnPrint = false,
  ...headerProps
}: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A] text-sm">
      <AppHeader {...headerProps} />
      <main
        className={`${hideMainOnPrint ? 'no-print ' : ''}mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4`}
      >
        {children}
      </main>
    </div>
  );
}
