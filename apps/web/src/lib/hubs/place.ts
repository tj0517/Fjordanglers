/**
 * `{place}` in a hub section's text (FA-7.14, tj D2 2026-12-16). A shared section ("Plan your trip")
 * is one text on every page that uses it, so the hub's name is written as `{place}` and filled in when
 * the page renders, from the page's own hub. Pure: no I/O.
 *
 * The raw `{place}` never reaches a visitor: on a page whose hub cannot be told, the placeholder goes
 * with the preposition before it ("Tell us your dates for {place}" → "Tell us your dates").
 */
import { getHubForSlug } from '@fa/db/shared/destinations'
import { hubCrumbName } from '@/lib/seo/hub-jsonld'

const PLACE = /\{place\}/g
const PLACE_WITH_PREPOSITION = /\s+(?:for|in|to|of|from|around|across)\s+\{place\}/gi

/** The hub's short name, as its breadcrumb says it: its one country, else its region ("Patagonia"). */
export function hubPlaceName(hubSlug: string | null): string | null {
  const hub = hubSlug == null ? undefined : getHubForSlug(hubSlug)
  return hub == null ? null : hubCrumbName(hub)
}

/** `text` with every `{place}` filled in, or dropped when `place` is null. Null and blank stay null. */
export function withPlace(text: string | null | undefined, place: string | null): string | null {
  if (text == null || text.trim() === '') return null
  const out = place != null
    ? text.replace(PLACE, place)
    : text.replace(PLACE_WITH_PREPOSITION, '').replace(PLACE, '').replace(/\s{2,}/g, ' ').trim()
  return out === '' ? null : out
}
