#!/usr/bin/env node
/**
 * FA-7.25 — writes the data migration from a read of the database.
 *
 *   node scripts/page-tree/build.mjs <read.json> <out.sql> [path …]
 *
 * <read.json>: { pages, sections } as read from the database (every column; pages with `exp_slug`,
 * sections with `fingerprint`). It holds hidden content too, so it stays outside the repo. Paths limit
 * the run to those pages (the local preview); without them every page of the plan is written.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { CALENDARS, NORDIC } from './nordic.mjs'
import { extraFor } from './pages-group1.mjs'
import { PAGES, SHARED, pagePath, planPage } from './plan.mjs'
import { changesSql, deleteCopiesSql, isProduction, newPagesSql } from './sql.mjs'

const [input, output, ...only] = process.argv.slice(2)
const { pages, sections } = JSON.parse(readFileSync(input, 'utf8'))
const wanted = path => only.length === 0 || only.includes(path)
const byPath = new Map(pages.map(p => [pagePath(p), p]))
const sectionsOf = id => sections.filter(s => s.page_id === id).sort((a, b) => a.position - b.position)

// The pattern page keeps its one guide: it moves from the shared section to the page's own list.
const pattern = { path: '/iceland/pattern' }
const plans = PAGES.filter(d => wanted(d.path)).map(def => {
  const page = byPath.get(def.path)
  if (page == null) throw new Error(`no page at ${def.path}`)
  return planPage(def, page, sectionsOf(page.id), extraFor(def.path, { pages, sections }))
})
const nordic = NORDIC.filter(p => wanted(`/${p.hub_slug}/${p.slug}`))

// Every hidden copy of an old trip; the public one (Alta) stays.
const copies = only.length > 0 ? [] : pages.filter(p => p.kind === 'experience' && !p.visible).map(p => ({ experience_id: p.experience_id, slug: p.exp_slug }))

const sharedSql = `-- 1. The shared "Guides" loses the one guide that belonged to ${pattern.path}; that page gets it as its own.
UPDATE public.landing_sections s SET items = sh.items
FROM public.landing_shared_sections sh, public.landing_pages p
WHERE sh.id = '${SHARED.guides}' AND s.shared_section_id = sh.id AND s.items = '[]'::jsonb AND sh.items <> '[]'::jsonb
  AND p.id = s.page_id AND p.hub_slug = 'iceland' AND p.slug = 'pattern';
UPDATE public.landing_shared_sections SET items = '[]'::jsonb WHERE id = '${SHARED.guides}' AND items <> '[]'::jsonb;
UPDATE public.landing_shared_sections SET items = jsonb_set(items, '{0,label}', '"Get my suggestion"')
WHERE id = '${SHARED.notSure}' AND items->0->>'label' = 'Suggest a trip';
`
writeFileSync(output, `${sharedSql}\n${changesSql(plans, sectionsOf, id => pages.find(p => p.id === id))}\n${newPagesSql(nordic, only.length === 0 || nordic.length > 0 ? CALENDARS : [], isProduction(plans))}${copies.length > 0 ? `\n${deleteCopiesSql(copies)}` : ''}`)
console.log(`${copies.length} hidden copies to delete`)
for (const p of plans) console.log(`${p.kind} ${p.path}\n    ${p.rows.map(r => r.role ?? `(${r.type}${r.visible ? '' : ' hidden'})`).join(' · ')}\n    ${p.notes.join(' | ')}`)
for (const p of nordic) console.log(`new /${p.hub_slug}/${p.slug} (${p.sections.length} sections)`)
