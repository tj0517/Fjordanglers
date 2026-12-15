/**
 * Section types of country hub pages (`landing_pages.kind = 'hub'`) — lane C's slot (FA-7.14,
 * docs/tasks/_cms-tory.md). Client-safe: zod only, like section-types.ts, which merges this list into
 * the type registry. A type added here needs its renderer as one `defineSection` line in
 * src/components/landing/section-registry.tsx — nothing else in the shared files changes.
 *
 * FA-7.14 adds the hub's live-data types here (the country's offers, guides, latest articles, other
 * destinations, the season bar).
 */
import type { SectionType } from '../section-types'

export const HUB_SECTION_TYPES: ReadonlyArray<readonly [type: string, def: SectionType]> = []
