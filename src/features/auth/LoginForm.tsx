'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Lock, Mail } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

type AuthMode = 'signin' | 'signup';

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/pos';

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === 'signin') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        if (data.user) {
          // Check if user already has a staff profile; if not, send to /setup.
          const { data: profile } = await supabase
            .from('staff_profiles')
            .select('id')
            .eq('auth_user_id', data.user.id)
            .maybeSingle();

          const safeTarget =
            nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/pos';
          router.replace(profile ? safeTarget : '/setup');
          router.refresh();
        }
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) {
          setError(signUpError.message);
          return;
        }
        if (data.session) {
          router.replace('/setup');
          router.refresh();
        } else {
          setMessage(
            'Account created! Check your email to confirm your address, then sign in to complete pharmacy setup.',
          );
          setMode('signin');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md overflow-hidden rounded-xl border border-[#D5E2E6] bg-white shadow-md">
      <div className="bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-6 py-5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 text-base font-black ring-1 ring-white/25">
            KJ
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">KJ Pharmacy POS</h1>
            <p className="text-xs text-teal-100">
              {mode === 'signin'
                ? 'Sign in to your pharmacy workspace'
                : 'Create your owner account'}
            </p>
          </div>
        </div>
      </div>

      <div className="p-6">
        <div className="mb-4 grid grid-cols-2 overflow-hidden rounded-lg border border-[#CBD9DE] bg-[#F3F8F9] p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setMessage(null);
            }}
            className={`rounded-md py-1.5 transition ${
              mode === 'signin'
                ? 'bg-white text-[#095A66] shadow-sm'
                : 'text-[#527079] hover:text-[#14313A]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
              setMessage(null);
            }}
            className={`rounded-md py-1.5 transition ${
              mode === 'signup'
                ? 'bg-white text-[#095A66] shadow-sm'
                : 'text-[#527079] hover:text-[#14313A]'
            }`}
          >
            Create Owner Account
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {message && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Email Address
            </span>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78929A]"
                aria-hidden="true"
              />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@yourpharmacy.com"
                className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] pl-9 pr-3 text-sm text-[#14313A] outline-none transition focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
              />
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Password
            </span>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78929A]"
                aria-hidden="true"
              />
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] pl-9 pr-3 text-sm text-[#14313A] outline-none transition focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-lg bg-[#0D9488] text-sm font-bold text-white shadow-sm transition hover:bg-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'signin'
                ? 'Sign In to Workspace'
                : 'Sign Up & Continue to Setup'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-[#527079]">
          Multi-tenant isolated pharmacy database · Offline-first ready
        </p>
      </div>
    </div>
  );
}
