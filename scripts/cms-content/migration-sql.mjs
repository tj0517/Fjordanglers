#!/usr/bin/env node
/**
 * FA-7.16 — writes the SQL that loads the experience CMS pages from data/cms/ into the database:
 * one hidden `landing_pages` row (kind `experience`) per offer, its sections, the season calendars the
 * pages choose and the shared "How booking works" section, which every page references.
 *
 *   node scripts/cms-content/migration-sql.mjs <out.sql> [slug …]     (no slug = all 19 pages)
 *
 * The SQL is one DO block, safe to run again:
 * - an offer that already has a CMS page is skipped and left exactly as it is (an edit made in the
 *   panel survives a second run; so does a page created by hand with "Create CMS page");
 * - "How booking works" is reused when a shared `step_cards` section of that name exists;
 * - a calendar is inserted only for a page created in this run, with is_default = false, so it never
 *   becomes its hub's default; a calendar of the same hub and name that already exists is reused;
 * - an offer that is not in the database is skipped and named (policy at the end of the block).
 *
 * Nothing of the offer is copied: price, guides and price rows are read from the offer at render.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const DATA = resolve('data/cms')
const TAG = '$fa716$'
const CALENDAR_NAME_MAX = 60

/**
 * The panel's shortening rule, `clip()` in src/actions/experience-cms.ts (tj 2026-12-16, decision 2A):
 * `text` cut to `max` characters at a word, with an ellipsis. Copied because a 'use server' file
 * exports only actions; content.test.ts checks this copy against the original's source.
 */
export function clip(text, max) {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function quote(json) {
  const text = JSON.stringify(json)
  if (text.includes(TAG)) throw new Error(`content contains the quote tag ${TAG}`)
  return `${TAG}${text}${TAG}::jsonb`
}

/** The page files, in slug order, narrowed to `slugs` when given. */
export function loadPages(slugs = []) {
  const dir = join(DATA, 'experiences')
  const all = readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => readJson(join(dir, f)))
  if (slugs.length === 0) return all
  const unknown = slugs.filter(s => !all.some(p => p.slug === s))
  if (unknown.length > 0) throw new Error(`no page file for: ${unknown.join(', ')}`)
  return all.filter(p => slugs.includes(p.slug))
}

/** What the SQL block receives: pages with their sections, the calendars they choose, the shared section. */
export function payload(pages) {
  const calendars = {}
  for (const p of pages) {
    if (p.season_calendar == null) continue
    const c = readJson(join(DATA, 'calendars', `${p.season_calendar}.json`))
    if (c.hub !== p.hub) throw new Error(`${p.slug}: calendar ${c.key} is of hub ${c.hub}, the page of ${p.hub}`)
    calendars[c.key] = { hub: c.hub, name: clip(c.name, CALENDAR_NAME_MAX), months: c.data.months, species: c.data.species }
  }
  const sharedKeys = new Set(pages.flatMap(p => p.sections.filter(s => s.shared != null).map(s => s.shared)))
  if ([...sharedKeys].some(k => k !== 'how-booking-works')) throw new Error(`unknown shared sections: ${[...sharedKeys]}`)
  const booking = readJson(join(DATA, 'shared', 'how-booking-works.json'))
  return {
    pages: pages.map(p => ({
      slug: p.slug,
      experience_id: p.experience_id,
      hub: p.hub,
      calendar: p.season_calendar,
      page: p.page,
      sections: p.sections.map(s => s.shared != null
        ? { type: s.type, visible: s.visible, background: s.background, shared: s.shared }
        : { type: s.type, visible: s.visible, background: s.background, ...s.content }),
    })),
    calendars,
    booking: { name: booking.name, type: booking.type, ...booking.content },
  }
}

/** Coyhaique (tj 2026-12-15): archived, never deleted; /experiences/<slug> answers 301 → /patagonia (PAGE_MOVES). */
export const COYHAIQUE = { id: 'a50e474d-5745-4c0b-9a2c-6692482c57c0', slug: 'fly-fishing-coyhaique-aysen' }

const COYHAIQUE_SQL = `
  -- Coyhaique: archived, never deleted (tj 2026-12-15). Absent (CI, a fresh database) → nothing to
  -- do. Active → archived. Already archived (a second run) → nothing to do. Any other state → stop.
  SELECT e.status INTO coyhaique_status FROM public.experience_pages e WHERE e.id = '${COYHAIQUE.id}';
  IF coyhaique_status = 'active' THEN
    UPDATE public.experience_pages SET status = 'archived' WHERE id = '${COYHAIQUE.id}';
  ELSIF coyhaique_status IS NOT NULL AND coyhaique_status <> 'archived' THEN
    RAISE EXCEPTION 'FA-7.16: Coyhaique (${COYHAIQUE.slug}) is %, expected active or archived', coyhaique_status;
  END IF;
`

export function sql(data, { coyhaique = false } = {}) {
  return `DO $do$
DECLARE
  pages     CONSTANT jsonb := ${quote(data.pages)};
  calendars CONSTANT jsonb := ${quote(data.calendars)};
  booking   CONSTANT jsonb := ${quote(data.booking)};
  p jsonb;
  s jsonb;
  cal jsonb;
  pos int;
  page_id uuid;
  calendar_id uuid;
  booking_id uuid;
  created text[] := '{}';
  kept text[] := '{}';
  missing text[] := '{}';
  coyhaique_status text;
BEGIN
  FOR p IN SELECT value FROM jsonb_array_elements(pages) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.experience_pages e WHERE e.id = (p ->> 'experience_id')::uuid) THEN
      missing := missing || (p ->> 'slug');
      CONTINUE;
    END IF;
    -- The page exists (from an earlier run or made in the panel): left exactly as it is.
    IF EXISTS (SELECT 1 FROM public.landing_pages l WHERE l.experience_id = (p ->> 'experience_id')::uuid) THEN
      kept := kept || (p ->> 'slug');
      CONTINUE;
    END IF;

    -- The calendar the page chooses: one of its hub's, never the default.
    calendar_id := NULL;
    IF p ->> 'calendar' IS NOT NULL THEN
      cal := calendars -> (p ->> 'calendar');
      SELECT c.id INTO calendar_id FROM public.hub_season_calendars c
      WHERE c.hub_slug = cal ->> 'hub' AND c.name = cal ->> 'name'
      ORDER BY c.created_at LIMIT 1;
      IF calendar_id IS NULL THEN
        INSERT INTO public.hub_season_calendars (hub_slug, name, is_default, months, species)
        VALUES (cal ->> 'hub', cal ->> 'name', false, cal -> 'months', cal -> 'species')
        RETURNING id INTO calendar_id;
      END IF;
    END IF;

    INSERT INTO public.landing_pages (
      kind, experience_id, hub_slug, slug, visible, season_calendar_id,
      meta_title, meta_description, h1, hero_description, hero_gallery, hero_style,
      cta_label, cta_href, cta2_label, cta2_href, back_href
    )
    SELECT 'experience', (p ->> 'experience_id')::uuid, p ->> 'hub', NULL, false, calendar_id,
           g ->> 'meta_title', g ->> 'meta_description', g ->> 'h1', g ->> 'hero_description',
           COALESCE(g -> 'hero_gallery', '[]'::jsonb), COALESCE(g ->> 'hero_style', 'gallery'),
           g ->> 'cta_label', g ->> 'cta_href', g ->> 'cta2_label', g ->> 'cta2_href', g ->> 'back_href'
    FROM (SELECT p -> 'page' AS g) AS x
    RETURNING id INTO page_id;

    pos := 0;
    FOR s IN SELECT value FROM jsonb_array_elements(p -> 'sections') LOOP
      pos := pos + 1;
      IF s ? 'shared' THEN
        -- "How booking works": one shared section, reused when it exists, made once otherwise.
        IF booking_id IS NULL THEN
          SELECT sh.id INTO booking_id FROM public.landing_shared_sections sh
          WHERE sh.type = booking ->> 'type' AND sh.name = booking ->> 'name'
          ORDER BY sh.created_at LIMIT 1;
          IF booking_id IS NULL THEN
            INSERT INTO public.landing_shared_sections (name, type, eyebrow, heading, subtitle, body, photos, items)
            VALUES (booking ->> 'name', booking ->> 'type', booking ->> 'eyebrow', booking ->> 'heading',
                    booking ->> 'subtitle', booking ->> 'body',
                    COALESCE(booking -> 'photos', '[]'::jsonb), COALESCE(booking -> 'items', '[]'::jsonb))
            RETURNING id INTO booking_id;
          END IF;
        END IF;
        INSERT INTO public.landing_sections (page_id, type, position, visible, background, shared_section_id)
        VALUES (page_id, s ->> 'type', pos, (s ->> 'visible')::boolean, s ->> 'background', booking_id);
      ELSE
        INSERT INTO public.landing_sections (
          page_id, type, position, visible, background, eyebrow, heading, subtitle, body, photos, items, form_texts
        ) VALUES (
          page_id, s ->> 'type', pos, (s ->> 'visible')::boolean, s ->> 'background',
          s ->> 'eyebrow', s ->> 'heading', s ->> 'subtitle', s ->> 'body',
          COALESCE(s -> 'photos', '[]'::jsonb), COALESCE(s -> 'items', '[]'::jsonb), COALESCE(s -> 'form_texts', '{}'::jsonb)
        );
      END IF;
    END LOOP;
    created := created || (p ->> 'slug');
  END LOOP;

  RAISE NOTICE 'FA-7.16: % pages created, % kept as they were (%), % offers not in this database',
    cardinality(created), cardinality(kept), array_to_string(kept, ', '), cardinality(missing);

  -- Missing offers (tj 2026-12-16, decision 1A): a database without any of the offers
  -- (CI, a fresh lane before its seed) creates nothing and passes; a database with some but not all
  -- of them — production with an offer gone — fails and writes nothing.
  IF cardinality(missing) > 0 AND cardinality(missing) < jsonb_array_length(pages) THEN
    RAISE EXCEPTION 'FA-7.16: these offers are not in the database: %', array_to_string(missing, ', ');
  END IF;
${coyhaique ? COYHAIQUE_SQL : ''}END
$do$;
`
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2)
  const migration = args.includes('--migration')
  const [out, ...slugs] = args.filter(a => a !== '--migration')
  if (out == null || (migration && slugs.length > 0)) {
    console.error('usage: migration-sql.mjs <out.sql> [slug …]   |   migration-sql.mjs --migration <migration file>')
    process.exit(1)
  }
  const pages = loadPages(slugs)
  const header = migration ? readFileSync(join(DATA, '..', '..', 'scripts', 'cms-content', 'migration-header.sql'), 'utf8') : ''
  writeFileSync(out, header + sql(payload(pages), { coyhaique: migration }))
  console.log(`${out}: ${pages.length} pages${migration ? ' + Coyhaique' : ''}`)
}
