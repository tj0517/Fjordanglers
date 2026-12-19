-- FA-A.20 — inquiry phases: `postponed`, the handover tick, rows aligned with the messages.
--
-- What changes for the rows (rules, never ids; tj approved the phases on 2026-12-19):
--   handed_over                                        → paid        (handover is a tick now, not a phase)
--   new, with a message received from the angler       → qualifying  (label "Collecting info")
--   qualifying, with no message received from the angler → new
-- "Received from the angler" = messages.direction 'inbound' and counterpart 'angler'. The text of
-- the web form lives in inquiries.message, not in `messages`, so it does not count as a reply.
--
-- The tick (handed_over_at / handed_over_by) is filled from the event that recorded the handover:
-- the latest `contacts.exchanged` or `status.changed → handed_over`. Also for inquiries that are
-- already paid or completed and have such an event (tj, 2026-12-19). No event → no tick: the time
-- and the person are never guessed.
--
-- Every moved row gets a `status.changed` event (actor system, source backfill). Existing events
-- are not touched.
--
-- `handed_over` stays ALLOWED: the code on main still writes it until the new code is live.
-- `qualifying` keeps its database value; only its label changes, in the code.
-- The new columns are nullable with no default, so the code on main does not need them.
--
-- Idempotent: a second run moves nothing and writes no event.

-- ─── 1. Columns ──────────────────────────────────────────────────────────────

ALTER TABLE public.inquiries
  ADD COLUMN IF NOT EXISTS handed_over_at            TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS handed_over_by            UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS postponed_until           DATE,
  ADD COLUMN IF NOT EXISTS postponed_from            TEXT,
  ADD COLUMN IF NOT EXISTS postponed_client_wrote_at TIMESTAMPTZ;

COMMENT ON COLUMN public.inquiries.handed_over_at IS
  'Handover tick: when contacts were exchanged between the angler and the guide. NULL = not handed over. Not a phase (FA-A.20).';
COMMENT ON COLUMN public.inquiries.handed_over_by IS
  'Who set the handover tick. NULL when there is no tick or the account was deleted.';
COMMENT ON COLUMN public.inquiries.postponed_until IS
  'The date the client gave for coming back. Set exactly while status = postponed.';
COMMENT ON COLUMN public.inquiries.postponed_from IS
  'The phase the inquiry was postponed from — the one it returns to. Set exactly while status = postponed.';
COMMENT ON COLUMN public.inquiries.postponed_client_wrote_at IS
  'The "client wrote" mark: when the first message from the angler arrived while postponed. Cleared on leaving postponed. A human decides whether to restore.';

-- ─── 2. Constraints ──────────────────────────────────────────────────────────

ALTER TABLE public.inquiries DROP CONSTRAINT IF EXISTS inquiries_status_check;
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_status_check CHECK (
  status = ANY (ARRAY[
    -- current vocabulary
    'new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment',
    'paid', 'completed', 'lost', 'cancelled', 'postponed',
    -- deprecated: written by the code from before FA-A.20 (docs/deferred-tasks.md)
    'handed_over',
    -- deprecated since FA-1.03, dropped in stage 4
    'pending', 'in_negotiation', 'waiting_for_guide_offer', 'offer_sent',
    'waiting_for_deposit', 'deposit_sent', 'deposit_paid'
  ])
);

ALTER TABLE public.inquiries DROP CONSTRAINT IF EXISTS inquiries_postponed_check;
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_postponed_check CHECK (
  CASE WHEN status = 'postponed'
    THEN postponed_until IS NOT NULL
     AND postponed_from IS NOT NULL
     AND postponed_from = ANY (ARRAY['new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment'])
    ELSE postponed_until IS NULL
     AND postponed_from IS NULL
     AND postponed_client_wrote_at IS NULL
  END
);

ALTER TABLE public.inquiries DROP CONSTRAINT IF EXISTS inquiries_handed_over_check;
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_handed_over_check CHECK (
  handed_over_by IS NULL OR handed_over_at IS NOT NULL
);

COMMENT ON COLUMN public.inquiries.status IS
  'The phase of the inquiry (docs/01-architecture.md §4). Changed only through transition() in '
  'packages/core/src/inquiries/state.ts, which emits status.changed. `qualifying` is shown as '
  '"Collecting info". `handed_over` is deprecated and means paid; the older legacy values are unused.';

-- ─── 3. Rows ─────────────────────────────────────────────────────────────────

DO $$
DECLARE
  r        RECORD;
  v_ticked INT;
  v_no_ev  INT;
BEGIN
  -- The finance screen dates a deal by updated_at when it has no offer date; this data move is not
  -- activity on the inquiry, so it must not move updated_at. Inside the block, so a failure
  -- anywhere below also undoes the switch-off.
  ALTER TABLE public.inquiries DISABLE TRIGGER trg_inquiries_updated_at;

  FOR r IN SELECT status, count(*) AS n FROM public.inquiries GROUP BY status ORDER BY status LOOP
    RAISE NOTICE 'FA-A.20 before: % = %', r.status, r.n;
  END LOOP;

  -- The tick, from the latest event that recorded the handover.
  UPDATE public.inquiries i
     SET handed_over_at = h.occurred_at,
         handed_over_by = h.person
    FROM (
      SELECT DISTINCT ON (e.inquiry_id) e.inquiry_id, e.occurred_at, u.id AS person
        FROM public.inquiry_events e
        LEFT JOIN auth.users u ON e.actor_kind = 'admin' AND u.id::text = e.actor_id
       WHERE e.type = 'contacts.exchanged'
          OR (e.type = 'status.changed' AND e.to_status = 'handed_over')
       ORDER BY e.inquiry_id, e.occurred_at DESC, e.created_at DESC
    ) h
   WHERE h.inquiry_id = i.id
     AND i.handed_over_at IS NULL
     AND i.status IN ('paid', 'handed_over', 'completed');
  GET DIAGNOSTICS v_ticked = ROW_COUNT;
  RAISE NOTICE 'FA-A.20 handover tick set on % inquiries', v_ticked;

  SELECT count(*) INTO v_no_ev
    FROM public.inquiries WHERE status = 'handed_over' AND handed_over_at IS NULL;
  RAISE NOTICE 'FA-A.20 handed_over with no handover event (moved without a tick): %', v_no_ev;

  -- The three moves, each row at most once, each with its event.
  FOR r IN
    WITH target AS (
      SELECT i.id, i.status AS from_status,
             CASE i.status WHEN 'handed_over' THEN 'paid' WHEN 'new' THEN 'qualifying' ELSE 'new' END AS to_status
        FROM public.inquiries i
       CROSS JOIN LATERAL (
         SELECT EXISTS (
           SELECT 1 FROM public.messages m
            WHERE m.inquiry_id = i.id AND m.direction = 'inbound' AND m.counterpart = 'angler'
         ) AS angler_wrote
       ) w
       WHERE i.status = 'handed_over'
          OR (i.status = 'new'        AND w.angler_wrote)
          OR (i.status = 'qualifying' AND NOT w.angler_wrote)
    ), moved AS (
      UPDATE public.inquiries i
         SET status = t.to_status
        FROM target t
       WHERE i.id = t.id AND i.status = t.from_status
      RETURNING i.id, t.from_status, t.to_status
    ), logged AS (
      INSERT INTO public.inquiry_events
             (inquiry_id, type, from_status, to_status, actor_kind, source, channel, payload)
      SELECT id, 'status.changed', from_status, to_status, 'system', 'backfill', 'app',
             jsonb_build_object('reason', 'FA-A.20: inquiry phases aligned with the messages received')
        FROM moved
      RETURNING from_status, to_status
    )
    SELECT from_status, to_status, count(*) AS n FROM logged GROUP BY 1, 2 ORDER BY 1, 2
  LOOP
    RAISE NOTICE 'FA-A.20 moved: % -> % = %', r.from_status, r.to_status, r.n;
  END LOOP;

  FOR r IN SELECT status, count(*) AS n FROM public.inquiries GROUP BY status ORDER BY status LOOP
    RAISE NOTICE 'FA-A.20 after: % = %', r.status, r.n;
  END LOOP;

  ALTER TABLE public.inquiries ENABLE TRIGGER trg_inquiries_updated_at;
END $$;
