/**
 * Section types of experience pages (`landing_pages.kind = 'experience'`) — lane B's slot (FA-7.13,
 * docs/tasks/_cms-tory.md). Client-safe: zod only, like section-types.ts, which merges this list into
 * the type registry. A type added here needs its renderer as one `defineSection` line in
 * src/components/landing/section-registry.tsx — nothing else in the shared files changes.
 *
 * FA-7.13 adds `offer_prices` here (eyebrow, heading, body; its rows are read from the offer at render).
 */
import type { SectionType } from '../section-types'

export const EXPERIENCE_SECTION_TYPES: ReadonlyArray<readonly [type: string, def: SectionType]> = []
