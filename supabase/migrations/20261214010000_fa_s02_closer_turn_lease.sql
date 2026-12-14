-- FA-S.02 — one Closer turn at a time per inquiry (tj 2026-12-14: "no double sends").
--
-- Every turn (the night sweep's first SMS, a reply to a client SMS) first claims the inquiry's
-- lease. A second turn that finds the lease held does not run: two overlapping cron passes, or
-- two client SMS seconds apart, give one bot message. A lease lapses after p_ttl_seconds, so a
-- crashed turn cannot block the thread for good.
--
-- A row lock / advisory lock would end with the RPC's transaction, before the model call and the
-- Twilio send; the lease spans the whole turn. Not a domain state change → no inquiry_events row.

CREATE TABLE public.closer_turn_leases (
  inquiry_id uuid PRIMARY KEY REFERENCES public.inquiries(id) ON DELETE CASCADE,
  holder     uuid NOT NULL,
  expires_at timestamptz NOT NULL
);

COMMENT ON TABLE public.closer_turn_leases IS
  'FA-S.02: the Closer turn running on an inquiry (one at a time). Written only by claim_closer_turn / release_closer_turn.';

ALTER TABLE public.closer_turn_leases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.closer_turn_leases FROM PUBLIC, anon, authenticated;
REVOKE TRUNCATE ON public.closer_turn_leases FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.closer_turn_leases TO service_role;

-- The holder id when the lease was free (or lapsed) and is now this caller's; NULL when another
-- turn holds it. Atomic: INSERT … ON CONFLICT takes the row lock, so two callers never both win.
CREATE FUNCTION public.claim_closer_turn(
  p_inquiry_id  uuid,
  p_ttl_seconds integer DEFAULT 120
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_holder uuid := gen_random_uuid();
  v_got    uuid;
BEGIN
  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 1 OR p_ttl_seconds > 900 THEN
    RAISE EXCEPTION 'claim_closer_turn: ttl must be 1..900 seconds' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.closer_turn_leases AS l (inquiry_id, holder, expires_at)
  VALUES (p_inquiry_id, v_holder, now() + make_interval(secs => p_ttl_seconds))
  ON CONFLICT (inquiry_id) DO UPDATE
    SET holder = EXCLUDED.holder, expires_at = EXCLUDED.expires_at
    WHERE l.expires_at <= now()
  RETURNING l.holder INTO v_got;

  RETURN v_got;
END;
$$;

-- Frees the lease, only for its holder (a lapsed-and-reclaimed lease is not someone else's to free).
CREATE FUNCTION public.release_closer_turn(
  p_inquiry_id uuid,
  p_holder     uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.closer_turn_leases WHERE inquiry_id = p_inquiry_id AND holder = p_holder;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_closer_turn(uuid, integer)   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_closer_turn(uuid, uuid)    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_closer_turn(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_closer_turn(uuid, uuid)  TO service_role;
