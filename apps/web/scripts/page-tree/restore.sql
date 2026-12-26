-- FA-7.25 — puts the pages back as they were before the content migration.
--
-- How to use it: copy this file into a new migration in supabase/migrations/ and run it through the
-- deploy workflow, like any other. To put back one page only, name it in `only_path` ('/iceland/trips').
--
-- What it reads: the migration kept every changed page with all its sections, and every deleted copy with
-- its sections and waters, in audit_log (new_data.change = 'FA-7.25'). Run it before the code is rolled back.
--
-- What it leaves alone and names in a warning: a page somebody edited after the migration, and a Nordic page
-- that has been published. A page put back once is not put back again.
DO $do$
DECLARE
  only_path TEXT := NULL;
  a RECORD;
  page JSONB;
BEGIN
  SET CONSTRAINTS ALL DEFERRED;
  FOR a IN
    SELECT * FROM public.audit_log l
    WHERE l.table_name = 'landing_pages' AND l.new_data->>'change' = 'FA-7.25'
      AND (only_path IS NULL OR l.new_data->>'path' = only_path)
    ORDER BY l.new_data->>'path'
  LOOP
    page := a.old_data->'page';
    IF a.operation = 'UPDATE' THEN
      IF EXISTS (SELECT 1 FROM public.landing_sections s WHERE s.page_id = a.record_id AND s.updated_at > a.changed_at)
        OR EXISTS (SELECT 1 FROM public.landing_pages p WHERE p.id = a.record_id AND p.updated_at > a.changed_at) THEN
        RAISE WARNING 'FA-7.25: % was edited after the migration, so it stays as it is.', a.new_data->>'path';
        CONTINUE;
      END IF;
      CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.landing_pages WHERE id = a.record_id);
      UPDATE public.landing_pages SET
        cta_label = page->>'cta_label', cta_href = page->>'cta_href', season_calendar_id = (page->>'season_calendar_id')::uuid
      WHERE id = a.record_id;
      DELETE FROM public.landing_sections WHERE page_id = a.record_id;
    ELSE
      CONTINUE WHEN EXISTS (SELECT 1 FROM public.landing_pages WHERE id = a.record_id OR experience_id = (page->>'experience_id')::uuid AND kind = 'experience');
      INSERT INTO public.landing_pages SELECT * FROM jsonb_populate_record(NULL::public.landing_pages, page);
      INSERT INTO public.map_water_pages SELECT * FROM jsonb_populate_recordset(NULL::public.map_water_pages, a.old_data->'waters');
    END IF;
    INSERT INTO public.landing_sections SELECT * FROM jsonb_populate_recordset(NULL::public.landing_sections, a.old_data->'sections');
    UPDATE public.audit_log SET new_data = jsonb_set(new_data, '{change}', '"FA-7.25 put back"') WHERE id = a.id;
  END LOOP;

  IF only_path IS NULL THEN
    UPDATE public.landing_shared_sections SET items = jsonb_set(items, '{0,label}', '"Suggest a trip"')
    WHERE id = '921d3dfd-23e1-4bf3-8f75-2d4c797d6033' AND items->0->>'label' = 'Get my suggestion';
    -- The one guide of /iceland/pattern goes back to the shared "Guides".
    UPDATE public.landing_shared_sections sh SET items = s.items
    FROM public.landing_sections s JOIN public.landing_pages p ON p.id = s.page_id
    WHERE sh.id = 'b16e1ca8-af1f-4c58-80b4-8145663397d9' AND s.shared_section_id = sh.id AND sh.items = '[]'::jsonb
      AND p.hub_slug = 'iceland' AND p.slug = 'pattern';
    UPDATE public.landing_sections s SET items = '[]'::jsonb
    FROM public.landing_shared_sections sh, public.landing_pages p
    WHERE sh.id = 'b16e1ca8-af1f-4c58-80b4-8145663397d9' AND s.shared_section_id = sh.id AND s.items = sh.items
      AND p.id = s.page_id AND p.hub_slug = 'iceland' AND p.slug = 'pattern';
    FOR a IN
      SELECT id, visible, hub_slug, slug FROM public.landing_pages
      WHERE kind = 'page' AND hub_slug IN ('norway', 'sweden', 'finland')
    LOOP
      IF a.visible THEN
        RAISE WARNING 'FA-7.25: /%/% has been published, so it stays.', a.hub_slug, a.slug;
      ELSE
        DELETE FROM public.landing_pages WHERE id = a.id;
      END IF;
    END LOOP;
  END IF;
END
$do$;
