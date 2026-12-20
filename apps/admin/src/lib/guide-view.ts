import type { GuideArea } from '@fa/db/guides/areas'
import type { GuideCard } from '@fa/db/guides/overview'
import type { FactRecord } from '@fa/db/guides/facts-shared'
import { GUIDE_CARD_KEYS, type GuideFieldKey, type GuideFieldValue } from '@fa/db/shared/guides/fields'
import type { PriceEntryContent } from '@fa/db/guides/price-list'
import { momentText } from './guide-text'

/** What the card sends to the browser: current values only, no history and no account ids. */

export interface SourceView { text: string; quote: string | null }

interface ConfirmedView { id: string; value: GuideFieldValue; decided: string }
interface ProposedView { id: string; value: GuideFieldValue; source: SourceView }

export interface FieldView {
  key:       GuideFieldKey
  confirmed: ConfirmedView | null
  proposed:  ProposedView[]
}

export interface PriceView extends PriceEntryContent {
  id:      string
  source:  SourceView
  /** Who confirmed it and when; null = waiting. */
  decided: string | null
}

function sourceView(fact: FactRecord): SourceView {
  if (fact.sourceKind === 'person') return { text: 'typed by a person', quote: null }
  const kind = fact.sourceKind === 'old_column' ? 'old column' : 'conversation'
  return { text: `${kind} · ${fact.sourceRef ?? ''}`, quote: fact.sourceQuote }
}

export interface CardView {
  fields:  FieldView[]
  prices:  PriceView[]
  areas:   GuideArea[]
  /** Confirmed, otherwise the first proposed one: where the map of a guide without areas opens. */
  country: string | null
  empty:   boolean
}

export function cardView(card: GuideCard): CardView {
  const decided = (fact: FactRecord) =>
    [card.people[fact.decidedBy ?? ''], fact.decidedAt == null ? null : momentText(fact.decidedAt)].filter(Boolean).join(', ')

  const fields = GUIDE_CARD_KEYS.map((key): FieldView => {
    const { confirmed, proposed } = card.fields[key]
    return {
      key,
      confirmed: confirmed == null ? null : { id: confirmed.id, value: confirmed.value, decided: decided(confirmed) },
      proposed:  proposed.map(p => ({ id: p.id, value: p.value, source: sourceView(p) })),
    }
  })
  const prices = card.prices
    .filter(p => p.state === 'proposed' || p.state === 'confirmed')
    .map((p): PriceView => ({
      id: p.id, name: p.name, areaId: p.areaId, currency: p.currency, days: p.days, validFrom: p.validFrom, validTo: p.validTo, prices: p.prices,
      source: sourceView(p), decided: p.state === 'confirmed' ? decided(p) : null,
    }))
  const country = card.fields.country.confirmed ?? card.fields.country.proposed.at(0)
  return {
    fields, prices, areas: card.areas,
    country: typeof country?.value === 'string' ? country.value : null,
    empty:   prices.length === 0 && card.areas.length === 0 && fields.every(f => f.confirmed == null && f.proposed.length === 0),
  }
}
