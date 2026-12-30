-- FA-A.45: trips attached to a guide's public profile in the panel.
-- No row for a guide = the site picks the trips itself: the visible pages that name them.
-- Undo: DROP FUNCTION public.guide_profile_pages_set(uuid, uuid[], uuid); DROP TABLE public.guide_profile_pages;

CREATE TABLE public.guide_profile_pages (
  guide_id   UUID        NOT NULL REFERENCES public.guides (id) ON DELETE CASCADE,
  page_id    UUID        NOT NULL REFERENCES public.landing_pages (id) ON DELETE CASCADE,
  position   INTEGER     NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT guide_profile_pages_pkey PRIMARY KEY (guide_id, page_id),
  CONSTRAINT guide_profile_pages_guide_position_key UNIQUE (guide_id, position),
  CONSTRAINT guide_profile_pages_position_range CHECK (position >= 0 AND position < 40)
);

COMMENT ON TABLE public.guide_profile_pages IS
  'Trips (landing pages) attached to a guide''s public profile, in position order (FA-A.45). No rows = the visible pages that name the guide. Public reads rows of visible pages only (RLS); writes only through guide_profile_pages_set.';

CREATE INDEX guide_profile_pages_page_id_idx ON public.guide_profile_pages (page_id);

ALTER TABLE public.guide_profile_pages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public reads trips of visible pages" ON public.guide_profile_pages
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.landing_pages p WHERE p.id = guide_profile_pages.page_id AND p.visible));

REVOKE ALL    ON TABLE public.guide_profile_pages FROM anon, authenticated;
GRANT  SELECT ON TABLE public.guide_profile_pages TO   anon, authenticated;
GRANT  ALL    ON TABLE public.guide_profile_pages TO   service_role;

-- Replaces the whole list, in this order; an empty array hands the choice back to the site. One
-- audit_log row with the person, none when nothing changes. Returns whether anything changed.
CREATE FUNCTION public.guide_profile_pages_set(p_guide_id UUID, p_page_ids UUID[], p_actor UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old UUID[];
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'attaching trips needs the person who does it' USING ERRCODE = '22023';
  END IF;
  -- Two saves of one guide wait for each other.
  PERFORM 1 FROM public.guides g WHERE g.id = p_guide_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'guide % does not exist', p_guide_id USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.landing_pages p WHERE p.id = ANY (p_page_ids) AND p.kind = 'hub') THEN
    RAISE EXCEPTION 'a country page is not a trip' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(array_agg(x.page_id ORDER BY x.position), '{}') INTO v_old
  FROM public.guide_profile_pages x WHERE x.guide_id = p_guide_id;
  IF v_old = coalesce(p_page_ids, '{}') THEN
    RETURN false;
  END IF;

  DELETE FROM public.guide_profile_pages x WHERE x.guide_id = p_guide_id;
  INSERT INTO public.guide_profile_pages (guide_id, page_id, position)
  SELECT p_guide_id, t.page_id, (t.n - 1)::INTEGER
  FROM unnest(p_page_ids) WITH ORDINALITY AS t (page_id, n);

  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('guide_profile_pages', 'UPDATE', p_guide_id,
          jsonb_build_object('page_ids', v_old), jsonb_build_object('page_ids', coalesce(p_page_ids, '{}')), p_actor);
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.guide_profile_pages_set(UUID, UUID[], UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guide_profile_pages_set(UUID, UUID[], UUID) TO service_role;
