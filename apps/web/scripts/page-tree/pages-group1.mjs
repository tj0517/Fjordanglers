/**
 * FA-7.25 — what the pattern alone cannot know about a public page: its calendar, its button, the cards
 * of its trip. Only facts already public on the site; the price is the one on the page's own card.
 */
const cta = (label, href) => ({ cta_label: label, cta_href: href })

/** Path → { page, add, change } for planPage(). A page not listed here follows the pattern as it is. */
export const EXTRA = {
  '/patagonia/multi-day': { page: cta('Plan your trip', '#ask') },
}
