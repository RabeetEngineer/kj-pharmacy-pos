import { Suspense } from 'react';
import { LoginForm } from '@/features/auth/LoginForm';

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#EEF4F6] px-4 py-10 text-[#14313A]">
      <Suspense
        fallback={
          <div className="w-full max-w-md rounded-xl border border-[#D5E2E6] bg-white p-8 text-center text-sm text-[#527079]">
            Loading sign-in form...
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
