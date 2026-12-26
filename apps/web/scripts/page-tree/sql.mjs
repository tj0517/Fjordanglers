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
const row = (r, path) => ({ id: r.id ?? stableId(`${path} ${r.role}`), ...Object.fromEntries(COLUMNS.map(c => [c, r[c]])) })

/** The row as the migration reads it: every column but the two timestamps. */
export const FINGERPRINT = "md5((to_jsonb(s) - 'created_at' - 'updated_at')::text)"

export function changesSql(plans, before) {
  const data = plans.map(p => ({
    page_id: p.id, path: p.path, page: p.page,
    before: before[p.id],
    rows: p.rows.map(r => row(r, p.path)),
  }))
  return `DO $do$
DECLARE
  c JSONB;
  bad TEXT;
BEGIN
  SET CONSTRAINTS ALL DEFERRED;
  FOR c IN SELECT * FROM jsonb_array_elements(${json(data)}) LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.landing_pages WHERE id = (c->>'page_id')::uuid);
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.audit_log
      WHERE table_name = 'landing_pages' AND record_id = (c->>'page_id')::uuid AND new_data->>'change' = 'FA-7.25');

    SELECT string_agg(COALESCE(s.type, 'a section that is gone'), ', ') INTO bad
    FROM jsonb_each_text(c->'before') b
    FULL JOIN (SELECT * FROM public.landing_sections WHERE page_id = (c->>'page_id')::uuid) s ON s.id = b.key::uuid
    WHERE s.id IS NULL OR b.key IS NULL OR ${FINGERPRINT} <> b.value;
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
      cta_label = COALESCE(c->'page'->>'cta_label', cta_label),
      cta_href = COALESCE(c->'page'->>'cta_href', cta_href),
      season_calendar_id = COALESCE((c->'page'->>'season_calendar_id')::uuid, season_calendar_id)
    WHERE id = (c->>'page_id')::uuid AND c->'page' <> '{}'::jsonb;

    DELETE FROM public.landing_sections s
    WHERE s.page_id = (c->>'page_id')::uuid
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c->'rows') r WHERE (r->>'id')::uuid = s.id);

    INSERT INTO public.landing_sections (id, page_id, ${COLUMNS.join(', ')})
    SELECT r.id, (c->>'page_id')::uuid, ${COLUMNS.map(k => `r.${k}`).join(', ')}
    FROM jsonb_populate_recordset(NULL::public.landing_sections, c->'rows') r
    ON CONFLICT (id) DO UPDATE SET ${COLUMNS.map(k => `${k} = EXCLUDED.${k}`).join(', ')};
  END LOOP;
END
$do$;
`
}

const insertMissing = (table, r) => {
  const cols = Object.keys(r).join(', ')
  return `INSERT INTO public.${table} (${cols})\nSELECT ${cols} FROM jsonb_populate_record(NULL::public.${table}, ${json(r)})\nON CONFLICT DO NOTHING;\n`
}

/** New pages: hidden, and only where nothing stands at the address or was made by an earlier run. */
export function newPagesSql(pages, calendars) {
  const out = calendars.map(c => insertMissing('hub_season_calendars', c))
  for (const p of pages) {
    const { sections, ...page } = p
    delete page.sources
    const path = `/${p.hub_slug}/${p.slug}`
    const id = stableId(path)
    out.push(insertMissing('landing_pages', { id, kind: 'page', visible: false, ...page }))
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
