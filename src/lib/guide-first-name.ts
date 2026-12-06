/**
 * The name a guide goes by in visible text: the first word of each name, so "Kristina Placko & Daryl
 * Paskell" → "Kristina & Daryl" (STYLE §5, FA-7.03 D4). Alt text, structured data and the admin keep
 * the full name; an odd record is fixed in the panel, not here.
 *
 * Here, not in components/site/ui.tsx, since FA-7.04: the data layer of pages built from sections
 * hands out first names only (src/lib/supabase/landing-queries.ts). ui.tsx re-exports it.
 */
export function guideFirstName(fullName: string): string {
  return fullName
    .split(/\s*&\s*/)
    .map(part => part.trim().split(/\s+/)[0] ?? '')
    .filter(Boolean)
    .join(' & ')
}
