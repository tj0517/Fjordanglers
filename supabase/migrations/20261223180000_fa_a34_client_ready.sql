-- FA-A.34 — a paid client ready to be shown to the guide: the guide, the "no dates" exception (voucher)
-- and the amount the guide will receive, with optional lines. Plus: no session reads `inquiries` or
-- `inquiry_trip_details` any more.
--
-- Additive for the app: one column with a default, one table, new functions; care_confirm_dates and the
-- guide-request functions stay as they are. The access closed in section 4 is used by no code: every
-- read of both tables goes through the service client, which it does not touch.
--
-- Undo, before the code ships: remove the functions assign_guide, allow_no_dates, set_guide_amount and
-- lock_ready_trip, the table inquiry_guide_terms, then guide_amount_lines_ok; the trigger
-- inquiries_count_guide_assignment with its function and the column inquiries.guide_assignment_no. For
-- section 4: give SELECT back to authenticated and create the three policies again as they are in
-- 20260904165037_baseline_prod.sql. Events already written stay (inquiry_events is append-only).

-- ────────────────────────────────────────────────────────
-- 1. Which assignment is the current one
-- ────────────────────────────────────────────────────────
-- Goes up by one whenever the assigned guide really changes, whoever changes it: the card, "Ask guide",
-- the old panel, a withdrawn request, a deleted guide. So A → B → A is a new assignment, and asking the
-- same guide again is not. `assigned_at` cannot say this: it is empty on older assignments and moves
-- when the same guide is asked again.
ALTER TABLE public.inquiries ADD COLUMN guide_assignment_no INTEGER NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.inquiries.guide_assignment_no IS
  'Goes up by one on every change of assigned_guide_id (trigger, FA-A.34). The guide amount is confirmed for one number.';

CREATE FUNCTION public.inquiries_count_guide_assignment() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.guide_assignment_no := OLD.guide_assignment_no + 1;
  RETURN NEW;
END $$;

CREATE TRIGGER inquiries_count_guide_assignment BEFORE UPDATE OF assigned_guide_id ON public.inquiries
  FOR EACH ROW WHEN (OLD.assigned_guide_id IS DISTINCT FROM NEW.assigned_guide_id)
  EXECUTE FUNCTION public.inquiries_count_guide_assignment();

-- ────────────────────────────────────────────────────────
-- 2. What we agreed to show the guide
-- ────────────────────────────────────────────────────────
-- Lines are optional: an empty list, or 1–20 named positive amounts that add up to the whole amount.
CREATE FUNCTION public.guide_amount_lines_ok(p_lines JSONB, p_amount_cents BIGINT) RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  v_line  JSONB;
  v_cents NUMERIC;
  v_sum   NUMERIC := 0;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(p_lines) = 0 THEN RETURN true; END IF;
  IF jsonb_array_length(p_lines) > 20 THEN RETURN false; END IF;
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    IF jsonb_typeof(v_line) <> 'object' THEN RETURN false; END IF;
    IF (SELECT count(*) FROM jsonb_object_keys(v_line)) <> 2
      OR jsonb_typeof(v_line -> 'name')  IS DISTINCT FROM 'string'
      OR jsonb_typeof(v_line -> 'cents') IS DISTINCT FROM 'number'
      OR char_length(btrim(v_line ->> 'name')) NOT BETWEEN 1 AND 120
    THEN RETURN false; END IF;
    v_cents := (v_line ->> 'cents')::numeric;
    IF v_cents <= 0 OR v_cents <> trunc(v_cents) THEN RETURN false; END IF;
    v_sum := v_sum + v_cents;
  END LOOP;
  RETURN v_sum IS NOT DISTINCT FROM p_amount_cents::numeric;
END $$;

CREATE TABLE public.inquiry_guide_terms (
  inquiry_id           UUID        PRIMARY KEY REFERENCES public.inquiries(id) ON DELETE CASCADE,
  -- "No dates: voucher": who allowed showing the client without dates, and when. It counts only while
  -- inquiry_care has no confirmed dates, so confirming them ends it and the record stays.
  no_dates_at          TIMESTAMPTZ,
  no_dates_by          UUID,
  -- What the guide will receive, confirmed by a person for one assignment (inquiries.guide_assignment_no).
  -- For any other assignment it is only a prefill.
  amount_cents         BIGINT,
  currency             TEXT,
  lines                JSONB       NOT NULL DEFAULT '[]'::jsonb,
  amount_confirmed_at  TIMESTAMPTZ,
  amount_confirmed_by  UUID,
  amount_assignment_no INTEGER,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT inquiry_guide_terms_no_dates_whole CHECK ((no_dates_at IS NULL) = (no_dates_by IS NULL)),
  CONSTRAINT inquiry_guide_terms_amount_whole CHECK (
    num_nulls(amount_cents, currency, amount_confirmed_at, amount_confirmed_by, amount_assignment_no) IN (0, 5)),
  CONSTRAINT inquiry_guide_terms_amount_positive CHECK (amount_cents > 0),
  -- The currencies of ALLOWED_DEPOSIT_CURRENCIES in @fa/core.
  CONSTRAINT inquiry_guide_terms_currency CHECK (currency IN ('EUR', 'USD', 'ISK', 'NZD')),
  CONSTRAINT inquiry_guide_terms_lines_add_up CHECK (public.guide_amount_lines_ok(lines, amount_cents))
);

COMMENT ON TABLE public.inquiry_guide_terms IS
  'What a guide may be shown about a paid client besides the dates (FA-A.34): the "no dates" exception and the guide''s amount with its lines, each with who and when. Written by allow_no_dates and set_guide_amount only. Service role only.';
COMMENT ON COLUMN public.inquiry_guide_terms.lines IS
  'Optional split of amount_cents: [{"name": text, "cents": integer}]; empty, or adds up exactly.';

ALTER TABLE public.inquiry_guide_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.inquiry_guide_terms FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inquiry_guide_terms TO service_role;
CREATE POLICY "service_role full access on inquiry_guide_terms"
  ON public.inquiry_guide_terms FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ────────────────────────────────────────────────────────
-- 3. The writes, each with its event in one transaction
-- ────────────────────────────────────────────────────────

-- Locks the inquiry and refuses any trip that care_confirm_dates refuses too: only paid ones, or
-- Completed after "Opieka" shipped.
CREATE FUNCTION public.lock_ready_trip(p_inquiry_id UUID, p_actor UUID) RETURNS public.inquiries
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inquiry  public.inquiries;
  v_predates BOOLEAN;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_inquiry FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT predates_care INTO v_predates FROM public.inquiry_care WHERE inquiry_id = p_inquiry_id;
  IF NOT (v_inquiry.status IN ('paid', 'handed_over')
      OR (v_inquiry.status = 'completed' AND NOT coalesce(v_predates, false))) THEN
    RAISE EXCEPTION 'this is set on a paid trip — this one is %', v_inquiry.status USING ERRCODE = '55000';
  END IF;
  RETURN v_inquiry;
END $$;

-- Assign or change the guide by hand; nothing is sent. What the previous guide answered is cleared, as in
-- create_guide_request. p_assignment_no: the assignment the person saw. Changed since, or the same
-- guide: FA409, nothing changes.
CREATE FUNCTION public.assign_guide(p_inquiry_id UUID, p_guide_id UUID, p_actor UUID, p_assignment_no INTEGER)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inquiry public.inquiries := public.lock_ready_trip(p_inquiry_id, p_actor);
BEGIN
  IF v_inquiry.guide_assignment_no IS DISTINCT FROM p_assignment_no THEN
    RAISE EXCEPTION 'the guide was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  IF v_inquiry.assigned_guide_id = p_guide_id THEN
    RAISE EXCEPTION 'this guide is already assigned' USING ERRCODE = 'FA409';
  END IF;
  PERFORM 1 FROM public.guides WHERE id = p_guide_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this guide no longer exists' USING ERRCODE = '22023';
  END IF;

  UPDATE public.inquiries
     SET assigned_guide_id    = p_guide_id,
         assigned_at          = now(),
         guide_acceptance     = NULL,
         guide_decline_reason = NULL,
         guide_responded_at   = NULL,
         guide_offer_eta      = NULL
   WHERE id = p_inquiry_id;

  PERFORM public.care_event(p_inquiry_id, 'guide.assigned', p_actor,
    jsonb_build_object('guide_id', p_guide_id, 'previous_guide_id', v_inquiry.assigned_guide_id));
END $$;

-- "No dates: voucher". Refused once dates are confirmed, or when already allowed: FA409.
CREATE FUNCTION public.allow_no_dates(p_inquiry_id UUID, p_actor UUID)
RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.lock_ready_trip(p_inquiry_id, p_actor);
  IF EXISTS (SELECT 1 FROM public.inquiry_care WHERE inquiry_id = p_inquiry_id AND dates_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'the trip dates are already confirmed' USING ERRCODE = 'FA409';
  END IF;

  INSERT INTO public.inquiry_guide_terms AS t (inquiry_id, no_dates_at, no_dates_by)
  VALUES (p_inquiry_id, now(), p_actor)
  ON CONFLICT (inquiry_id) DO UPDATE
    SET no_dates_at = EXCLUDED.no_dates_at, no_dates_by = EXCLUDED.no_dates_by
    WHERE t.no_dates_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this client is already allowed without dates' USING ERRCODE = 'FA409';
  END IF;

  PERFORM public.care_event(p_inquiry_id, 'trip.no_dates_allowed', p_actor, jsonb_build_object('reason', 'voucher'));
END $$;

-- The guide's amount, confirmed for the assignment the person saw. No guide: 55000 (the guide comes
-- first, tj 2026-12-23). The guide changed since: FA409. The table refuses wrong amounts and lines.
CREATE FUNCTION public.set_guide_amount(
  p_inquiry_id UUID, p_actor UUID, p_assignment_no INTEGER, p_amount_cents BIGINT, p_currency TEXT, p_lines JSONB
) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inquiry public.inquiries := public.lock_ready_trip(p_inquiry_id, p_actor);
BEGIN
  IF v_inquiry.guide_assignment_no IS DISTINCT FROM p_assignment_no THEN
    RAISE EXCEPTION 'the guide was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  IF v_inquiry.assigned_guide_id IS NULL THEN
    RAISE EXCEPTION 'choose the guide first' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.inquiry_guide_terms
    (inquiry_id, amount_cents, currency, lines, amount_confirmed_at, amount_confirmed_by, amount_assignment_no)
  VALUES (p_inquiry_id, p_amount_cents, p_currency, coalesce(p_lines, '[]'::jsonb), now(), p_actor, p_assignment_no)
  ON CONFLICT (inquiry_id) DO UPDATE
    SET amount_cents = EXCLUDED.amount_cents, currency = EXCLUDED.currency, lines = EXCLUDED.lines,
        amount_confirmed_at = EXCLUDED.amount_confirmed_at, amount_confirmed_by = EXCLUDED.amount_confirmed_by,
        amount_assignment_no = EXCLUDED.amount_assignment_no;

  PERFORM public.care_event(p_inquiry_id, 'guide.amount_set', p_actor,
    jsonb_build_object('guide_id', v_inquiry.assigned_guide_id, 'amount_cents', p_amount_cents,
                       'currency', p_currency, 'lines', coalesce(p_lines, '[]'::jsonb)));
END $$;

-- EXECUTE for the service role only (default privileges grant it to everyone).
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('inquiries_count_guide_assignment', 'guide_amount_lines_ok', 'lock_ready_trip',
                        'assign_guide', 'allow_no_dates', 'set_guide_amount')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- ────────────────────────────────────────────────────────
-- 4. No session reads clients directly
-- ────────────────────────────────────────────────────────
-- Until now an assigned guide and the angler could read whole rows with their own login, commission and
-- internal notes included. What a guide may see comes from server functions that name each field.
DROP POLICY "Angler reads own inquiries" ON public.inquiries;
DROP POLICY "guide_sees_own_assigned_inquiries" ON public.inquiries;
DROP POLICY "guide_read_assigned_trip_details" ON public.inquiry_trip_details;
REVOKE ALL ON TABLE public.inquiries, public.inquiry_trip_details FROM PUBLIC, anon, authenticated;
