-- FA-7.09 — the four Iceland v2 offers leave the public site (tj D3 (b), 2026-12-14). By id, never
-- by country; the draft (6acd33c1-…) is untouched. Runs on prod only after main with FA-7.09 is
-- deployed (code → migration, tj 2026-12-14).
DO $$
DECLARE
  ids uuid[] := ARRAY['71445280-66f3-4af0-9f72-3aac323c2cb7', 'bc604f5d-d874-4afd-ae50-a21e753787a6',
                      '0dba0ed8-1896-449e-9b92-3baa5625389c', 'a6cb1109-6ffe-4253-985f-dac8a7492f0b']::uuid[];
  present int; changed int;
BEGIN
  SELECT count(*) INTO present FROM public.experience_pages WHERE id = ANY (ids);
  UPDATE public.experience_pages SET status = 'archived' WHERE id = ANY (ids) AND status = 'active';
  GET DIAGNOSTICS changed = ROW_COUNT;
  -- Local / CI (db reset): the rows do not exist → nothing to do. Prod: all four, all active, or stop.
  IF present <> 0 AND changed <> 4 THEN
    RAISE EXCEPTION 'FA-7.09: expected 4 active Iceland offers, found % rows, % active', present, changed;
  END IF;
END $$;
