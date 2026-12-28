import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getAuthAndStaff } from '@/lib/supabase/auth';
import { SetupForm } from '@/features/auth/SetupForm';

async function SetupContent() {
  await connection();
  const { user, staff } = await getAuthAndStaff();

  if (!user) {
    redirect('/login?next=/setup');
  }

  if (staff) {
    redirect('/inventory');
  }

  return <SetupForm email={user.email} />;
}

export default function SetupPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#EEF4F6] px-4 py-10 text-[#14313A]">
      <Suspense
        fallback={
          <div className="w-full max-w-xl rounded-xl border border-[#D5E2E6] bg-white p-8 text-center text-sm text-[#527079]">
            Checking pharmacy setup...
          </div>
        }
      >
        <SetupContent />
      </Suspense>
    </div>
  );
}
