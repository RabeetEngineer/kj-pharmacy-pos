'use client';

import { useActionState } from 'react';
import { AlertCircle, Building2 } from 'lucide-react';
import { completeOwnerSetupAction, type SetupActionState } from './actions';

const INITIAL_STATE: SetupActionState = { error: null };

export function SetupForm({ email }: { email: string | null }) {
  const [state, formAction, isPending] = useActionState(
    completeOwnerSetupAction,
    INITIAL_STATE,
  );

  return (
    <div className="w-full max-w-xl overflow-hidden rounded-xl border border-[#D5E2E6] bg-white shadow-md">
      <div className="bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-6 py-5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Set Up Your Pharmacy</h1>
            <p className="text-xs text-teal-100">
              {email ? `Signed in as ${email} · ` : ''}Owner onboarding (Step 1 of 1)
            </p>
          </div>
        </div>
      </div>

      <form action={formAction} className="space-y-4 p-6">
        {state.error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{state.error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Pharmacy Name *
            </span>
            <input
              name="name"
              required
              minLength={2}
              placeholder="e.g., Al-Shifa Medical Store"
              className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] px-3 text-sm text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Branch / Slug
            </span>
            <input
              name="branch_name"
              defaultValue="Main Branch"
              placeholder="e.g., Model Town Branch"
              className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] px-3 text-sm text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Drug License #
            </span>
            <input
              name="license_number"
              placeholder="e.g., 05-352-00142"
              className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] px-3 text-sm text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Owner Full Name *
            </span>
            <input
              name="full_name"
              required
              placeholder="e.g., Muhammad Rabeet"
              className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] px-3 text-sm text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Default Counter Code
            </span>
            <input
              name="counter_code"
              defaultValue="C1"
              maxLength={8}
              className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] px-3 font-mono text-sm uppercase text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Phone
            </span>
            <input
              name="phone"
              type="tel"
              placeholder="0300-1234567"
              className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] px-3 text-sm text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
            />
          </label>

          <label className="block space-y-1 sm:col-span-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#527079]">
              Store Address
            </span>
            <input
              name="address"
              placeholder="Shop #, Street, City"
              className="h-10 w-full rounded-lg border border-[#CBD9DE] bg-[#F8FBFC] px-3 text-sm text-[#14313A] outline-none focus:border-[#0E7C86] focus:bg-white focus:ring-2 focus:ring-[#0E7C86]/20"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="h-10 w-full rounded-lg bg-[#0D9488] text-sm font-bold text-white shadow-sm transition hover:bg-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? 'Creating Pharmacy Workspace...' : 'Create Pharmacy & Enter Inventory'}
        </button>

        <p className="text-center text-[11px] text-[#527079]">
          This creates your isolated tenant record and assigns your account as <strong>Owner</strong>.
        </p>
      </form>
    </div>
  );
}
