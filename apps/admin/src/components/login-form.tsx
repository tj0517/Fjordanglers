'use client'

import { useActionState } from 'react'
import { signIn, type SignInState } from '@/actions/auth'

// The sign-in form of the website (apps/web/src/components/auth/auth-tabs.tsx), without sign-up and
// password reset — those stay there.

const INPUT = 'w-full rounded-xl border px-4 py-[13px] text-[15px] f-body text-primary outline-none transition-colors focus:border-accent/55'
const INPUT_OK = 'bg-primary/4 border-primary/12'
const INPUT_ERROR = 'bg-[rgba(220,50,50,0.08)] border-[rgba(220,50,50,0.2)]'

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(signIn, { email: '', errors: {} })

  return (
    <form action={formAction} noValidate>
      <input type="hidden" name="next" value={next} />

      <Field label="Email address" name="email" error={state.errors.email}>
        <input
          id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com"
          defaultValue={state.email} disabled={pending}
          className={`${INPUT} ${state.errors.email != null ? INPUT_ERROR : INPUT_OK}`}
        />
      </Field>

      <Field label="Password" name="password" error={state.errors.password}>
        <input
          id="password" name="password" type="password" autoComplete="current-password" placeholder="Your password"
          disabled={pending}
          className={`${INPUT} ${state.errors.password != null ? INPUT_ERROR : INPUT_OK}`}
        />
      </Field>

      <button
        type="submit" disabled={pending}
        className="w-full mt-2 rounded-[14px] p-3.5 text-[15px] font-semibold f-body text-white bg-accent cursor-pointer transition-colors disabled:bg-accent/60 disabled:cursor-not-allowed"
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>

      {state.errors.form != null && (
        <p role="alert" className="mt-5 rounded-xl border px-4 py-3 text-sm f-body bg-[rgba(220,50,50,0.08)] border-[rgba(220,50,50,0.2)] text-[rgba(220,50,50,0.9)]">
          {state.errors.form}
        </p>
      )}
    </form>
  )
}

function Field({ label, name, error, children }: { label: string; name: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <label htmlFor={name} className="block mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] f-body text-primary/40">{label}</label>
      {children}
      {error != null && <p role="alert" className="mt-1.5 text-xs f-body text-[rgba(220,50,50,0.9)]">{error}</p>}
    </div>
  )
}
