-- FA-A.27 — a guide request may be sent through the guide app ('app'), and staff may change the client's
-- dates before it goes out (set_inquiry_requested_dates).
--
-- Production before this migration (supabase-prod, read-only, 2026-12-21):
--   guide_requests_channel_check  CHECK ((channel = ANY (ARRAY['whatsapp'::text, 'email'::text])))
--   inquiry_events_channel_check  CHECK (channel IS NULL OR channel = ANY (ARRAY['email','whatsapp','instagram','stripe','app','sms']))
--   create_guide_request(p_inquiry_id, p_guide_id, p_channel, p_token_hash, p_admin_id) writes p_channel
--   unchanged into guide_requests.channel and into its guide.request_sent event's channel.
--
-- The new panel sends a request from the inquiry card; when staff do not pick the WhatsApp option
-- (or the guide has no number) the link goes out by push / by hand and the request's channel is 'app'
-- (tj 2026-12-21). The list only gains 'app': every row that passed before still passes. Events already
-- allow 'app'. The FA-M.06 reminder stays WhatsApp-only: record_guide_request_reminder refuses any other
-- channel with 'wrong_channel' and is not changed here.
--
-- Reversible by a follow-up migration that puts the old list back (after no 'app' row is left).
-- set_inquiry_requested_dates (below) is new; a follow-up migration can drop it once nothing calls it.

ALTER TABLE public.guide_requests DROP CONSTRAINT guide_requests_channel_check;
ALTER TABLE public.guide_requests ADD CONSTRAINT guide_requests_channel_check
  CHECK (channel = ANY (ARRAY['whatsapp', 'email', 'app']));

-- ─── set_inquiry_requested_dates ─────────────────────────────────────────────
-- The "Ask guide" dialog lets staff change the client's dates before the request goes out (tj
-- 2026-12-21). The new dates and their inquiry.brief_updated event ("Trip details changed") are written
-- in one transaction (CLAUDE.md rule 5), with the field's name in the payload, never its value, as the
-- Trip Brief save does (FA-M.07). The same dates again change nothing and write no event: returns false.
-- Dates are ISO days, stored sorted and without repeats; an empty list stays an empty list.
CREATE OR REPLACE FUNCTION public.set_inquiry_requested_dates(
  p_inquiry_id uuid,
  p_dates      text[],
  p_admin_id   uuid
) RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
AS $$
DECLARE
  v_before text[];
  v_after  text[];
BEGIN
  IF p_admin_id IS NULL THEN
    RAISE EXCEPTION 'set_inquiry_requested_dates: admin id is required' USING ERRCODE = '22004';
  END IF;
  IF p_dates IS NULL THEN
    RAISE EXCEPTION 'set_inquiry_requested_dates: dates are required (an empty list clears them)' USING ERRCODE = '22004';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_dates) d
              WHERE d IS NULL OR d !~ '^\d{4}-\d{2}-\d{2}$' OR to_char(d::date, 'YYYY-MM-DD') <> d) THEN
    RAISE EXCEPTION 'set_inquiry_requested_dates: not an ISO date in %', p_dates USING ERRCODE = '22007';
  END IF;

  SELECT COALESCE(ARRAY(SELECT DISTINCT d FROM unnest(q.requested_dates) d ORDER BY d), '{}')
    INTO v_before
    FROM public.inquiries q WHERE q.id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry_not_found' USING ERRCODE = 'P0002';
  END IF;
  v_after := ARRAY(SELECT DISTINCT d FROM unnest(p_dates) d ORDER BY d);
  IF v_after = v_before THEN
    RETURN false;
  END IF;

  UPDATE public.inquiries SET requested_dates = v_after WHERE id = p_inquiry_id;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, payload)
  VALUES (p_inquiry_id, 'inquiry.brief_updated', 'admin', p_admin_id, 'app', 'app',
          jsonb_build_object('fields', jsonb_build_array('requested_dates')));
  RETURN true;
END;
$$;
COMMENT ON FUNCTION public.set_inquiry_requested_dates(uuid, text[], uuid) IS
  'FA-A.27: staff change inquiries.requested_dates and emit inquiry.brief_updated in one transaction; '
  'no change → no event, returns false. service_role only.';
REVOKE EXECUTE ON FUNCTION public.set_inquiry_requested_dates(uuid, text[], uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.set_inquiry_requested_dates(uuid, text[], uuid) TO service_role;
