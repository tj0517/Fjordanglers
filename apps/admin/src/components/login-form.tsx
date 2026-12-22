'use client'

import { useActionState } from 'react'
import { signIn, type SignInState } from '@/actions/auth'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import { ErrorBox } from '@/components/ui/states'

// The sign-in form of the website (apps/web/src/components/auth/auth-tabs.tsx), without sign-up and
// password reset — those stay there.

const FIELD = `${INPUT} aria-invalid:border-danger`

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(signIn, { email: '', errors: {} })

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />

      <Field label="Email address" name="email" error={state.errors.email}>
        <input
          id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com"
          defaultValue={state.email} disabled={pending} className={FIELD} aria-invalid={state.errors.email != null}
        />
      </Field>

      <Field label="Password" name="password" error={state.errors.password}>
        <input
          id="password" name="password" type="password" autoComplete="current-password" placeholder="Your password"
          disabled={pending} className={FIELD} aria-invalid={state.errors.password != null}
        />
      </Field>

      <Button type="submit" tone="accent" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>

      {state.errors.form != null && <ErrorBox>{state.errors.form}</ErrorBox>}
    </form>
  )
}

function Field({ label, name, error, children }: { label: string; name: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-[12.5px] text-primary">{label}</label>
      {children}
      <ErrorText>{error ?? null}</ErrorText>
    </div>
  )
}
