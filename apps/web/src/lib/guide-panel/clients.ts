/**
 * FA-M.23 — how the guide's own clients read on the screen: groups, order, texts and contact links.
 * Pure. Which clients a guide may see is decided only in @fa/core/inquiries/guide-clients.
 */
import type { GuideClient } from '@fa/core/inquiries/guide-clients'
import { tripDatesText } from '@fa/core/offers/text'

export interface ClientGroups {
  /** Nearest date first; a trip in progress stays here through its last day. */
  upcoming: GuideClient[]
  /** By name. */
  undated:  GuideClient[]
  /** Newest first; past from the day after the last day. */
  past:     GuideClient[]
}

/** `today` is the calendar date in Europe/Warsaw (warsawToday()), as on "Opieka". */
export function groupClients(clients: readonly GuideClient[], today: string): ClientGroups {
  const lastDay = (c: GuideClient) => c.end ?? c.start ?? ''
  const firstDay = (c: GuideClient) => c.start ?? ''
  const byName = (a: GuideClient, b: GuideClient) => a.name.localeCompare(b.name, 'en') || a.inquiryId.localeCompare(b.inquiryId)
  const dated = clients.filter(c => c.start != null)
  return {
    upcoming: dated.filter(c => lastDay(c) >= today)
      .sort((a, b) => firstDay(a).localeCompare(firstDay(b)) || lastDay(a).localeCompare(lastDay(b)) || byName(a, b)),
    undated:  clients.filter(c => c.start == null).sort(byName),
    past:     dated.filter(c => lastDay(c) < today)
      .sort((a, b) => lastDay(b).localeCompare(lastDay(a)) || firstDay(b).localeCompare(firstDay(a)) || byName(a, b)),
  }
}

/** Joins what is known; an unknown part leaves no separator behind. */
const joined = (...parts: (string | null)[]) => parts.filter(p => p != null && p !== '').join(' · ')

function anglersText(anglers: number | null): string | null {
  return anglers != null && anglers > 0 ? `${anglers} ${anglers === 1 ? 'angler' : 'anglers'}` : null
}

/** The right side of a list row: "6–9 May 2027" or "Voucher". */
export function rowDatesText(client: GuideClient): string {
  return tripDatesText(client.start, client.end) ?? 'Voucher'
}

/** The second line of a list row: "4 anglers · Iceland", with " · Offer" when there is one to read (FA-M.24). */
export function rowDetailsText(client: GuideClient, hasOffer: boolean): string {
  return joined(anglersText(client.anglers), client.country, hasOffer ? 'Offer' : null)
}

/** Under the name on the card: "6–9 May 2027 · 4 anglers", "Dates not set · Voucher · 2 anglers". */
export function cardSummaryText(client: GuideClient): string {
  return joined(tripDatesText(client.start, client.end) ?? 'Dates not set · Voucher', anglersText(client.anglers))
}

export interface ContactLinks { call: string | null; whatsapp: string | null; email: string | null }

/**
 * Plain links from what the client typed; only digits and an encoded address get into them. A number
 * without a country code still gets both phone links (tj 2026-12-23, the risk is known). Anything that
 * cannot be a phone number (fewer than 5 or more than 15 digits) or an address gets no link.
 */
export function contactLinks({ phone, email }: Pick<GuideClient, 'phone' | 'email'>): ContactLinks {
  const typed = (phone ?? '').trim()
  const international = /^(\+|00)/.test(typed)
  // "+44 (0)20…" and "0044…" are both +44 20…
  const digits = (international ? typed.replace(/\(0\)/, '').replace(/^00/, '') : typed).replace(/\D/g, '')
  const isPhone = digits.length >= 5 && digits.length <= 15
  const address = (email ?? '').trim()
  const isEmail = /^[^\s@]+@[^\s@]+$/.test(address)
  return {
    call:     isPhone ? `tel:${international ? '+' : ''}${digits}` : null,
    whatsapp: isPhone ? `https://wa.me/${digits}` : null,
    email:    isEmail ? `mailto:${address.split('@').map(encodeURIComponent).join('@')}` : null,
  }
}
