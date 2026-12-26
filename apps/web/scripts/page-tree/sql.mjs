/**
 * FA-7.25 — the plan as SQL that is safe to run twice and never overwrites somebody's edit.
 *
 * Each page is changed once: a marker in audit_log (operation 'UPDATE', new_data.change = 'FA-7.25')
 * says it is done. Before the change every section is compared with the md5 of the content the plan was
 * made from; one that differs stops the whole migration and names the page. The page and all its sections
 * as they were go into audit_log.old_data, which is what restore.sql reads.
 */
import { createHash } from 'node:crypto'

const TAG = '$fa725$'
export const json = value => {
  const text = JSON.stringify(value)
  if (text.includes(TAG)) throw new Error('content contains the quote tag')
  return `${TAG}${text}${TAG}::jsonb`
}

/** A stable id for a new row, so a second run and every database get the same one. */
export const stableId = name => {
  const h = createHash('md5').update(`FA-7.25 ${name}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const COLUMNS = ['type', 'position', 'visible', 'background', 'shared_section_id', 'eyebrow', 'heading', 'subtitle', 'body', 'photos', 'items', 'form_texts']
const PAGE_COLUMNS = ['cta_label', 'cta_href', 'season_calendar_id']
const pick = (r, columns) => Object.fromEntries(columns.map(c => [c, r[c] ?? null]))
const row = (r, path) => ({ id: r.id ?? stableId(`${path} ${r.role}`), ...pick(r, COLUMNS) })

/** The row as the migration reads it: every column but the two timestamps. */
export const FINGERPRINT = "md5((to_jsonb(s) - 'created_at' - 'updated_at')::text)"

/**
 * One page's change. An existing section carries only the columns that change (`set`): the repo is public,
 * so the text of a hidden section, or of one that only moves, never gets into the migration.
 */
function pageChange(plan, today, page) {
  const before = new Map(today.map(s => [s.id, s]))
  const rows = plan.rows.map(r => {
    const old = before.get(r.id)
    if (old == null) return { id: row(r, plan.path).id, add: row(r, plan.path) }
    const set = Object.fromEntries(COLUMNS.filter(c => JSON.stringify(old[c] ?? null) !== JSON.stringify(r[c] ?? null)).map(c => [c, r[c] ?? null]))
    return { id: r.id, set }
  })
  return {
    page_id: plan.id, path: plan.path,
    page: { ...pick(page, PAGE_COLUMNS), ...plan.page }, page_before: pick(page, PAGE_COLUMNS),
    before: Object.fromEntries(today.map(s => [s.id, s.fingerprint])),
    rows,
  }
}

/**
 * Only production has pages made in the panel. The four Iceland pages came from migrations and stand in every
 * database; their ids are readable (f704…).
 */
export const isProduction = plans =>
  `EXISTS (SELECT 1 FROM public.landing_pages WHERE id IN (${plans.filter(p => !p.id.endsWith('-000000000000')).map(p => `'${p.id}'`).join(', ')}))`

/** `plans` from planPage(), with `sectionsOf(id)` and `pageOf(id)` as they were read. */
export function changesSql(plans, sectionsOf, pageOf) {
  const data = plans.map(p => pageChange(p, sectionsOf(p.id), pageOf(p.id)))
  return `-- 2. The public pages: the one order, the shared texts, the price box.
DO $do$
DECLARE
  c JSONB;
  bad TEXT;
BEGIN
  -- CI and developers' databases have the Iceland pages as their first migrations wrote them: there is
  -- nothing of ours to change there, and no edit to protect.
  IF NOT ${isProduction(plans)} THEN
    RAISE NOTICE 'FA-7.25: this database does not hold the production pages, so the public pages are left as they are.';
    RETURN;
  END IF;
  SET CONSTRAINTS ALL DEFERRED;
  FOR c IN SELECT * FROM jsonb_array_elements(${json(data)}) LOOP
    -- A page deleted in the meantime, or one changed by an earlier run.
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.landing_pages WHERE id = (c->>'page_id')::uuid);
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.audit_log
      WHERE table_name = 'landing_pages' AND record_id = (c->>'page_id')::uuid AND new_data->>'change' = 'FA-7.25');

    SELECT string_agg(COALESCE(s.type, 'a section that is gone'), ', ') INTO bad
    FROM jsonb_each_text(c->'before') b
    FULL JOIN (SELECT * FROM public.landing_sections WHERE page_id = (c->>'page_id')::uuid) s ON s.id = b.key::uuid
    WHERE s.id IS NULL OR b.key IS NULL OR ${FINGERPRINT} <> b.value;
    IF bad IS NULL AND NOT EXISTS (
      SELECT 1 FROM public.landing_pages p WHERE p.id = (c->>'page_id')::uuid AND to_jsonb(p) @> (c->'page_before')
    ) THEN
      bad := 'its button or calendar';
    END IF;
    IF bad IS NOT NULL THEN
      RAISE EXCEPTION 'FA-7.25: % was edited after the plan was made (%). Nothing was changed.', c->>'path', bad;
    END IF;

    INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data)
    SELECT 'landing_pages', 'UPDATE', p.id,
      jsonb_build_object('page', to_jsonb(p), 'sections',
        (SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.position), '[]'::jsonb) FROM public.landing_sections s WHERE s.page_id = p.id)),
      jsonb_build_object('change', 'FA-7.25', 'path', c->>'path')
    FROM public.landing_pages p WHERE p.id = (c->>'page_id')::uuid;

    UPDATE public.landing_pages SET
      cta_label = c->'page'->>'cta_label', cta_href = c->'page'->>'cta_href',
      season_calendar_id = (c->'page'->>'season_calendar_id')::uuid
    WHERE id = (c->>'page_id')::uuid AND c->'page' <> c->'page_before';

    DELETE FROM public.landing_sections s
    WHERE s.page_id = (c->>'page_id')::uuid
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c->'rows') r WHERE (r->>'id')::uuid = s.id);

    UPDATE public.landing_sections t SET ${COLUMNS.map(k => `${k} = n.${k}`).join(', ')}
    FROM public.landing_sections s
    JOIN jsonb_array_elements(c->'rows') r ON (r->>'id')::uuid = s.id AND r->'set' <> '{}'::jsonb
    CROSS JOIN LATERAL jsonb_populate_record(s, r->'set') n
    WHERE t.id = s.id AND s.page_id = (c->>'page_id')::uuid;

    INSERT INTO public.landing_sections (id, page_id, ${COLUMNS.join(', ')})
    SELECT n.id, (c->>'page_id')::uuid, ${COLUMNS.map(k => `n.${k}`).join(', ')}
    FROM jsonb_array_elements(c->'rows') r
    CROSS JOIN LATERAL jsonb_populate_record(NULL::public.landing_sections, r->'add') n
    WHERE r ? 'add';
  END LOOP;
END
$do$;
`
}

/**
 * The hidden CMS copies of old trips, matched by offer. One that somebody published in the meantime stays and
 * is named. The whole copy goes to audit_log first; its offer, photos and calendar are not touched, and the
 * address keeps showing the old page.
 */
export function deleteCopiesSql(copies) {
  return `-- 4. The hidden copies of the old trips. Their public addresses keep showing the old pages.
DO $do$
DECLARE
  o RECORD;
  p public.landing_pages;
BEGIN
  FOR o IN SELECT * FROM (VALUES
${copies.map(c => `    ('${c.experience_id}'::uuid, '${c.slug}')`).join(',\n')}
  ) AS v(id, slug) LOOP
    SELECT * INTO p FROM public.landing_pages WHERE experience_id = o.id AND kind = 'experience';
    CONTINUE WHEN NOT FOUND;
    IF p.visible THEN
      RAISE WARNING 'FA-7.25: the page of % has been published, so it stays.', o.slug;
      CONTINUE;
    END IF;
    INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data)
    VALUES ('landing_pages', 'DELETE', p.id,
      jsonb_build_object('page', to_jsonb(p),
        'sections', (SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.position), '[]'::jsonb) FROM public.landing_sections s WHERE s.page_id = p.id),
        'waters', (SELECT COALESCE(jsonb_agg(to_jsonb(w)), '[]'::jsonb) FROM public.map_water_pages w WHERE w.page_id = p.id)),
      jsonb_build_object('change', 'FA-7.25', 'path', '/experiences/' || o.slug));
    DELETE FROM public.landing_pages WHERE id = p.id;
  END LOOP;
END
$do$;
`
}

const insertMissing = (table, r, where) => {
  const cols = Object.keys(r).join(', ')
  return `INSERT INTO public.${table} (${cols})\nSELECT ${cols} FROM jsonb_populate_record(NULL::public.${table}, ${json(r)})\nWHERE ${where}\nON CONFLICT DO NOTHING;\n`
}

/** New pages: hidden, on production only (`where`), and only where nothing stands at the address or was made by an earlier run. */
export function newPagesSql(pages, calendars, where) {
  const out = ['-- 3. The Nordic pages, hidden until somebody publishes them in the panel, and their season calendars.\n', ...calendars.map(c => insertMissing('hub_season_calendars', c, where))]
  for (const p of pages) {
    const { sections, ...page } = p
    delete page.sources
    const path = `/${p.hub_slug}/${p.slug}`
    const id = stableId(path)
    out.push(`DO $do$ BEGIN
  IF EXISTS (SELECT 1 FROM public.landing_pages WHERE hub_slug = '${p.hub_slug}' AND slug = '${p.slug}' AND id <> '${id}') THEN
    RAISE EXCEPTION 'FA-7.25: somebody made a page at ${path} in the meantime. Nothing was changed.';
  END IF;
END $do$;
`)
    out.push(insertMissing('landing_pages', { id, kind: 'page', visible: false, ...page }, where))
    const rows = sections.map((s, position) => row({ visible: true, shared_section_id: null, eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], form_texts: {}, ...s, position, role: position }, path))
    out.push(`INSERT INTO public.landing_sections (id, page_id, ${COLUMNS.join(', ')})
SELECT r.id, p.id, ${COLUMNS.map(k => `r.${k}`).join(', ')}
FROM jsonb_populate_recordset(NULL::public.landing_sections, ${json(rows)}) r
JOIN public.landing_pages p ON p.id = '${id}'
WHERE NOT EXISTS (SELECT 1 FROM public.landing_sections x WHERE x.page_id = p.id);
`)
  }
  return out.join('\n')
}
