/**
 * Section types (FA-7.01, split out in FA-7.02): `landing_sections.type` → its name in the panel and
 * the zod schema of its content. Client-safe (zod only): the renderer
 * (src/components/landing/section-registry.tsx) pairs each schema with its component, the panel
 * (src/actions/landing.ts) validates every save with the same schema, and the panel's form is
 * generated from it (`sectionFormSchema`). One schema validates read and write.
 *
 * A schema sees a section's content: `{ eyebrow, heading, subtitle, body, photos, items }`. Text
 * fields arrive as null when empty (the read's `nonEmpty`; the save action applies the same rule).
 *
 * Adding a type (FA-7.04+): write its schema here and its component in the registry. The form reads
 * from the schema:
 *   - `.meta({ title })`          the field's label (otherwise the key, humanised)
 *   - `.meta({ description })`    the hint under the field
 *   - `.meta({ 'x-widget': 'markdown' })`  a multi-line Markdown box instead of a one-line input
 *   - `landingPhotoInputSchema`   a photo field ("Replace", alt, crop point)
 *   - `.max(0)` on an array       the field is not shown (the type does not use it)
 *   - arrays of objects           an item list: add, remove, move up / down
 * Photo fields in a type schema drop the read-time `url` (zod strips unknown keys); a component
 * that draws them builds the URL with `landingPhotoUrl` from photo.ts.
 */
import { z } from 'zod'

export const richTextSchema = z.object({
  eyebrow: z.string().max(60).nullable().meta({ title: 'Eyebrow', description: 'Small line above the heading (optional).' }),
  heading: z.string().max(160).nullable().meta({ title: 'Heading (H2)' }),
  subtitle: z.string().max(400).nullable().meta({ title: 'Subtitle' }),
  // Empty fields arrive as null (nonEmpty): a rich_text section without a body has nothing to show.
  body: z.string({ error: 'The text is required' }).min(1, 'The text is required').max(10000).meta({
    title: 'Text',
    description: 'Markdown: **bold**, *italic*, [link](/path), lists. No HTML, no images.',
    'x-widget': 'markdown',
  }),
  photos: z.array(z.unknown()).max(0, 'rich_text takes no photos'),
  items: z.array(z.unknown()).max(0, 'rich_text takes no items'),
})

export type RichTextData = z.output<typeof richTextSchema>

type SectionType = { label: string; description: string; schema: z.ZodType }

// A Map, not an object literal: a type such as "constructor" must not resolve to Object.prototype.
const SECTION_TYPES: ReadonlyMap<string, SectionType> = new Map([
  ['rich_text', { label: 'Text', description: 'Eyebrow, heading and subtitle over a Markdown text.', schema: richTextSchema }],
])

/** The content schema of a type, or null for a type the code does not know. */
export function sectionSchema(type: string): z.ZodType | null {
  return SECTION_TYPES.get(type)?.schema ?? null
}

/** The types the panel offers in "Add section", in registry order. */
export function sectionTypeOptions(): { type: string; label: string; description: string }[] {
  return [...SECTION_TYPES].map(([type, t]) => ({ type, label: t.label, description: t.description }))
}

/** A type's name in the panel; the raw type for one the code does not know. */
export function sectionTypeLabel(type: string): string {
  return SECTION_TYPES.get(type)?.label ?? type
}

/**
 * The JSON Schema the panel's form is generated from — the type's zod schema as JSON (serialisable,
 * so a Server Component hands it to the client form). Input side: defaults are optional.
 */
export function sectionFormSchema(type: string): Record<string, unknown> | null {
  const schema = sectionSchema(type)
  if (schema == null) return null
  // Through JSON text: a Client Component prop must be a plain object, and toJSONSchema's result is
  // not one under the Next server bundle ("Only plain objects can be passed to Client Components").
  return JSON.parse(JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }))) as Record<string, unknown>
}
