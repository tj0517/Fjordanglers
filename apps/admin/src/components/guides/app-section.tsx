'use client'

import { useState, useTransition } from 'react'
import type { CalendarStatus, GuideAccountSummary } from '@fa/db/guides/app-access'
import { createCalendarLink, createInviteLink, type LinkResult } from '@/actions/guide-management'
import { shortDayText } from '@/lib/guide-text'
import { Button, ErrorText, INPUT, SECTION_TITLE } from '@/components/ui/controls'
import { ROWS } from '@/components/ui/table'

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
    <div className="mt-2 rounded-control bg-wash px-3 py-2 text-[12.5px] text-subtle" data-testid="one-time-link">
      <p className="select-all break-all font-mono text-primary">{link}</p>
      <p className="mt-1">
        Shown once — copy it now and send it yourself.{expiresAt === '' ? '' : ` Works until ${shortDayText(expiresAt)}.`}{' '}
        <button type="button" onClick={copy} className="cursor-pointer font-semibold underline">Copy</button>
        {copied === true && ' · copied'}
        {copied === false && ' · copy failed — select the link and copy it by hand'}
      </p>
    </div>
  )
}

/** The small name of a line of the card. */
const LABEL = 'block text-[12.5px] text-muted'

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
    <section aria-label="App" className="flex flex-col gap-2.5">
      <h2 className={SECTION_TITLE}>App</h2>
      <div className={ROWS}>
        <div className="px-4 py-3" data-testid="app-account">
          <span className={LABEL}>Account</span>
          {linked != null ? (
            <p className="break-words">Linked to {linked.email ?? 'an account'}{linked.linkedAt == null ? '' : ` · since ${shortDayText(linked.linkedAt)}`}</p>
          ) : (
            <>
              <div className="flex flex-col items-start gap-2 lg:flex-row lg:flex-wrap lg:items-center">
                <p>
                  No account.
                  {account.invite?.state === 'open' && ` Invite open for ${account.invite.email} until ${shortDayText(account.invite.expiresAt)}.`}
                </p>
                <div className="w-full lg:w-[260px]">
                  <input
                    type="email" aria-label="Invite e-mail" placeholder="guide@example.com" value={email}
                    onChange={e => setEmail(e.target.value)} className={INPUT}
                  />
                </div>
                <Button tone="primary" onClick={invite.run} disabled={invite.pending}>Create invite link</Button>
              </div>
              {invite.result?.ok === true && <OneTimeLink link={invite.result.link} expiresAt={invite.result.expiresAt} />}
              <ErrorText>{invite.result?.ok === false ? invite.result.message : null}</ErrorText>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3" data-testid="app-push">
          <span className={LABEL}>Push</span>
          <p>{account.pushOn ? 'on' : 'off'}</p>
        </div>
        <div className="px-4 py-3" data-testid="app-calendar">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className={LABEL}>Calendar</span>
              <p>
                {calendar == null
                  ? 'not connected'
                  : `${CALENDAR_PROVIDER[calendar.provider]} · ${CALENDAR_STATE[calendar.status]} ${shortDayText(calendar.connectedAt)}`}
              </p>
            </div>
            <Button onClick={calendarLink.run} disabled={calendarLink.pending}>New calendar link</Button>
          </div>
          {calendarLink.result?.ok === true && <OneTimeLink link={calendarLink.result.link} expiresAt={calendarLink.result.expiresAt} />}
          <ErrorText>{calendarLink.result?.ok === false ? calendarLink.result.message : null}</ErrorText>
        </div>
      </div>
    </section>
  )
}
