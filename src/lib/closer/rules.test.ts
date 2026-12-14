/**
 * FA-S.01 — every hard rule of the Closer, each with a red proof: a draft or a thread that
 * breaks the rule and is rejected / blocked, next to one that passes.
 */

import { describe, it, expect } from 'vitest'
import {
  amountsIn,
  checkDraft,
  asksIfHuman,
  firstIntro,
  MAX_SMS_CHARS,
  phoneCountry,
  sendGate,
  smsRecipient,
  withFirstIntro,
  type DraftContext,
} from './rules'
import { guideNamesIn } from './guides'
import { buildState, type CloserInquiry, type CloserMessage } from './state'

const ICELAND_KNOWLEDGE = `## Prices: always approximate
- **Atlantic salmon:** about 2,000 USD per day for 1–2 anglers.
- **Sea trout:** from about 1,500 USD per day for 1–2 anglers.
Steps: within 24 hours the client gets the guide's offer.`

const ctx: DraftContext = { knowledgeText: ICELAND_KNOWLEDGE }

/** The SMS as sent (no signature since tj 2026-12-14). */
const ok = (text: string) => text
const rulesOf = (text: string, c: DraftContext = ctx) => checkDraft(text, c).map(v => v.rule)

describe('checkDraft — a clean draft passes', () => {
  it('a short question with a known price', () => {
    expect(rulesOf(ok('A salmon day is about 2,000 USD for 1–2 anglers. Which date suits you?'))).toEqual([])
  })
  it('a first message built with the intro passes every rule', () => {
    expect(rulesOf(withFirstIntro('Which date would you like to fish?', 'Anna'), { ...ctx, isFirst: true })).toEqual([])
  })
})

describe('checkDraft — red proofs', () => {
  it('length: over 320 characters is rejected', () => {
    const long = ok('a'.repeat(MAX_SMS_CHARS + 1))
    expect(rulesOf(long)).toContain('length')
  })

  it('one question: two "?" are rejected', () => {
    expect(rulesOf(ok('Which date? And how many of you?'))).toContain('one_question')
  })

  it.each([
    'Your guide is free on the 12th.',
    'The guide is available on 14 May.',
    'She has a slot that week.',
    'The date is confirmed.',
  ])('availability claim: %s', text => {
    expect(rulesOf(ok(text))).toContain('availability_claim')
  })

  it.each([
    "I'll reach out now to the guide.",
    "I'll check now.",
    'We will contact the guide today.',
    "We'll get back to you tomorrow.",
    "I'm checking with the guide.",
  ])('action promise: %s', text => {
    expect(rulesOf(ok(text))).toContain('action_promise')
  })

  it('a statement about a person taking over is not a promise of the bot', () => {
    expect(rulesOf(ok('A person from our team will send your offer.'))).not.toContain('action_promise')
  })

  it.each([
    'See https://fjordanglers.com/iceland',
    'Details at www.fjordanglers.com',
    'Look at fjordanglers.com',
  ])('link: %s', text => {
    expect(rulesOf(ok(text))).toContain('link')
  })

  it.each([
    'Reply "YES" to confirm.',
    'Reply YES and we go ahead.',
    'Just text 1 for salmon.',
  ])('quoted "reply X": %s', text => {
    expect(rulesOf(ok(text))).toContain('reply_x')
  })

  it('the word commission', () => {
    expect(rulesOf(ok('The price includes our commission.'))).toContain('forbidden_word')
  })

  it.each([
    ['an amount the knowledge does not have', 'A day is about 1,200 USD.'],
    ['a known amount in the wrong currency', 'A salmon day is about 2,000 EUR.'],
    ['a price with a unit and no currency', 'It is about 1800 per day.'],
    ['a k-amount', 'About 1.8k USD.'],
    ['an amount before the currency sign', 'About €900 a day.'],
  ])('price not in knowledge: %s', (_label, text) => {
    expect(rulesOf(ok(text))).toContain('price_not_in_knowledge')
  })

  it('price: amounts that are in the knowledge pass, with or without the currency', () => {
    expect(rulesOf(ok('Sea trout starts from about 1,500 USD per day.'))).not.toContain('price_not_in_knowledge')
    expect(rulesOf(ok('About $2000 a day for salmon.'))).not.toContain('price_not_in_knowledge')
  })

  it('price: no knowledge for the country → any amount is rejected', () => {
    expect(rulesOf(ok('A day is about 1,500 USD.'), { knowledgeText: '' })).toContain('price_not_in_knowledge')
  })

  it('price: non-money numbers are not prices', () => {
    expect(amountsIn('2 anglers on 14 May 2027, 3 days, within 24 hours')).toEqual([])
  })

  it('no signature is needed: a bare message passes', () => {
    expect(rulesOf('Which date suits you?')).toEqual([])
  })

  it.each(['Tymon', 'Krzychu', 'Lukas'])('person name: signed or written as %s', name => {
    expect(rulesOf(`Which date suits you?\n– ${name}`)).toContain('person_name')
  })

  it.each([
    ['Which date suits you?', 'Which date suits you?'],
    ['Hi Anna, which date suits you?', 'which date suits you?'],
    ['Hello! Which date suits you?', 'Which date suits you?'],
    ['hey anna: which date?', 'which date?'],
  ])('first intro: %j opens with the intro, no second greeting', (draft, rest) => {
    expect(withFirstIntro(draft, 'Anna')).toBe(`${firstIntro('Anna')} ${rest}`)
  })

  it('empty text is rejected', () => {
    expect(rulesOf('   ')).toEqual(['empty'])
  })
})

describe('the bot never claims to be a person (tj 2026-12-14)', () => {
  it('the intro is "Hi {name}, FjordAnglers here."', () => {
    expect(firstIntro('Anna')).toBe('Hi Anna, FjordAnglers here.')
    expect(rulesOf(withFirstIntro('Which date suits you?', 'Anna'), { ...ctx, isFirst: true })).toEqual([])
  })
  it.each([
    "I'm a real person, happy to help. Which date?",
    'Yes, I am human. Which date?',
    "No, I'm not a bot. Which date?",
    "I'm Anna from the team. Which date?",
    'This is Sarah. Which date suits you?',
    'My name is Erik. Which date?',
  ])('red: %j → claims_human', draft => {
    expect(rulesOf(draft)).toContain('claims_human')
  })
  it.each([
    "I'm sorry, which date suits you?",
    'This is a great river. Which date?',
    "I'm FjordAnglers' automated assistant. A person from our team will get back to you.",
    'Hi Anna, FjordAnglers here. Which date suits you?',
  ])('%j is fine', draft => {
    expect(rulesOf(draft)).not.toContain('claims_human')
  })
  it.each([
    'Are you a bot?', 'r u a robot', 'Is this a real person?', 'am I talking to a human?',
    'Am I texting with a bot or a person', 'Are you real?', 'is this automated?', 'Are you AI?',
  ])('asksIfHuman: %j', text => {
    expect(asksIfHuman(text)).toBe(true)
  })
  it.each(['Are you available in May?', 'Is this river good for trout?', 'Two people, May 12', 'are you sure about the price?'])('not asking: %j', text => {
    expect(asksIfHuman(text)).toBe(false)
  })
})

// ─── sendGate ─────────────────────────────────────────────────────────────────

const inquiry: CloserInquiry = {
  id: 'i1', firstName: 'Anna', tripCountry: 'Iceland', tripLength: '1', pageTitle: null, pageSlug: null,
  brief: null, formText: null, requestedDates: [], partySize: 2, phone: '+48600100200',
  createdAt: new Date('2026-12-10T10:00:00Z'), status: 'new',
}

const at = (iso: string) => new Date(iso)
const msg = (author: CloserMessage['author'], iso: string): CloserMessage => ({ author, channel: 'sms', body: 'x', at: at(iso) })
const state = (messages: CloserMessage[], extra: { handedOff?: boolean; optedOut?: boolean } = {}) =>
  buildState({ inquiry, messages, ...extra })

describe('sendGate — first message', () => {
  it('allowed on an empty thread', () => {
    expect(sendGate(state([]), 'first').allowed).toBe(true)
  })
  it('red: blocked once the bot has written', () => {
    expect(sendGate(state([msg('bot', '2026-12-10T10:01:00Z')]), 'first').allowed).toBe(false)
  })
})

describe('sendGate — at most one bot message per client message', () => {
  it('allowed when the client wrote last', () => {
    const s = state([msg('bot', '2026-12-10T10:01:00Z'), msg('client', '2026-12-10T11:00:00Z')])
    expect(sendGate(s, 'reply').allowed).toBe(true)
  })
  it('red: a second reply to the same client message is blocked', () => {
    const s = state([msg('client', '2026-12-10T11:00:00Z'), msg('bot', '2026-12-10T11:01:00Z')])
    expect(sendGate(s, 'reply').allowed).toBe(false)
  })
})

describe('no reminders (tj 2026-12-14): after its first SMS the bot writes only to answer the client', () => {
  it('red: a second bot message with no client reply in between is blocked, however long the wait', () => {
    expect(sendGate(state([msg('bot', '2026-12-10T10:00:00Z')]), 'reply').allowed).toBe(false)
    expect(sendGate(state([msg('bot', '2026-12-10T10:00:00Z')]), 'first').allowed).toBe(false)
  })
})

describe('phones: only US and Canadian numbers get an SMS (tj 2026-12-14)', () => {
  it.each([
    ['+1 (415) 555-2671', '+14155552671'],
    ['14155552671', '+14155552671'],
    ['+1 416 555 0123', '+14165550123'],
  ])('%s → %s', (raw, e164) => {
    expect(smsRecipient(raw)).toBe(e164)
  })
  it.each(['+48600100200', '+64211234567', '+447700900123', '+1 876 555 0123', '+1 555', '', null])('red: %s → no SMS', raw => {
    expect(smsRecipient(raw)).toBeNull()
  })
  it('reads numbers without a plus or with 00', () => {
    expect(phoneCountry('48600100200')).toBe('PL')
    expect(phoneCountry('0064211234567')).toBe('NZ')
  })
})

describe('sendGate — silence after handoff, a human, or opt-out', () => {
  const s = [msg('bot', '2026-12-10T10:00:00Z'), msg('client', '2026-12-10T11:00:00Z')]
  it('red: handed off', () => {
    expect(sendGate(state(s, { handedOff: true }), 'reply').allowed).toBe(false)
  })
  it('red: a person wrote by hand', () => {
    expect(sendGate(state([...s.slice(0, 1), msg('human', '2026-12-10T10:30:00Z'), s[1]!]), 'reply').allowed).toBe(false)
  })
  it('red: opted out', () => {
    expect(sendGate(state(s, { optedOut: true }), 'reply').allowed).toBe(false)
  })
})

// ─── tj 2026-12-13: price once, never ask twice, guide names as the entry allows ──

const NZ_KNOWLEDGE = `## Who covers what
| area | first choice | backup | notes |
|---|---|---|---|
| Taupō / Tūrangi | Josh | Dustin | Rivers. |
| Southland (based in Lumsden) | Kristina | — | Full days only. |
| Queenstown | — | — | **Gap** |

## Prices (client prices, NZD)
- Full day: **1,560 NZD per day**.`

const CHILE_KNOWLEDGE = `| area | first choice | backup | notes |
|---|---|---|---|
| Punta Arenas | Sebastián | — | Day trips. |
| Puerto Natales / Torres del Paine park waters | Natales Fly Fishing | — | Day trips. |`

const ICELAND_NAMED = `## Guides
Never name the guides, not even by first name.
| area | first choice | backup |
|---|---|---|
| South | Brynjar | — |`

describe('guide names come from the Destination entry table', () => {
  it('first choice and backup columns; no dashes, no gaps', () => {
    expect(guideNamesIn(NZ_KNOWLEDGE)).toEqual(['Josh', 'Dustin', 'Kristina'])
  })
  it('a company name is matched whole: "Puerto Natales" is not a guide', () => {
    expect(guideNamesIn(CHILE_KNOWLEDGE)).toEqual(['Sebastián', 'Natales Fly Fishing'])
    expect(rulesOf(ok('Puerto Natales is a good base.'), { knowledgeText: CHILE_KNOWLEDGE })).toEqual([])
  })
})

describe('red proofs: the new hard rules (tj 2026-12-13)', () => {
  const nz = (clientText: string): DraftContext => ({ knowledgeText: NZ_KNOWLEDGE, clientText })

  it('red: "does that price work" is never asked', () => {
    expect(rulesOf(ok('A full day is 1,560 NZD per day. Does that price work for you?'), nz(''))).toContain('price_check')
    expect(rulesOf(ok('A full day is 1,560 NZD per day. Does that work for you?'), nz(''))).toContain('price_check')
    expect(rulesOf(ok('Is that within your budget?'), nz(''))).toContain('price_check')
  })
  it('a date question is not a price check', () => {
    expect(rulesOf(ok('Does the 17th work for the day out?'), nz(''))).not.toContain('price_check')
  })

  it('red: a price is stated once — a second SMS with a price is rejected', () => {
    const c = { ...nz(''), botTextBefore: 'A full day is 1,560 NZD per day.' }
    expect(rulesOf(ok('The 1,560 NZD is for 1 angler. Which date?'), c)).toContain('price_repeated')
    expect(rulesOf(ok('That is for one angler. Which date?'), c)).not.toContain('price_repeated')
  })

  it('red: a topic already asked is rejected (Chuck: brown trout or salmon, a second time)', () => {
    const c: DraftContext = { ...ctx, asked: 'target', askedBefore: ['target'] }
    expect(rulesOf(ok('Which appeals most, brown trout or salmon?'), c)).toContain('reasked')
    expect(rulesOf(ok('Which appeals most, brown trout or salmon?'), { ...c, askedBefore: ['exact_date'] })).not.toContain('reasked')
    expect(rulesOf(ok('Anything else?'), { ...c, asked: 'other', askedBefore: ['other'] })).not.toContain('reasked')
  })

  it('red: "Hi Tymon" does not make the bot explain who we are (John)', () => {
    const draft = ok('Hi John, just to clarify, you have reached FjordAnglers, an intermediary agency. Which date?')
    expect(rulesOf(draft, nz('Hi Tymon, our rough itinerary is Lake Taupo and the Mataura River.'))).toContain('intermediary_unprompted')
    expect(rulesOf(draft, nz('Hi Krzychu, thanks'))).toContain('intermediary_unprompted')
    expect(rulesOf(draft, nz('Thanks FjordAnglers'))).toContain('intermediary_unprompted')
  })
  it('a client who writes to a guide from the entry gets the intermediary line', () => {
    expect(rulesOf(ok("Hi, you have reached FjordAnglers, not Kristina directly. Which date?"), nz('Hi Kristina, is the 17th free?'))).not.toContain('intermediary_unprompted')
  })

  it('red: NZ — a guide is named only after the client used the name (John: Kristina)', () => {
    expect(rulesOf(ok('That fits Southland with Kristina, based in Lumsden. Which date?'), nz('Mataura River March 17'))).toContain('guide_name')
    expect(rulesOf(ok('That fits Southland with Kristina, based in Lumsden. Which date?'), nz('Can we fish with Kristina?'))).not.toContain('guide_name')
  })
  it('red: an entry that forbids guide names — never, even after the client used it', () => {
    expect(rulesOf(ok('Brynjar knows the south well. Which date?'), { knowledgeText: ICELAND_NAMED, clientText: 'Is Brynjar free?' })).toContain('guide_name')
  })

  it('red: the old signature is gone — "FjordAnglers assistant" as a sign-off is not added anywhere', () => {
    expect(withFirstIntro('Which date?', 'Anna')).not.toContain('assistant')
  })
})
