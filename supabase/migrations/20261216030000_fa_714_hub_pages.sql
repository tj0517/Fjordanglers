-- FA-7.14 — the five country hubs (Norway, Sweden, Finland, New Zealand, Patagonia) become pages built
-- from sections at their own address (/norway …): one `landing_pages` row of kind 'hub' each, plus its
-- sections. Data only: no schema change, nothing dropped (tj, 2026-12-16).
--
-- The copy is read from `destination_hubs` while this runs (INSERT … SELECT), never pasted, so an edit
-- made in /admin/hubs before this runs is carried over. It fails loudly — and changes nothing — when
-- one of the five rows is missing, when a hub already has its page, or when a hub has a hero photo
-- set (none has one on 2026-12-16; a photo would have to move into the page's gallery by hand).
--
-- What moves, word for word: H1, intro (hero description), meta title and description, the season
-- note (the season bar's text), the FAQ. The headings the old view built from the hub's name
-- ("The fishing season in Norway") are written out per hub. Not carried (tj, 2026-12-16): the hub's
-- own quote, proof note and contact — empty on all five hubs. Live data is never copied: offers,
-- guides, reviews, articles, other destinations and the season months are read when the page renders.
--
-- "How it works" and "Plan your trip" are two shared sections, used by all five pages; "Plan your
-- trip" says "{place}", which its renderer fills with the page's hub ("Patagonia" for Patagonia).
--
-- Deploy (tj, 2026-12-16, PR #256): one PR. The code is merged first, and `deploy-db.yml` (migrate-prod,
-- which runs only from main) is dispatched and approved right after. Between the merge and the end of
-- this migration the new code finds no hub page and the hubs may answer 404; after it lands they come
-- back once the cached "no page" expires (getHubLandingPage, up to 300 s) or the landing cache is
-- refreshed. No edits in /admin/hubs or to hub pages from the merge until both the migration and the
-- deploy are live. A code rollback to the commit before FA-7.14 (0d523de6) with this migration applied
-- serves the old hubs unchanged: that code does not read hub pages.

DO $$
DECLARE
  hub_slugs CONSTANT text[] := ARRAY['norway', 'sweden', 'finland', 'new-zealand', 'patagonia'];
  -- The hub's name as the old view printed it (hubCrumbName: the one country, else the region group).
  hub_places CONSTANT text[] := ARRAY['Norway', 'Sweden', 'Finland', 'New Zealand', 'Patagonia'];
  missing text[];
  how_it_works_id uuid;
  plan_id uuid;
  page_id uuid;
  i int;
BEGIN
  SELECT array_agg(s) INTO missing
  FROM unnest(hub_slugs) AS s
  WHERE NOT EXISTS (SELECT 1 FROM public.destination_hubs d WHERE d.slug = s);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'FA-7.14: destination_hubs has no row for %', missing;
  END IF;

  SELECT array_agg(hub_slug) INTO missing
  FROM public.landing_pages WHERE kind = 'hub' AND hub_slug = ANY (hub_slugs);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'FA-7.14: these hubs already have a hub page: %', missing;
  END IF;

  SELECT array_agg(slug) INTO missing
  FROM public.destination_hubs WHERE slug = ANY (hub_slugs) AND hero_image_url IS NOT NULL;
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'FA-7.14: these hubs have a hero photo, which must move into the page gallery by hand: %', missing;
  END IF;

  -- ─── Shared sections ─────────────────────────────────────────────────────────
  INSERT INTO public.landing_shared_sections (name, type, eyebrow, heading, items)
  VALUES (
    'How it works — country hubs', 'step_cards', 'Booking', 'How it works',
    '[{"title": "Tell us your dates", "text": "Dates, group size, what you want to catch."},
      {"title": "We check with the guide", "text": "We come back with availability and a price within two business days."},
      {"title": "Deposit once dates are confirmed", "text": "You pay nothing to ask."}]'::jsonb
  )
  RETURNING id INTO how_it_works_id;

  INSERT INTO public.landing_shared_sections (name, type, eyebrow, heading, subtitle, items)
  VALUES (
    'Plan your trip — country hubs', 'hub_plan', 'Plan your trip', 'Tell us your dates for {place}',
    'Dates, group size, what you want to catch. We come back with availability and a price within two business days.',
    '[{"label": "Plan your trip", "href": "/trips"}]'::jsonb
  )
  RETURNING id INTO plan_id;

  -- ─── One page per hub ────────────────────────────────────────────────────────
  FOR i IN 1 .. array_length(hub_slugs, 1) LOOP
    INSERT INTO public.landing_pages (
      kind, hub_slug, slug, h1, hero_description, meta_title, meta_description,
      hero_gallery, hero_style, cta_label, cta_href, visible
    )
    SELECT 'hub', d.slug, NULL, d.h1, d.intro, d.meta_title, d.meta_description,
           '[]'::jsonb, 'full_bleed', 'Plan your trip', '/trips', true
    FROM public.destination_hubs d
    WHERE d.slug = hub_slugs[i]
    RETURNING id INTO page_id;

    -- Content sections, in the old view's order. `hub_*` types draw their own frame (the hub's photo
    -- backgrounds); `background` is what the FAQ's text colour follows.
    INSERT INTO public.landing_sections (page_id, type, position, visible, background, eyebrow, heading, subtitle, body, items)
    SELECT page_id, s.type, s.position, true, s.background, s.eyebrow, s.heading, s.subtitle, s.body, s.items
    FROM public.destination_hubs d
    CROSS JOIN LATERAL (VALUES
      ('hub_offers',       0, 'cream', 'Trips',             'Guided fishing trips in ' || hub_places[i],     NULL::text, NULL::text, '[]'::jsonb),
      ('hub_season',       1, 'cream', 'When to go',        'The fishing season in ' || hub_places[i],       NULL,       NULLIF(btrim(d.season_note), ''), '[]'::jsonb),
      ('hub_guides',       2, 'cream', 'Who takes you out', 'Your guides',                                  'You talk to the guide who takes you out.', NULL, '[]'::jsonb),
      ('hub_reviews',      4, 'cream', NULL,                NULL,                                           NULL,       NULL, '[]'::jsonb),
      ('hub_articles',     5, 'cream', 'Journal',           'Read before you go',                           NULL,       NULL, '[]'::jsonb),
      ('hub_destinations', 7, 'cream', 'Destinations',      'More destinations',                            NULL,       NULL, '[]'::jsonb)
    ) AS s(type, position, background, eyebrow, heading, subtitle, body, items)
    WHERE d.slug = hub_slugs[i];

    -- The FAQ, entry by entry in the stored order, question and answer only.
    INSERT INTO public.landing_sections (page_id, type, position, visible, background, eyebrow, heading, subtitle, items)
    SELECT page_id, 'faq', 6, true, 'grain', 'FAQ', 'Questions about fishing in ' || hub_places[i],
           'Answers come from the guides who run these trips.',
           (SELECT jsonb_agg(jsonb_build_object('question', e.value ->> 'question', 'answer', e.value ->> 'answer') ORDER BY e.ordinality)
            FROM jsonb_array_elements(d.faq) WITH ORDINALITY AS e)
    FROM public.destination_hubs d
    WHERE d.slug = hub_slugs[i] AND jsonb_typeof(d.faq) = 'array' AND jsonb_array_length(d.faq) > 0;

    -- The two shared sections: a reference, no content of its own.
    INSERT INTO public.landing_sections (page_id, type, position, visible, background, shared_section_id)
    VALUES (page_id, 'step_cards', 3, true, 'cream', how_it_works_id),
           (page_id, 'hub_plan',   8, true, 'cream', plan_id);
  END LOOP;
END
$$;
