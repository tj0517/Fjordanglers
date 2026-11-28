'use client'

import { useState } from 'react'
import { inviteCodeFromInput } from '@/lib/auth/invite-link'
import { hardNavigate } from '@/lib/browser/hard-navigate'

/**
 * FA-M.14 — "Paste your invite link" on the no-listing screen. Takes the full link or the bare code and
 * opens /invite/<code> with a full page load (hardNavigate: the code must not reach a third-party script
 * loaded on /dashboard). The value is never stored or sent anywhere else.
 */
export function InviteLinkForm() {
  const [value, setValue] = useState('')
  const [invalid, setInvalid] = useState(false)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const code = inviteCodeFromInput(value)
    if (code == null) { setInvalid(true); return }
    hardNavigate(`/invite/${code}`)
  }

  return (
    <form onSubmit={submit} noValidate className="mt-7 text-left flex flex-col gap-2" data-testid="invite-link-form">
      <label htmlFor="invite-link" className="f-body text-sm font-semibold" style={{ color: '#0A2E4D' }}>
        Paste your invite link
      </label>
      <input id="invite-link" name="invite-link" type="text" inputMode="url"
        autoComplete="off" autoCapitalize="off" spellCheck={false}
        // Clarity may be loaded on /dashboard: never record what is typed here.
        data-clarity-mask="True"
        placeholder="https://fjordanglers.com/invite/…"
        value={value} onChange={e => { setValue(e.target.value); setInvalid(false) }}
        aria-invalid={invalid} aria-describedby={invalid ? 'invite-link-error' : undefined}
        className="f-body h-12 rounded-xl px-3.5 text-sm outline-none"
        style={{ background: '#FDFAF7', color: '#0A2E4D', border: `1.5px solid ${invalid ? '#B4532A' : 'rgba(10,46,77,0.14)'}` }} />
      {invalid && (
        <p id="invite-link-error" role="alert" className="f-body text-sm" style={{ color: '#9A3F1C' }}>
          That doesn&apos;t look like an invite link. Copy the whole link from the message we sent you.
        </p>
      )}
      <button type="submit" className="f-body h-12 rounded-xl text-sm font-bold mt-1"
        style={{ background: '#0A2E4D', color: '#FFFFFF' }}>
        Link my account
      </button>
    </form>
  )
}
