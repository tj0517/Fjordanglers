/**
 * The sample-plans slider's rules (FA-7.08), pure so they are tested without a browser:
 * which filters are drawn, which plans a filter shows, the counter text and the deck.
 */
import type { PlanKind } from '@fa/db/shared/landing/section-types'

/** A plan as the slider draws it: text only, built on the server (the guide's first name, never more). */
export type SliderPlan = {
  key: string
  kind: PlanKind
  /** The kind's tag on the photo ("Salmon"); null when the panel has no filter row for the kind. */
  tag: string | null
  title: string
  photo: { url: string; alt: string; focus: string } | null
  guideFirstName: string
  guidePhoto: string | null
  /** The chips under the title: "4 fishing days", "6 nights" or the stay line. */
  chips: string[]
  lines: { label: string; text: string }[]
  /** "from $4,000" — null without a price. */
  price: string | null
  /** The guide's active offer the plan points at, or null (an inquiry without an offer). */
  offerId: string | null
  /** The plan's offer PDF (design pass 9), or null: no "See details" on the slide. */
  pdfUrl?: string | null
}

export type PlanFilterKey = 'all' | PlanKind
export type PlanFilter = { key: PlanFilterKey; label: string }

/** The plans a filter shows, in the panel's order. */
export function plansFor(plans: readonly SliderPlan[], key: PlanFilterKey): SliderPlan[] {
  return key === 'all' ? [...plans] : plans.filter(p => p.kind === key)
}

/**
 * The filter chips: "All" first, then the panel's filters in their order — only those with at least
 * one plan shown (a chip that would empty the slider is not drawn). No chips at all when there is
 * nothing to filter (one kind or none).
 */
export function shownFilters(allLabel: string, filters: readonly { kind: PlanKind; label: string }[], plans: readonly SliderPlan[]): PlanFilter[] {
  const kinds = filters.filter(f => plans.some(p => p.kind === f.kind))
  if (kinds.length < 2) return []
  return [{ key: 'all', label: allLabel }, ...kinds.map(f => ({ key: f.kind, label: f.label }))]
}

/** "Option {n} of {total}" → "Option 2 of 4"; null without a template. */
export function counterText(template: string | null, n: number, total: number): string | null {
  if (template == null || template.trim() === '') return null
  return template.replaceAll('{n}', String(n)).replaceAll('{total}', String(total))
}

/** The deck under the current card: the next two real cards; none on the last one. */
export function deckOf<T>(list: readonly T[], index: number): T[] {
  return list.slice(index + 1, index + 3)
}
