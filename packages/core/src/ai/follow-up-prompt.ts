/**
 * What each follow-up to a client who stopped answering says (FA-A.47): one block per step, here and
 * nowhere else, so tj can polish them in one place. Pure: the facts come from ./follow-up-context.
 */
import type { FollowUpStep } from '../inquiries/follow-up'
import { amountText } from '../offers/text'

/** The client's current offer, as they know it. The guide's price has no field here on purpose. */
export interface OfferForClient {
  dates:    string | null
  days:     number | null
  anglers:  number | null
  /** What the client pays for the whole trip, in minor units. */
  price:    { cents: number; currency: string } | null
  /** What the offer file says, by its headings ("Included"). */
  details:  { label: string; text: string }[]
}

export interface FollowUpContext {
  step:           FollowUpStep
  /** 'YYYY-MM-DD' in Warsaw. */
  today:          string
  daysSilent:     number
  /** Our last message to the client that was no follow-up: what they have not answered. */
  lastSent:       string | null
  /** The follow-ups already sent since the client last wrote, oldest first. */
  earlier:        string[]
  linkActive:     boolean
  /** Null when there is none on record. */
  offer:          OfferForClient | null
  /** An offer went to the client, also when it stands only in our messages. */
  offerSent:      boolean
  /** 'YYYY-MM-DD', as the client asked for them. */
  requestedDates: string[]
  /** The knowledge has an entry for the client's country. */
  countryEntry:   boolean
}

// ─── The texts, one block per step ───────────────────────────────────────────

const RULES = `- Build on the client's emotion, taken from what they actually wrote. If the thread shows none, name the situation, not a feeling.
- Always a guess ("it seems", "it sounds like"), never a statement about them.
- One question in the whole message.
- Never a password to reply with (no "just reply yes", no "still on"), no guilt, no announcement that you close anything, no invented deadline, no discount.
- Never invent a fact, a price, a free date or a deadline. Never write what the guide earns or charges us.
- Do not repeat a question, a sentence or an idea of an earlier follow-up.
- The examples show the tone. Adapt them to this client; do not paste them.`

const STEPS: Record<FollowUpStep, { name: string; text: (context: FollowUpContext) => string }> = {
  1: {
    name: 'follow-up 1 of 3',
    text: () => `Name the emotion. Purpose: the client feels understood.
A positive one if they wrote with enthusiasm, a difficult one if something seems to hold them back. Then one open question. Two or three sentences in all.
Examples:
It sounded like you were really looking forward to this one. What's the part that still feels open to you?
It sounds like there's a lot to line up before a trip like this. What's the part that still feels open to you?`,
  },
  2: {
    name: 'follow-up 2 of 3',
    text: ({ linkActive }) => `Hand over the initiative. Purpose: the client sets the terms.
Assume that something we sent did not fit, and ask what would have to be different. Do not defend the offer and do not recommend anything again. Two sentences, shorter than the first follow-up.
${linkActive
    ? `The client has a payment link, so the feeling is unease before paying. Example:
It seems like something about the booking doesn't feel settled yet. What would help you feel comfortable with it?`
    : `Example:
It seems like something in what I sent didn't quite fit. What would have to be different for this to feel like the right trip for you?
Only when our last message really was long or pushy, start instead with: I have a feeling we sent you a bit too much at once.`}`,
  },
  3: {
    name: 'follow-up 3 of 3',
    text: () => `Ask one question that is easy to answer "no". Purpose: refusing feels safe, and either answer helps us.
One sentence and nothing else: no greeting line before it, no explanation, no sign-off after it. Name the place or the trip this client asked about.
Example:
Have you given up on fishing Southland this season?`,
  },
  last: {
    name: 'the last follow-up',
    text: context => `The client went silent about a month ago. Purpose: give someone who was only starting to plan a rough picture of the trip, without a full offer. Do not mention the silence or that we wrote before.
This is the longest of our follow-ups, still short paragraphs. ${lastSource(context)}
${hasPassed(context) ? 'The dates they asked for have passed: write about the next season and ask about it.\n' : ''}End with one question where "yes, too early" is a good answer. Example:
Is it still too early to talk about rough dates?`,
  },
}

function lastSource({ offer, offerSent, countryEntry }: FollowUpContext): string {
  if (offer != null || offerSent) {
    return `The client already has an offer from us. ${offer?.price != null
      ? 'Every figure comes from the offer below'
      : 'Every figure comes from that offer as it stands in our own messages to the client; if no price stands there, give none'}; never give a price from the Destination entry, so that two prices never compete. Take what it includes, how a day runs and the season from the offer first, then from the Destination entry.`
  }
  if (!countryEntry) return 'We have no confirmed facts for this country. Write only the question, in one or two sentences: no price, no season, no description.'
  return `Give as many confirmed details as fit this client: an approximate price with its unit and the number of anglers it is for, what it includes, how a day runs, the season, what is not included.
Every detail comes from the Destination entry. Give a price only when the entry has a confirmed one for what this client asked about; otherwise write the rest without a price. Never turn a day price into a trip price, never average, never convert. Whatever the entry says not to quote or not to mention stays out.`
}

const SMS: Record<FollowUpStep, string> = {
  1:    'It goes as an SMS: the same purpose in one or two sentences, no greeting block and no sign-off.',
  2:    'It goes as an SMS: the same purpose in one or two sentences, no greeting block and no sign-off.',
  3:    'It goes as an SMS: the same single sentence.',
  last: 'It goes as an SMS: one or two sentences with only the price and the season, by the same rules about where they come from, and the question.',
}

// ─── The section ─────────────────────────────────────────────────────────────

/** One message of ours is enough to know what was asked; a very long one is cut. */
const QUOTE_MAX = 2000
const quote = (text: string) => `"""\n${text.length > QUOTE_MAX ? `${text.slice(0, QUOTE_MAX)}…` : text}\n"""`

const lastRequested = ({ requestedDates }: FollowUpContext) => [...requestedDates].sort().at(-1) ?? null
const hasPassed = (context: FollowUpContext) => (lastRequested(context) ?? context.today) < context.today

function datesLine(context: FollowUpContext): string {
  const { requestedDates, today } = context
  const [first] = [...requestedDates].sort()
  if (first == null) return 'Dates the client asked for: none.'
  const days = Math.round((Date.parse(first) - Date.parse(today)) / 86_400_000)
  const away = hasPassed(context) ? 'they have passed' : days <= 0 ? 'they are now' : `the first is ${days} ${days === 1 ? 'day' : 'days'} away`
  return `Dates the client asked for: ${requestedDates.join(', ')} (${away}).`
}

function offerLines({ offer, offerSent }: FollowUpContext): string[] {
  if (offer == null) return [offerSent ? 'Offer: sent to the client, it stands in our own messages above.' : 'Offer: none yet.']
  const { dates, days, anglers, price, details } = offer
  return [
    'The offer the client has:',
    `- Dates: ${dates ?? 'not set'}`,
    `- Fishing days: ${days ?? 'not set'}`,
    `- Anglers: ${anglers ?? 'not set'}`,
    `- Price for the client, for the whole trip: ${price == null ? 'not on record' : amountText(price.cents, price.currency)}`,
    ...details.map(({ label, text }) => `- ${label}: ${text}`),
  ]
}

/** The part of the draft prompt that turns a reply into a follow-up. */
export function followUpSection(context: FollowUpContext, sms: boolean): string {
  const { step, today, daysSilent, lastSent, earlier, linkActive } = context
  return [
    '=== FOLLOW-UP ===',
    `This message is ${STEPS[step].name}.`,
    'The client has not answered us, and a person on the team asked for this follow-up, so always write it. For this message only, this section replaces the "Follow-up ladder" of the Tone entry and everything the instructions and entries above say about follow-ups, about when not to write a draft, and about how many questions to ask or how long to write. The rules about guides, places, availability and prices still hold.',
    '',
    `Today: ${today}. The client has been silent for ${daysSilent} ${daysSilent === 1 ? 'day' : 'days'}.`,
    datesLine(context),
    ...offerLines(context),
    `Payment link: ${linkActive ? 'active, not paid yet. Do not write a link in the message' : 'none'}.`,
    ...(lastSent == null ? [] : ['What we last asked or proposed, still unanswered:', quote(lastSent)]),
    ...(earlier.length === 0 ? ['Follow-ups sent so far: none.'] : ['Follow-ups sent so far, not to be repeated:', ...earlier.map(quote)]),
    '',
    'What to write:',
    STEPS[step].text(context),
    ...(sms ? [SMS[step]] : []),
    '',
    'Rules for every follow-up:',
    RULES,
    'Write in English, as a reply in the same thread.',
    '',
  ].join('\n')
}
