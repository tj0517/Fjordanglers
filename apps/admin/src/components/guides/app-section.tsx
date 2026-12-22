'use client'

import { useState, useTransition } from 'react'
import type { CalendarStatus, GuideAccountSummary } from '@fa/db/guides/app-access'
import { createCalendarLink, createInviteLink, type LinkResult } from '@/actions/guide-management'
import { shortDayText } from '@/lib/guide-text'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'

/** A link shown once, right after it is made: only its hash is stored. Nothing is sent to the guide. */
function OneTimeLink({ link, expiresAt }: { link: string; expiresAt: string }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="mt-2 rounded-xl bg-primary/4 px-3 py-2 text-xs f-body text-primary/70" data-testid="one-time-link">
      <p className="break-all font-mono text-primary select-all">{link}</p>
      <p className="mt-1">
        Shown once — copy it now and send it yourself.{expiresAt === '' ? '' : ` Works until ${shortDayText(expiresAt)}.`}{' '}
        <button type="button" onClick={copy} className="font-semibold underline cursor-pointer">Copy</button>
        {copied === true && ' · copied'}
        {copied === false && ' · copy failed — select the link and copy it by hand'}
      </p>
    </div>
  )
}

function useLink(make: () => Promise<LinkResult>) {
  const [result, setResult] = useState<LinkResult | null>(null)
  const [pending, start] = useTransition()
  const run = () => start(async () => setResult(await make().catch((): LinkResult => ({ ok: false, message: 'Not saved. Please try again.' }))))
  return { result, pending, run }
}

const CALENDAR_PROVIDER = { google: 'Google', apple_ics: 'Apple (iCloud)' } as const
const CALENDAR_STATE = { ok: 'connected', error: 'sync failing', disconnected: 'disconnected by Google' } as const

export function AppSection({ guideId, account, calendar }: {
  guideId: string
  account: GuideAccountSummary
  calendar: CalendarStatus | null
}) {
  const [email, setEmail] = useState(account.invite?.email ?? account.legacyInviteEmail ?? '')
  const invite = useLink(() => createInviteLink({ guideId, email }))
  const calendarLink = useLink(() => createCalendarLink({ guideId }))
  const linked = account.account

  return (
    <section aria-label="App">
      <h2 className="mt-8 mb-2 text-foreground text-lg font-bold f-display">App</h2>
      <div className={`divide-y divide-primary/8 ${CARD}`}>
        <div className="px-4 py-3 text-sm f-body text-primary" data-testid="app-account">
          <span className={SMALL_LABEL}>Account</span>
          {linked != null ? (
            <p>Linked to {linked.email ?? 'an account'}{linked.linkedAt == null ? '' : ` · since ${shortDayText(linked.linkedAt)}`}</p>
          ) : (
            <>
              <p className="text-primary/60">
                No account.
                {account.invite?.state === 'open' && ` Invite open for ${account.invite.email} until ${shortDayText(account.invite.expiresAt)}.`}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="email" aria-label="Invite e-mail" placeholder="guide@example.com" value={email}
                  onChange={e => setEmail(e.target.value)} className={`${INPUT} max-w-xs`}
                />
                <Button tone="primary" onClick={invite.run} disabled={invite.pending}>Create invite link</Button>
              </div>
              {invite.result?.ok === true && <OneTimeLink link={invite.result.link} expiresAt={invite.result.expiresAt} />}
              <ErrorText>{invite.result?.ok === false ? invite.result.message : null}</ErrorText>
            </>
          )}
        </div>
        <div className="px-4 py-3 text-sm f-body text-primary" data-testid="app-push">
          <span className={SMALL_LABEL}>Push</span>
          <p>{account.pushOn ? 'on' : 'off'}</p>
        </div>
        <div className="px-4 py-3 text-sm f-body text-primary" data-testid="app-calendar">
          <span className={SMALL_LABEL}>Calendar</span>
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1">
              {calendar == null
                ? 'not connected'
                : `${CALENDAR_PROVIDER[calendar.provider]} · ${CALENDAR_STATE[calendar.status]} ${shortDayText(calendar.connectedAt)}`}
            </p>
            <Button onClick={calendarLink.run} disabled={calendarLink.pending}>New calendar link</Button>
          </div>
          {calendarLink.result?.ok === true && <OneTimeLink link={calendarLink.result.link} expiresAt={calendarLink.result.expiresAt} />}
          <ErrorText>{calendarLink.result?.ok === false ? calendarLink.result.message : null}</ErrorText>
        </div>
      </div>
    </section>
  )
}
