'use client'

import { useId, useRef, useState } from 'react'
import { PREVIEW_PARAM } from '@fa/db/shared/cms/preview'
import type { NewsletterList } from '@fa/db/shared/newsletter'
import s from './season-page.module.css'

const PRIVACY_HREF = '/legal/privacy-policy'
const NOT_AN_EMAIL = 'Enter your email address, for example you@example.com.'
const FAILED = 'That did not work. Please try again in a moment.'
const TOO_MANY = 'Too many tries. Please wait a few minutes and try again.'

/** One e-mail field: asks for the confirmation mail and says what happens next. The answer never tells whether the address is known. */
export function SignUpForm({ list, label, button, buttonClass, consent, done }: {
  list: NewsletterList
  label: string
  button: string
  buttonClass: string
  consent: string
  done: string
}) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)

  function refuse(message: string) {
    setState('idle')
    setError(message)
    field.current?.focus()
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    if (!/^\S+@\S+\.\S+$/.test(email)) return refuse(NOT_AN_EMAIL)
    setError(null)
    setState('sending')
    // In /2027/preview the panel's signed link is passed on; the server checks it (an admin needs none).
    const link = new URLSearchParams(window.location.search).get(PREVIEW_PARAM)
    const response = await fetch('/api/newsletter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, list, website: data.get('website'), ...(link != null && { [PREVIEW_PARAM]: link }) }),
    }).catch(() => null)
    if (response?.ok) return setState('done')
    refuse(response?.status === 400 ? NOT_AN_EMAIL : response?.status === 429 ? TOO_MANY : FAILED)
  }

  if (state === 'done') {
    return <div className={s.done} role="status"><h3>Check your inbox</h3><p>{done}</p></div>
  }
  return (
    <form noValidate onSubmit={submit}>
      <label htmlFor={id}>{label}</label>
      <input ref={field} id={id} name="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={error != null} aria-describedby={error != null ? `${id}-error` : undefined} />
      <button type="submit" className={`${s.btn} ${buttonClass}`} disabled={state === 'sending'}>{button}</button>
      <div className={s.trap} aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
      {error != null && <p id={`${id}-error`} className={s.err} role="alert">{error}</p>}
      <p className={s.fine}>{consent} <a href={PRIVACY_HREF}>Privacy policy</a></p>
    </form>
  )
}
