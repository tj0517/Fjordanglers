/**
 * Section type registry (FA-7.01): `landing_sections.type` → the zod schema of its content + the
 * component that draws it. The database does not close the list of types; this file and
 * src/lib/landing/section-types.ts do — the schemas live there (client-safe, FA-7.02), so the admin
 * panel validates saves and generates its forms from the very schema this file renders with.
 *
 * A section the registry cannot render — a type it does not know, or content that fails the type's
 * schema — is skipped and logged; the rest of the page renders. One bad row in the panel must never
 * take a live page down.
 *
 * Adding a type (FA-7.04+): write its schema in section-types.ts and its component, add one
 * `defineSection` line below.
 */
import type { ReactNode } from 'react'
import type { z } from 'zod'
import type { LandingBackground, LandingSection } from '@/lib/landing/page'
import { richTextSchema } from '@/lib/landing/section-types'
import { RichTextSection } from './sections/rich-text-section'

type Prepared = { ok: true; node: ReactNode } | { ok: false; reason: string }

type SectionEntry = { prepare: (section: LandingSection) => Prepared }

/** What a schema sees: the section's content fields. Common fields (id, background…) are the wrapper's. */
function contentOf(section: LandingSection) {
  return {
    eyebrow: section.eyebrow,
    heading: section.heading,
    subtitle: section.subtitle,
    body: section.body,
    photos: section.photos,
    items: section.items,
  }
}

function defineSection<S extends z.ZodType>(
  schema: S,
  Component: (props: { data: z.output<S> }) => ReactNode,
): SectionEntry {
  return {
    prepare: section => {
      const parsed = schema.safeParse(contentOf(section))
      if (!parsed.success) {
        return {
          ok: false,
          reason: parsed.error.issues.map(i => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; '),
        }
      }
      return { ok: true, node: <Component data={parsed.data} /> }
    },
  }
}

// A Map, not an object literal: a type such as "constructor" must not resolve to Object.prototype.
const SECTION_REGISTRY: ReadonlyMap<string, SectionEntry> = new Map([
  ['rich_text', defineSection(richTextSchema, RichTextSection)],
])

export type ResolvedSection = {
  id: string
  type: string
  background: LandingBackground
  visible: boolean
  node: ReactNode
}

/**
 * The sections the page can draw, in order. Each skipped one is logged with the page it belongs
 * to, its id, type and the reason — the log is how a broken row in the panel gets found.
 */
export function resolveSections(sections: LandingSection[], pageLabel: string): ResolvedSection[] {
  return sections.flatMap(section => {
    const entry = SECTION_REGISTRY.get(section.type)
    if (entry == null) {
      console.error(`[landing] ${pageLabel}: section ${section.id} skipped — unknown type "${section.type}"`)
      return []
    }
    const prepared = entry.prepare(section)
    if (!prepared.ok) {
      console.error(`[landing] ${pageLabel}: section ${section.id} (${section.type}) skipped — ${prepared.reason}`)
      return []
    }
    return [{ id: section.id, type: section.type, background: section.background, visible: section.visible, node: prepared.node }]
  })
}
