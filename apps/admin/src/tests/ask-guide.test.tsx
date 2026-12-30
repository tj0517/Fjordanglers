/** What "Ask guide" shows without a database (FA-A.46): the trace of requests, the guide's calendar, months. */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CardEvent } from '@fa/core/inquiries/card'
import type { GuideCalendar as Calendar } from '@fa/db/guides/calendar'
import { GuideCalendar } from '@/components/inquiries/guide-calendar'
import { SentRequests } from '@/components/inquiries/sent-requests'
import { eventText } from '@/lib/inquiry-history'
import { monthDays, monthText, shiftMonth } from '@/lib/month'
import { sentRequestsOf } from '@/lib/sent-requests'

const NOW = Date.parse('2027-01-10T12:00:00Z')
let n = 0
const event = (type: string, payload: Record<string, unknown>, over: Partial<CardEvent> = {}): CardEvent => ({
  id: `e${n++}`, type, fromStatus: null, toStatus: null, channel: null, payload, actor: 'admin', actorName: 'Krzychu', guideName: 'Josh Smith', at: '2027-01-08T13:02:00Z', ...over,
})
const sent = (id: string, over: Record<string, unknown> = {}, rest: Partial<CardEvent> = {}) =>
  event('guide.request_sent', { request_id: id, guide_id: 'g', channel: 'app', expires_at: '2027-01-15T13:02:00Z', ...over }, rest)
const answered = (id: string, answer: string, alt: string[] = []) => event('guide.request_answered', { request_id: id, guide_id: 'g', answer, alt_dates: alt })
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, '\'')
const states = (...events: CardEvent[]) => sentRequestsOf(events, ['2027-02-10'], NOW).map(r => r.state)

describe('the trace of requests', () => {
  it('waiting, then each answer, withdrawn, and an expired link', () => {
    expect(states(sent('a'))).toEqual(['waiting'])
    expect(states(sent('a'), answered('a', 'accepted'))).toEqual(['available 10 Feb'])
    expect(states(sent('a'), answered('a', 'declined'))).toEqual(['declined'])
    expect(states(sent('a'), answered('a', 'other_dates', ['2027-02-14', '2027-02-12']))).toEqual(['suggests 12 Feb, 14 Feb'])
    expect(states(sent('a'), event('guide.request_withdrawn', { request_id: 'a' }))).toEqual(['withdrawn'])
    expect(states(sent('a', { expires_at: '2027-01-10T11:59:59Z' }))).toEqual(['no answer, link expired'])
    // An answer that came in time stays an answer.
    expect(states(sent('a', { expires_at: '2027-01-09T00:00:00Z' }), answered('a', 'accepted'))).toEqual(['available 10 Feb'])
  })

  it('the newest first; the answer to one request says nothing about another', () => {
    const requests = sentRequestsOf([sent('a'), event('guide.request_withdrawn', { request_id: 'a' }), sent('b', {}, { guideName: 'Mia Lund' })], [], NOW)
    expect(requests.map(r => [r.guide, r.state])).toEqual([['Mia Lund', 'waiting'], ['Josh Smith', 'withdrawn']])
  })

  it('says to whom and when; RED: a WhatsApp request is never called sent, in the trace or in the history', () => {
    const [app, whatsApp] = [sent('a'), sent('b', { channel: 'whatsapp' })]
    const text = (e: CardEvent) => plain(renderToStaticMarkup(<SentRequests requests={sentRequestsOf([e], [], NOW)} now={NOW} />))
    expect(text(app)).toBe('Request sent to Josh Smith 8 Jan, 14:02 · through the app · waiting')
    expect(text(whatsApp)).toBe('Request created for Josh Smith 8 Jan, 14:02 · WhatsApp, to send from your phone · waiting')
    expect(eventText(whatsApp, NOW).what).toBe('Request created for Josh')
  })
})

describe('the calendar of a guide', () => {
  const calendar = (over: Partial<Calendar> = {}): Calendar => ({ today: '2027-01-10', busy: [], sync: 'none', readOn: null, ...over })
  const html = (c: Calendar, dates = ['2027-02-10', '2027-02-11']) => renderToStaticMarkup(<GuideCalendar name="Josh" calendar={c} dates={dates} />)
  const stateOn = (markup: string, date: string) => new RegExp(`data-date="${date}" data-state="(\\w+)"`).exec(markup)?.[1]

  it('opens on the month of the first requested date and marks each kind of day', () => {
    const markup = html(calendar({ sync: 'ok', readOn: '2027-01-10', busy: [
      { date: '2027-02-10', byGuide: false, inCalendar: true }, { date: '2027-02-15', byGuide: true, inCalendar: false }, { date: '2027-02-16', byGuide: true, inCalendar: true },
    ] }))
    expect(markup).toContain('data-month="2027-02"')
    expect(['10', '11', '12', '15', '16'].map(d => stateOn(markup, `2027-02-${d}`))).toEqual(['conflict', 'requested', 'free', 'blocked', 'calendar'])
    expect(plain(markup)).toContain('Busy on a requested date: 10 Feb')
  })

  it('no date asked for: this month', () => expect(html(calendar({ sync: 'ok' }), [''])).toContain('data-month="2027-01"'))

  it('RED: with nothing known there is a sentence and no month that looks free', () => {
    for (const c of [calendar(), calendar({ sync: 'stale', readOn: '2026-12-01' })]) {
      expect(html(c)).not.toContain('data-month')
      expect(plain(html(c))).toContain('It is not known when they are free.')
    }
  })

  it('a connected calendar without busy days is a real free month; one no longer read says so', () => {
    expect(plain(html(calendar({ sync: 'ok' })))).not.toMatch(/not known|out of date/)
    expect(plain(html(calendar({ sync: 'stale', readOn: '2026-12-01', busy: [{ date: '2027-02-20', byGuide: false, inCalendar: true }] })))).toContain('no longer read (last on 1 Dec 2026): the days may be out of date')
  })
})

describe('months', () => {
  it('starts on Monday, over a leap February and a change of year', () => {
    expect(monthDays('2027-02').slice(0, 2)).toEqual(['2027-02-01', '2027-02-02'])
    expect(monthDays('2027-08').slice(0, 7)).toEqual([null, null, null, null, null, null, '2027-08-01'])
    expect(monthDays('2028-02').at(-1)).toBe('2028-02-29')
    expect([shiftMonth('2026-12', 1), shiftMonth('2027-01', -1), monthText('2027-02')]).toEqual(['2027-01', '2026-12', 'February 2027'])
  })
})
