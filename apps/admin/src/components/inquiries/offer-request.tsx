'use client'

import { useRef, useState, useTransition } from 'react'
import type { CardOfferRequest, CardOfferRequests, TeamMember } from '@fa/core/offers/offer-requests'
import type { OfferBrief } from '@fa/core/offers/offer-brief'
import { ANGLERS_MAX, SHORT_MAX, WANTS_MAX } from '@fa/core/offers/request-text'
import { acceptAndAsk, changeDeadline, readBriefForOffer, sendRequestMailAgain, withdrawRequest } from '@/actions/offer-request'
import { Button, CARD, EYEBROW, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { dateText, dayOf, momentText } from '@/lib/inquiry-list'
import { firstNameOf } from '@/lib/first-name'
import { useSave } from '@/lib/use-save'

interface Props {
  inquiryId: string
  requests:  CardOfferRequests
  /** The person looking: the offer is usually asked of the other one. */
  userId:    string
  now:       number
}

/**
 * On the Offer tab (FA-A.42, agreed with tj 25 Dec): asks a person of the team for this client's offer.
 * The form is filled in from the conversation; nothing is ordered before "Accept and ask". Afterwards the
 * same place shows who was asked and by when.
 */
export function OfferRequest({ inquiryId, requests: { open, canAsk, team }, userId, now }: Props) {
  const [asking, setAsking] = useState(false)
  const [brief, setBrief] = useState<Brief>('reading')
  const [, startReading] = useTransition()
  // An answer that comes back to a form closed in the meantime is not for the next one.
  const reading = useRef(0)

  if (open == null && !canAsk) return null

  function start() {
    const mine = ++reading.current
    setBrief('reading')
    setAsking(true)
    startReading(async () => {
      const answer = await readBriefForOffer({ inquiryId }).catch(() => null)
      if (mine === reading.current) setBrief(answer?.ok === true ? answer.brief : 'failed')
    })
  }
  const close = () => { reading.current++; setAsking(false) }

  return (
    <section aria-label="Ask for an offer" className={`${CARD} mt-6 p-5 text-[13.5px] text-primary`}>
      {open != null
        ? <Asked key={open.id} inquiryId={inquiryId} request={open} now={now} />
        : asking
          ? <AskForm inquiryId={inquiryId} brief={brief} team={team} userId={userId} today={dayOf(now)} onClose={close} />
          : <Button onClick={start}>Ask for an offer</Button>}
    </section>
  )
}

function Asked({ inquiryId, request, now }: { inquiryId: string; request: CardOfferRequest; now: number }) {
  const [deadline, setDeadline] = useState<string | null>(null)
  const { run, error, setError, pending } = useSave()
  const today = dayOf(now)
  const ref = { inquiryId, requestId: request.id }
  const who = firstNameOf(request.assignee)

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-medium">
          {request.state === 'ready'
            ? `Offer ready · ${firstNameOf(request.readyBy)}${request.readyAt == null ? '' : `, ${momentText(request.readyAt, now)}`}`
            : `Asked ${who} · due ${dateText(request.deadline, today)}`}
        </span>
        {deadline == null && (
          <span className="flex flex-wrap gap-2">
            {request.state === 'asked' && <Button size="sm" disabled={pending} onClick={() => { setError(null); setDeadline(request.deadline) }}>Change deadline</Button>}
            <Button size="sm" disabled={pending} onClick={() => {
              if (window.confirm(`Withdraw the request to ${who}?`)) run(() => withdrawRequest(ref), () => {})
            }}>Withdraw</Button>
          </span>
        )}
      </div>
      {deadline != null && (
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={e => {
          e.preventDefault()
          run(() => changeDeadline({ ...ref, deadline }), result => { if (result.ok) setDeadline(null) })
        }}>
          <input type="date" required aria-label="New deadline" min={today} value={deadline} disabled={pending} onChange={e => setDeadline(e.target.value)} className={DATE} />
          <Button tone="primary" type="submit" disabled={pending || deadline === '' || deadline === request.deadline}>{pending ? 'Saving…' : 'Save'}</Button>
          <Button disabled={pending} onClick={() => { setError(null); setDeadline(null) }}>Cancel</Button>
        </form>
      )}
      {request.state === 'asked' && request.email === 'failed' && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-danger">The e-mail didn’t go out</span>
          <Button size="sm" disabled={pending} onClick={() => run(() => sendRequestMailAgain(ref), () => {})}>Send again</Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </>
  )
}

const DATE = INPUT.replace('w-full', 'w-auto')
type Brief = OfferBrief | 'reading' | 'failed'
interface Fields { wants: string; dates: string; anglers: string; budget: string; deadline: string }
type FieldName = keyof Fields

const EMPTY: Fields = { wants: '', dates: '', anglers: '', budget: '', deadline: '' }
const fieldsOf = (brief: OfferBrief): Fields => ({
  wants: brief.wants ?? '', dates: brief.dates ?? '', anglers: brief.anglers == null ? '' : String(brief.anglers), budget: brief.budget ?? '', deadline: brief.deadline?.date ?? '',
})

function AskForm({ inquiryId, brief, team, userId, today, onClose }: {
  inquiryId: string; brief: Brief; team: TeamMember[]; userId: string; today: string; onClose: () => void
}) {
  const others = team.filter(p => p.id !== userId)
  /** What the person typed; it wins over what the reading brings, also when that comes later. */
  const [typed, setTyped] = useState<Partial<Fields>>({})
  const [assigneeId, setAssigneeId] = useState(others.length === 1 ? others[0].id : '')
  const { run, error, pending } = useSave()
  const read = typeof brief === 'string' ? null : brief
  const fields: Fields = { ...(read == null ? EMPTY : fieldsOf(read)), ...typed }

  const props = (name: FieldName) => ({
    id: `offer-${name}`, 'aria-describedby': `offer-${name}-note`, value: fields[name], disabled: pending,
    onChange: (e: { target: { value: string } }) => setTyped(now => ({ ...now, [name]: e.target.value })),
  })
  const missing = (name: FieldName) => (read != null && fieldsOf(read)[name] === '' && fields[name] === '' ? 'not in the conversation' : null)
  const said = read?.deadline != null && fields.deadline === read.deadline.date ? read.deadline : null

  return (
    <form aria-busy={brief === 'reading'} onSubmit={e => {
      e.preventDefault()
      run(() => acceptAndAsk({
        inquiryId, assigneeId, deadline: fields.deadline, wants: fields.wants, dates: fields.dates, budget: fields.budget,
        anglers: fields.anglers === '' ? null : Number(fields.anglers),
      }), () => {})
    }}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className={EYEBROW}>Ask for an offer</h2>
        <span className="text-[12.5px] text-muted" role="status">
          {brief === 'reading' ? 'Reading the conversation…'
            : brief === 'failed' ? 'The conversation could not be read. Fill in the fields yourself.'
            : 'filled in from the conversation'}
        </span>
      </div>
      <div className="flex max-w-3xl flex-col gap-3">
        <Row field="wants" label="What the client wants" note={missing('wants')}>
          <textarea rows={3} maxLength={WANTS_MAX} className={INPUT} {...props('wants')} />
        </Row>
        <Row field="dates" label="Dates" note={missing('dates')}><input type="text" maxLength={SHORT_MAX} className={INPUT} {...props('dates')} /></Row>
        <Row field="anglers" label="Anglers" note={missing('anglers')}>
          <input type="number" min={1} max={ANGLERS_MAX} step={1} inputMode="numeric" className={INPUT} {...props('anglers')} />
        </Row>
        <Row field="budget" label="Budget" note={missing('budget')}><input type="text" maxLength={SHORT_MAX} className={INPUT} {...props('budget')} /></Row>
        <Row field="deadline" label="Deadline" note={said != null ? `${said.by}: “${said.quote}”` : missing('deadline')}>
          <input type="date" required min={today} className={INPUT} {...props('deadline')} />
        </Row>
        <Row field="for" label="For" note={null}>
          <select id="offer-for" required className={INPUT} value={assigneeId} disabled={pending} onChange={e => setAssigneeId(e.target.value)}>
            <option value="">Choose a person</option>
            {team.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Row>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 sm:justify-end">
        <Button disabled={pending} onClick={onClose}>Cancel</Button>
        <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Asking…' : 'Accept and ask'}</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

/** A field, and beside it where it came from or that it is not in the conversation. */
function Row({ field, label, note, children }: { field: FieldName | 'for'; label: string; note: string | null; children: React.ReactNode }) {
  return (
    <div className="sm:grid sm:grid-cols-[150px_minmax(0,1fr)_minmax(0,220px)] sm:items-baseline sm:gap-x-4">
      <label htmlFor={`offer-${field}`} className={`${SMALL_LABEL} sm:mb-0`}>{label}</label>
      {children}
      <span id={`offer-${field}-note`} className="mt-1 block min-w-0 break-words text-[12.5px] text-muted sm:mt-0">{note}</span>
    </div>
  )
}
