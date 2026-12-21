-- FA-A.29 — care after the deposit: confirmed trip dates and the four care contacts.
--
-- Additive: one new table and two functions; no existing row, column or policy changes, except one
-- row per inquiry that is Completed today (see predates_care). Nothing reads or writes the table until
-- the code of FA-A.29 is deployed.
--
-- Undo before the code ships: DROP FUNCTION public.care_confirm_dates(UUID, UUID, DATE, DATE),
-- public.care_mark_done(UUID, UUID, TEXT), public.care_event(UUID, TEXT, UUID, JSONB);
-- DROP TABLE public.inquiry_care. The events the functions wrote stay (inquiry_events is append-only).

-- ────────────────────────────────────────────────────────
-- 1. One row per inquiry: confirmed dates and the four ticks, each with who and when
-- ────────────────────────────────────────────────────────
CREATE TABLE public.inquiry_care (
  inquiry_id          UUID        PRIMARY KEY REFERENCES public.inquiries(id) ON DELETE CASCADE,
  -- The trip dates a person confirmed (a prefill from requested_dates is never stored).
  trip_start          DATE,
  trip_end            DATE,
  dates_confirmed_at  TIMESTAMPTZ,
  dates_confirmed_by  UUID,
  cared_at            TIMESTAMPTZ,
  cared_by            UUID,
  before_30_at        TIMESTAMPTZ,
  before_30_by        UUID,
  before_7_at         TIMESTAMPTZ,
  before_7_by         UUID,
  after_trip_at       TIMESTAMPTZ,
  after_trip_by       UUID,
  -- Completed before this feature (tj 2026-12-21): kept off the "Opieka" page.
  predates_care       BOOLEAN     NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT inquiry_care_dates_whole CHECK (
    (trip_start IS NULL AND trip_end IS NULL AND dates_confirmed_at IS NULL AND dates_confirmed_by IS NULL)
    OR (trip_start IS NOT NULL AND trip_end IS NOT NULL AND dates_confirmed_at IS NOT NULL AND dates_confirmed_by IS NOT NULL)),
  CONSTRAINT inquiry_care_dates_order CHECK (trip_start <= trip_end),
  CONSTRAINT inquiry_care_cared_whole      CHECK ((cared_at IS NULL)      = (cared_by IS NULL)),
  CONSTRAINT inquiry_care_before_30_whole  CHECK ((before_30_at IS NULL)  = (before_30_by IS NULL)),
  CONSTRAINT inquiry_care_before_7_whole   CHECK ((before_7_at IS NULL)   = (before_7_by IS NULL)),
  CONSTRAINT inquiry_care_after_trip_whole CHECK ((after_trip_at IS NULL) = (after_trip_by IS NULL)),
  -- The three date-based contacts exist only after a person confirmed the dates.
  CONSTRAINT inquiry_care_dated_needs_dates CHECK (
    dates_confirmed_at IS NOT NULL OR (before_30_at IS NULL AND before_7_at IS NULL AND after_trip_at IS NULL))
);

-- Ends of trips, for the daily cron that completes them.
CREATE INDEX inquiry_care_trip_end_idx ON public.inquiry_care (trip_end) WHERE trip_end IS NOT NULL;

COMMENT ON TABLE public.inquiry_care IS
  'Care after the deposit (FA-A.29): trip dates confirmed by a person and the four care contacts, each with who and when. A value once set never changes. Service role only.';
COMMENT ON COLUMN public.inquiry_care.predates_care IS
  'The inquiry was already Completed when FA-A.29 shipped; the "Opieka" page leaves it out (tj 2026-12-21).';

-- A tick or the confirmed dates, once set, stay: a tick cannot be undone, dates cannot be changed (tj 2026-12-21).
CREATE FUNCTION public.inquiry_care_set_once() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (OLD.dates_confirmed_at IS NOT NULL AND (NEW.trip_start, NEW.trip_end, NEW.dates_confirmed_at, NEW.dates_confirmed_by)
        IS DISTINCT FROM (OLD.trip_start, OLD.trip_end, OLD.dates_confirmed_at, OLD.dates_confirmed_by))
  OR (OLD.cared_at      IS NOT NULL AND (NEW.cared_at, NEW.cared_by)           IS DISTINCT FROM (OLD.cared_at, OLD.cared_by))
  OR (OLD.before_30_at  IS NOT NULL AND (NEW.before_30_at, NEW.before_30_by)   IS DISTINCT FROM (OLD.before_30_at, OLD.before_30_by))
  OR (OLD.before_7_at   IS NOT NULL AND (NEW.before_7_at, NEW.before_7_by)     IS DISTINCT FROM (OLD.before_7_at, OLD.before_7_by))
  OR (OLD.after_trip_at IS NOT NULL AND (NEW.after_trip_at, NEW.after_trip_by) IS DISTINCT FROM (OLD.after_trip_at, OLD.after_trip_by))
  OR NEW.predates_care IS DISTINCT FROM OLD.predates_care
  THEN
    RAISE EXCEPTION 'confirmed dates and care ticks cannot be changed or undone' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER inquiry_care_set_once BEFORE UPDATE ON public.inquiry_care
  FOR EACH ROW EXECUTE FUNCTION public.inquiry_care_set_once();

-- The inquiries Completed today predate the feature.
INSERT INTO public.inquiry_care (inquiry_id, predates_care)
SELECT id, true FROM public.inquiries WHERE status = 'completed';

-- Guides, anglers, anonymous visitors and staff sessions read and write nothing here: the panel goes
-- through the service client after its own guard, always with the id of the session.
ALTER TABLE public.inquiry_care ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.inquiry_care FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inquiry_care TO service_role;
CREATE POLICY "service_role full access on inquiry_care"
  ON public.inquiry_care FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ────────────────────────────────────────────────────────
-- 2. Confirm the dates, mark a contact done — each with its event, in one transaction
-- ────────────────────────────────────────────────────────

CREATE FUNCTION public.care_event(p_inquiry_id UUID, p_type TEXT, p_actor UUID, p_payload JSONB)
RETURNS VOID
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, payload)
  VALUES (p_inquiry_id, p_type, 'admin', p_actor::text, 'app', 'app', p_payload)
$$;

-- Dates of a trip on the "Opieka" page (paid, or Completed after this feature), once. Already confirmed:
-- FA409, nothing changes. Any other trip: 55000.
CREATE FUNCTION public.care_confirm_dates(p_inquiry_id UUID, p_actor UUID, p_start DATE, p_end DATE)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_status   TEXT;
  v_predates BOOLEAN;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_start > p_end THEN
    RAISE EXCEPTION 'the trip needs a start and an end, the end not before the start' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_status FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT predates_care INTO v_predates FROM public.inquiry_care WHERE inquiry_id = p_inquiry_id;
  IF NOT (v_status IN ('paid', 'handed_over') OR (v_status = 'completed' AND NOT coalesce(v_predates, false))) THEN
    RAISE EXCEPTION 'trip dates are confirmed on a paid trip — this one is %', v_status USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.inquiry_care AS c (inquiry_id, trip_start, trip_end, dates_confirmed_at, dates_confirmed_by)
  VALUES (p_inquiry_id, p_start, p_end, now(), p_actor)
  ON CONFLICT (inquiry_id) DO UPDATE
    SET trip_start = EXCLUDED.trip_start, trip_end = EXCLUDED.trip_end,
        dates_confirmed_at = EXCLUDED.dates_confirmed_at, dates_confirmed_by = EXCLUDED.dates_confirmed_by
    WHERE c.dates_confirmed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the trip dates are already confirmed' USING ERRCODE = 'FA409';
  END IF;

  PERFORM public.care_event(p_inquiry_id, 'trip.dates_confirmed', p_actor,
    jsonb_build_object('trip_start', p_start, 'trip_end', p_end));
END $$;

-- One contact done, once, when it is due (Europe/Warsaw):
--   cared       — on a paid trip;
--   before_30   — from 30 days before the confirmed start;
--   before_7    — from 7 days before it;
--   after_trip  — from the day after the confirmed end.
-- Already done: FA409. Not due, or the trip is not on the page: 55000. Nothing changes then.
CREATE FUNCTION public.care_mark_done(p_inquiry_id UUID, p_actor UUID, p_contact TEXT)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_status TEXT;
  v_care   public.inquiry_care;
  v_today  DATE := (now() AT TIME ZONE 'Europe/Warsaw')::date;
  v_done   BOOLEAN;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  IF p_contact IS NULL OR p_contact NOT IN ('cared', 'before_30', 'before_7', 'after_trip') THEN
    RAISE EXCEPTION 'unknown care contact %', p_contact USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_status FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.inquiry_care (inquiry_id) VALUES (p_inquiry_id) ON CONFLICT (inquiry_id) DO NOTHING;
  SELECT * INTO v_care FROM public.inquiry_care WHERE inquiry_id = p_inquiry_id FOR UPDATE;

  IF NOT (v_status IN ('paid', 'handed_over') OR (v_status = 'completed' AND NOT v_care.predates_care)) THEN
    RAISE EXCEPTION 'care contacts are kept for paid trips — this one is %', v_status USING ERRCODE = '55000';
  END IF;

  v_done := CASE p_contact
    WHEN 'cared'      THEN v_care.cared_at IS NOT NULL
    WHEN 'before_30'  THEN v_care.before_30_at IS NOT NULL
    WHEN 'before_7'   THEN v_care.before_7_at IS NOT NULL
    ELSE                   v_care.after_trip_at IS NOT NULL
  END;
  IF v_done THEN
    RAISE EXCEPTION 'this contact is already done' USING ERRCODE = 'FA409';
  END IF;

  IF p_contact <> 'cared' AND v_care.dates_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'confirm the trip dates first' USING ERRCODE = '55000';
  END IF;
  IF (p_contact = 'before_30'  AND v_today < v_care.trip_start - 30)
  OR (p_contact = 'before_7'   AND v_today < v_care.trip_start - 7)
  OR (p_contact = 'after_trip' AND v_today <= v_care.trip_end) THEN
    RAISE EXCEPTION 'this contact is not due yet' USING ERRCODE = '55000';
  END IF;

  UPDATE public.inquiry_care SET
    cared_at      = CASE WHEN p_contact = 'cared'      THEN now()   ELSE cared_at END,
    cared_by      = CASE WHEN p_contact = 'cared'      THEN p_actor ELSE cared_by END,
    before_30_at  = CASE WHEN p_contact = 'before_30'  THEN now()   ELSE before_30_at END,
    before_30_by  = CASE WHEN p_contact = 'before_30'  THEN p_actor ELSE before_30_by END,
    before_7_at   = CASE WHEN p_contact = 'before_7'   THEN now()   ELSE before_7_at END,
    before_7_by   = CASE WHEN p_contact = 'before_7'   THEN p_actor ELSE before_7_by END,
    after_trip_at = CASE WHEN p_contact = 'after_trip' THEN now()   ELSE after_trip_at END,
    after_trip_by = CASE WHEN p_contact = 'after_trip' THEN p_actor ELSE after_trip_by END
  WHERE inquiry_id = p_inquiry_id;

  PERFORM public.care_event(p_inquiry_id, 'trip.care_contact_done', p_actor, jsonb_build_object('contact', p_contact));
END $$;

-- ────────────────────────────────────────────────────────
-- 3. EXECUTE for the service role only (default privileges grant it to everyone)
-- ────────────────────────────────────────────────────────
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('inquiry_care_set_once', 'care_event', 'care_confirm_dates', 'care_mark_done')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
