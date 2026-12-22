/**
 * Which section types may be shared between pages (FA-7.12, tj 2026-12-16; `suggestion` since FA-A.33, tj 2026-12-22:
 * its inquiry is named after the page the form stands on, not after the section). Client-safe: no imports.
 *
 * The rule: a type is blocked when its STORED content belongs to one page or one offer. A type that
 * reads live data from the page it sits on (the hub's review, the page's waters, the page's season
 * calendar, the page's CTA) is safe to share — every page draws it with its own data.
 *
 * A block list, not an allow list (tj 1b, 2026-12-16): a type added later is shareable unless it is
 * named here. Lanes adding a type whose stored content belongs to one page or offer add it here
 * (docs/deferred-tasks.md, FA-7.12).
 */
export const NON_SHAREABLE_SECTION_TYPES: ReadonlyMap<string, string> = new Map([
  ['inquiry_form', 'An inquiry form belongs to one page: its options pin inquiries to that page’s offers and its questions are tuned for it.'],
  ['plan_form', 'A plan-your-trip form belongs to one page: the inquiry is named after the page and the plan picked on it.'],
  ['offer_summary', 'The summary and price box describe one trip, next to that page’s own button.'],
  // Lane B's type (FA-7.13): its rows are read from the page's offer. Blocked by name before it exists.
  ['offer_prices', 'The price table is read from one page’s offer.'],
  // Lane C's hub types (FA-7.14): these store one hub's own content. The other hub types store only
  // headings that say {place} (filled with each page's hub) and draw live data, so they may be shared.
  ['hub_season', 'The season note is written for one hub: its guides, rivers and months.'],
  ['hub_guides', 'The guides picked here belong to one hub.'],
  ['hub_articles', 'The articles picked here belong to one hub.'],
])

/** Null when the type may be shared; else why not (shown to the admin). */
export function sharingRefusal(type: string): string | null {
  return NON_SHAREABLE_SECTION_TYPES.get(type) ?? null
}
