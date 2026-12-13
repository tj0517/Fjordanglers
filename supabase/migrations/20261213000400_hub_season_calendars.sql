-- Design pass 2 (tj 2026-12-13, option A): one season calendar per hub.
--
-- Why: the "When are you coming?" month picker (`where_when`) sat on /iceland/trips, /day-trips and
-- /multi-day, each with its own copy of the months and species — and the copies had drifted apart
-- (brown trout: best 6–8 on trips, no best month on day-trips). The calendar is a fact about the
-- hub's waters, not about a page: it is entered once, in /admin/hubs/<slug>, and every `where_when`
-- section of the hub's pages draws it. What stays per page in `where_when`: its heading, the info
-- cards (pickup, season…) and the month the picker opens on (`initial_month`).
--
-- What: one row per hub. `months` = the months the picker offers, in order, each with an optional
-- note and link; `species` = the tiles, each with a photo and its best / good months and notes per
-- month. Element shapes are checked by zod on read and on save (src/lib/landing/section-types.ts,
-- hubSeasonCalendarSchema) — the same fields `where_when` held until now. A hub without a row has
-- no calendar: its `where_when` sections draw their info cards only.
--
-- RLS: the calendar is public content of public pages: the browser keys read every row. There is
-- no write policy and the write privileges are revoked: writes go through the service role after
-- requireAdmin() (src/actions/hub-season-calendar.ts) — the landing_sections pattern.
-- Schema only; the Iceland data moves in the next migration.

CREATE TABLE public.hub_season_calendars (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),  -- audit_log.record_id is a uuid
  -- One calendar per hub. ON UPDATE CASCADE follows a hub rename; RESTRICT keeps a hub that has one.
  hub_slug    TEXT        NOT NULL UNIQUE
                          REFERENCES public.destination_hubs (slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  months      JSONB       NOT NULL DEFAULT '[]',
  species     JSONB       NOT NULL DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT hub_season_calendars_months_shape
    CHECK (jsonb_typeof(months) = 'array' AND jsonb_array_length(months) <= 12),
  CONSTRAINT hub_season_calendars_species_shape
    CHECK (jsonb_typeof(species) = 'array' AND jsonb_array_length(species) <= 8)
);

COMMENT ON TABLE public.hub_season_calendars IS
  'The season calendar of a hub (design pass 2, tj 2026-12-13): the months and species tiles every where_when section of the hub''s pages draws. One row per hub; none = no calendar. Public read (RLS); writes only through the service role after requireAdmin().';
COMMENT ON COLUMN public.hub_season_calendars.months IS
  'JSON array of {"month" 1–12, "note", "link_label", "link_href"} in display order, at most 12; shape checked by zod.';
COMMENT ON COLUMN public.hub_season_calendars.species IS
  'JSON array of {"name", "photo" {path,alt,focus}, "best_months", "good_months", "notes" [{month,text}]}, at most 8; a species without a photo is not drawn.';

CREATE OR REPLACE TRIGGER hub_season_calendars_set_updated_at
  BEFORE UPDATE ON public.hub_season_calendars
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.hub_season_calendars ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public reads hub season calendars" ON public.hub_season_calendars
  FOR SELECT TO anon, authenticated
  USING (true);

-- The baseline's default privileges grant anon and authenticated ALL on a new `public` table; the
-- REVOKE keeps the write path closed even if someone adds a policy by mistake.
REVOKE ALL    ON TABLE public.hub_season_calendars FROM anon, authenticated;
GRANT  SELECT ON TABLE public.hub_season_calendars TO   anon, authenticated;
GRANT  ALL    ON TABLE public.hub_season_calendars TO   service_role;
