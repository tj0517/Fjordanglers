/**
 * FA-S.01 — the cases file the replay reads instead of the database (tj 2026-12-13).
 */

import { describe, it, expect } from 'vitest'
import { parseCasesFile } from './cases-file'

const FILE = `
<<<sms_rules>>>
- One question per SMS.
<<<tone>>>
Short sentences.
<<<destination Iceland>>>
Brown trout day: about 1,500 USD for 1–2 anglers.
<<<case>>>
id: c1
name: Chuck
phone: +14100000000
country: Iceland
trip_length: 2-3
party_size: 1
status: waiting_guide
created_at: 2026-12-08T02:14:25Z
page_slug: iceland-guided-fly-fishing-reykjavik
requested_dates: 2027-08-19, 2027-08-20
brief: {"days":2,"anglers":1,"dates_mode":"flexible","flex_month":"2027-08","non_anglers":1}
<<<form>>>
Aug 19-20 or Sep 1-2 would be ideal.
<<<out agent 2026-12-08T02:14:39Z>>>
Hi Chuck, thanks.
<<<in 2026-12-08T02:29:09Z>>>
Both dates are good.
<<<case>>>
id: c2
name: Ana
country: Argentina
created_at: 2026-11-01T10:00:00Z
<<<in 2026-11-01T12:00:00Z>>>
Hello?
`

describe('parseCasesFile', () => {
  it('reads cases, their form text and thread in time order, and the knowledge per country', () => {
    const pack = parseCasesFile(FILE)
    expect(pack.rows.map(r => r.id)).toEqual(['c1', 'c2'])
    const c1 = pack.rows[0]!
    expect(c1).toMatchObject({
      angler_name: 'Chuck', angler_phone: '+14100000000', trip_country: 'Iceland', trip_length: '2-3',
      party_size: 1, status: 'waiting_guide', requested_dates: ['2027-08-19', '2027-08-20'],
      message: 'Aug 19-20 or Sep 1-2 would be ideal.',
    })
    expect((c1.brief as { days: number }).days).toBe(2)
    expect(pack.threads.get('c1')!.map(t => `${t.direction}:${t.drafted_by ?? '-'}:${t.body}`))
      .toEqual(['outbound:agent:Hi Chuck, thanks.', 'inbound:-:Both dates are good.'])

    const is = pack.knowledgeFor('iceland')
    expect(is.destination?.body).toContain('1,500 USD')
    expect(is.tone.map(t => t.body)).toEqual(['Short sentences.'])
    expect(is.smsRules).toBe('- One question per SMS.')
    expect(pack.knowledgeFor('Argentina').destination).toBeNull()
    expect(pack.rows[1]!.angler_phone).toBeNull()
  })

  it('red: a message before any case, an unknown marker or a message without a date is refused', () => {
    expect(() => parseCasesFile('<<<in 2026-01-01T00:00:00Z>>>\nhi')).toThrow(/before any/)
    expect(() => parseCasesFile('<<<case>>>\nid: x\n<<<bogus>>>\n')).toThrow(/unknown marker/)
    expect(() => parseCasesFile('<<<case>>>\nid: x\n<<<in>>>\nhi')).toThrow(/needs a date/)
  })
})
