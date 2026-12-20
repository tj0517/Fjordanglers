-- FA-A.26 — an offer drafted on the inquiry card, and the length of a price-list entry.
--
-- Why: the new panel drafts an offer from the conversation and the guide's price list, and FA-A.28
-- counts it. A price-list entry did not say how many days it covers, so a day price could not be told
-- from a price for the whole trip (tj, 2026-12-20: a "days" field on the entry, 1 = a day price).
--
-- What:
--   1. guide_price_entries.days — the days an entry covers, 1 by default. Every entry there is now
--      (read on production 2026-12-20: 0) and every entry written by deployed code is a day price.
--      guide_price_entry_propose, _correct and _save take it as their last argument, with a default, so
--      the deployed calls keep working unchanged: propose and a new entry get 1, a correction keeps the
--      days of the entry it corrects. "Already known" and "same content" compare the days too.
--   2. offers.location, and on offer_options the parts of the price: what goes to the guide, the FA
--      deposit, the days and the price-list entry it came from. `price_cents` keeps its meaning (the
--      price the client pays for the trip, as the old panel's Deal card reads it). All new columns are
--      nullable: the 40 offers there are (production, 2026-12-20) stay as they are.
--   3. offer_card_save — draft or edit the inquiry's one current offer, and set the inquiry's deposit
--      from it, with its events, in one transaction. offer_card_accept — the offer becomes accepted when
--      its payment link is created (tj, 2026-12-20), with its event.
--
-- Access: offers and offer_options keep their policies (service role writes; only profiles with role
-- 'admin' read through RLS; anon has no privilege). The new functions are SECURITY INVOKER with
-- search_path '' and EXECUTE for the service role only, called by @fa/core behind requireStaff().

-- ────────────────────────────────────────────────────────
-- 1. The days of a price-list entry
-- ────────────────────────────────────────────────────────
ALTER TABLE public.guide_price_entries
  ADD COLUMN days INTEGER NOT NULL DEFAULT 1 CONSTRAINT guide_price_entries_days_check CHECK (days BETWEEN 1 AND 60);

COMMENT ON COLUMN public.guide_price_entries.days IS
  'How many days the price covers. 1 = a day price (× days of the trip); more = a price for a whole trip of that length (FA-A.26).';

DROP FUNCTION public.guide_price_entry_propose(UUID, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT, UUID, DATE, DATE, UUID);
DROP FUNCTION public.guide_price_entry_save(UUID, UUID, UUID, TEXT, TEXT, JSONB, UUID, DATE, DATE, UUID[], JSONB);
DROP FUNCTION public.guide_price_entry_correct(UUID, TEXT, TEXT, JSONB, UUID, UUID, DATE, DATE);

-- As in FA-A.12, plus the days.
CREATE FUNCTION public.guide_price_entry_propose(
  p_guide_id UUID, p_name TEXT, p_currency TEXT, p_prices JSONB, p_source_kind TEXT,
  p_source_ref TEXT DEFAULT NULL, p_source_quote TEXT DEFAULT NULL,
  p_area_id UUID DEFAULT NULL, p_valid_from DATE DEFAULT NULL, p_valid_to DATE DEFAULT NULL,
  p_actor UUID DEFAULT NULL, p_days INTEGER DEFAULT 1
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_price_entries;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':price-list', 0));
  IF p_area_id IS NOT NULL THEN
    PERFORM public.guide_area_require_current(p_guide_id, p_area_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.guide_price_entries e
    WHERE e.guide_id = p_guide_id AND e.name = p_name AND e.currency = p_currency
      AND e.days = coalesce(p_days, 1)
      AND e.area_id    IS NOT DISTINCT FROM p_area_id
      AND e.valid_from IS NOT DISTINCT FROM p_valid_from
      AND e.valid_to   IS NOT DISTINCT FROM p_valid_to
      AND public.guide_price_entry_prices_json(e.id) = p_prices
      AND (e.state IN ('proposed', 'confirmed')
           OR p_source_kind = 'old_column'
           OR (e.source_kind = p_source_kind AND e.source_ref = p_source_ref))
  ) THEN
    RETURN NULL;
  END IF;

  v_row.id := gen_random_uuid();
  v_row.guide_id := p_guide_id;
  v_row.name := p_name;
  v_row.area_id := p_area_id;
  v_row.currency := p_currency;
  v_row.valid_from := p_valid_from;
  v_row.valid_to := p_valid_to;
  v_row.state := 'proposed';
  v_row.source_kind := p_source_kind;
  v_row.source_ref := p_source_ref;
  v_row.source_quote := p_source_quote;
  v_row.created_by := p_actor;
  v_row.created_at := now();
  v_row.days := coalesce(p_days, 1);
  RETURN public.guide_price_entry_insert(v_row, p_prices, p_actor);
END $$;

-- As in FA-A.10, plus the days: NULL keeps the days of the entry corrected (guide_area_delete calls
-- this without them).
CREATE FUNCTION public.guide_price_entry_correct(
  p_id UUID, p_name TEXT, p_currency TEXT, p_prices JSONB, p_actor UUID,
  p_area_id UUID DEFAULT NULL, p_valid_from DATE DEFAULT NULL, p_valid_to DATE DEFAULT NULL,
  p_days INTEGER DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_old public.guide_price_entries := public.guide_price_entry_lock(p_id, p_actor, ARRAY['proposed', 'confirmed']);
  v_new public.guide_price_entries;
  v_days INTEGER := coalesce(p_days, v_old.days);
BEGIN
  IF v_old.name = p_name AND v_old.currency = p_currency AND v_old.days = v_days
     AND v_old.area_id    IS NOT DISTINCT FROM p_area_id
     AND v_old.valid_from IS NOT DISTINCT FROM p_valid_from
     AND v_old.valid_to   IS NOT DISTINCT FROM p_valid_to
     AND public.guide_price_entry_prices_json(p_id) = p_prices THEN
    IF v_old.state = 'proposed' THEN RETURN public.guide_price_entry_confirm(p_id, p_actor); END IF;
    RETURN p_id;
  END IF;

  PERFORM public.guide_price_entry_set_state(
    p_id, CASE WHEN v_old.state = 'proposed' THEN 'rejected' ELSE 'superseded' END, p_actor);

  v_new.id := gen_random_uuid();
  v_new.guide_id := v_old.guide_id;
  v_new.name := p_name;
  v_new.area_id := p_area_id;
  v_new.currency := p_currency;
  v_new.valid_from := p_valid_from;
  v_new.valid_to := p_valid_to;
  v_new.state := 'confirmed';
  v_new.source_kind := 'person';
  v_new.corrects_id := p_id;
  v_new.created_by := p_actor;
  v_new.created_at := now();
  v_new.decided_by := p_actor;
  v_new.decided_at := now();
  v_new.days := v_days;
  RETURN public.guide_price_entry_insert(v_new, p_prices, p_actor);
END $$;

-- As in FA-A.11, plus the days: a new entry without them is a day price, a correction without them
-- keeps the entry's days, a re-dated entry keeps its days.
CREATE FUNCTION public.guide_price_entry_save(
  p_guide_id UUID, p_actor UUID, p_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL, p_currency TEXT DEFAULT NULL, p_prices JSONB DEFAULT NULL,
  p_area_id UUID DEFAULT NULL, p_valid_from DATE DEFAULT NULL, p_valid_to DATE DEFAULT NULL,
  p_replace UUID[] DEFAULT '{}', p_redate JSONB DEFAULT '[]', p_days INTEGER DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_other  RECORD;
  v_entry  public.guide_price_entries;
  v_new    public.guide_price_entries;
  v_result UUID;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':price-list', 0));
  SET CONSTRAINTS public.guide_price_entries_no_clash DEFERRED;

  FOR v_other IN
    SELECT r.id, false AS keep, NULL::date AS valid_from, NULL::date AS valid_to FROM unnest(p_replace) AS r(id)
    UNION ALL
    SELECT d.id, true, d.valid_from, d.valid_to
    FROM jsonb_to_recordset(p_redate) AS d(id UUID, valid_from DATE, valid_to DATE)
  LOOP
    v_entry := public.guide_price_entry_lock(v_other.id, p_actor, ARRAY['confirmed']);
    IF v_entry.guide_id <> p_guide_id THEN
      RAISE EXCEPTION 'price-list entry % is not of guide %', v_other.id, p_guide_id USING ERRCODE = 'P0002';
    END IF;
    IF v_other.keep THEN
      PERFORM public.guide_price_entry_correct(
        v_entry.id, v_entry.name, v_entry.currency, public.guide_price_entry_prices_json(v_entry.id), p_actor,
        v_entry.area_id, v_other.valid_from, v_other.valid_to, v_entry.days);
    ELSE
      PERFORM public.guide_price_entry_set_state(v_entry.id, 'superseded', p_actor);
    END IF;
  END LOOP;

  IF p_id IS NULL THEN
    v_new.id := gen_random_uuid();
    v_new.guide_id := p_guide_id;
    v_new.name := p_name;
    v_new.area_id := p_area_id;
    v_new.currency := p_currency;
    v_new.valid_from := p_valid_from;
    v_new.valid_to := p_valid_to;
    v_new.state := 'confirmed';
    v_new.source_kind := 'person';
    v_new.created_by := p_actor;
    v_new.created_at := now();
    v_new.decided_by := p_actor;
    v_new.decided_at := now();
    v_new.days := coalesce(p_days, 1);
    v_result := public.guide_price_entry_insert(v_new, p_prices, p_actor);
  ELSE
    v_entry := public.guide_price_entry_lock(p_id, p_actor, ARRAY['proposed', 'confirmed']);
    IF v_entry.guide_id <> p_guide_id THEN
      RAISE EXCEPTION 'price-list entry % is not of guide %', p_id, p_guide_id USING ERRCODE = 'P0002';
    END IF;
    IF p_name IS NULL THEN
      v_result := public.guide_price_entry_confirm(p_id, p_actor);
    ELSE
      v_result := public.guide_price_entry_correct(
        p_id, p_name, p_currency, p_prices, p_actor, p_area_id, p_valid_from, p_valid_to, p_days);
    END IF;
  END IF;

  SET CONSTRAINTS public.guide_price_entries_no_clash IMMEDIATE;
  RETURN v_result;
END $$;

-- ────────────────────────────────────────────────────────
-- 2. The parts of an offer's price
-- ────────────────────────────────────────────────────────
ALTER TABLE public.offers ADD COLUMN location TEXT;

ALTER TABLE public.offer_options
  ADD COLUMN guide_price_cents BIGINT,
  ADD COLUMN deposit_cents     BIGINT,
  ADD COLUMN trip_days         INTEGER CONSTRAINT offer_options_trip_days_check CHECK (trip_days BETWEEN 1 AND 60),
  ADD COLUMN price_entry_id    UUID REFERENCES public.guide_price_entries(id) ON DELETE SET NULL,
  ADD CONSTRAINT offer_options_price_parts_check CHECK (
    (guide_price_cents IS NULL AND deposit_cents IS NULL)
    OR (guide_price_cents > 0 AND deposit_cents > 0 AND guide_price_cents + deposit_cents = price_cents)
  );

CREATE INDEX offer_options_price_entry_idx ON public.offer_options (price_entry_id) WHERE price_entry_id IS NOT NULL;

COMMENT ON COLUMN public.offers.location IS
  'Where the trip is, as counted in the statistics: the country (FA-A.26). NULL on offers made in the old panel.';
COMMENT ON COLUMN public.offer_options.price_cents IS
  'The price the client pays for the trip, in minor units ×100 (as the old panel''s Deal card reads it). Integer + currency; never float.';
COMMENT ON COLUMN public.offer_options.guide_price_cents IS
  'Part of price_cents that goes to the guide (FA-A.26). NULL on offers made in the old panel.';
COMMENT ON COLUMN public.offer_options.deposit_cents IS
  'Part of price_cents that is the FA deposit; guide_price_cents + deposit_cents = price_cents (FA-A.26).';
COMMENT ON COLUMN public.offer_options.price_entry_id IS
  'The price-list entry the price came from; NULL when a person typed the guide''s price (FA-A.26).';

-- ────────────────────────────────────────────────────────
-- 3. Save and accept the offer of the inquiry card
-- ────────────────────────────────────────────────────────

-- One event, written by the change that causes it (CLAUDE.md rule 5).
CREATE FUNCTION public.offer_card_event(p_inquiry_id UUID, p_type TEXT, p_actor UUID, p_payload JSONB)
RETURNS VOID
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, payload)
  VALUES (p_inquiry_id, p_type, 'admin', p_actor::text, 'app', 'app', p_payload)
$$;

CREATE FUNCTION public.offer_card_option_json(p_option public.offer_options) RETURNS JSONB
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', p_option.id, 'label', p_option.label, 'price_cents', p_option.price_cents,
    'currency', btrim(p_option.currency), 'guide_price_cents', p_option.guide_price_cents,
    'deposit_cents', p_option.deposit_cents, 'trip_days', p_option.trip_days,
    'price_entry_id', p_option.price_entry_id, 'party_size', p_option.party_size,
    'date_from', p_option.date_from, 'date_to', p_option.date_to)
$$;

-- p_new: a new draft that replaces the current offer (which becomes superseded); otherwise the current
-- offer is changed in place. p_expected_offer_id: the current offer the person saw (NULL = none); any
-- other is refused with FA409 and nothing changes. The deposit of the inquiry becomes the offer's
-- (client − guide) with the EUR rate given; when it changes while the inquiry holds a payment link,
-- p_link_switched_off must name that link (switched off in Stripe before this call), else FA412.
-- After payment, or on a cancelled or completed inquiry, the offer is read-only (55000).
CREATE FUNCTION public.offer_card_save(
  p_inquiry_id UUID, p_actor UUID, p_new BOOLEAN, p_guide_id UUID, p_label TEXT,
  p_trip_days INTEGER, p_party_size INTEGER,
  p_currency TEXT, p_client_cents BIGINT, p_guide_cents BIGINT, p_eur_rate NUMERIC,
  p_expected_offer_id UUID DEFAULT NULL, p_location TEXT DEFAULT NULL, p_price_entry_id UUID DEFAULT NULL,
  p_date_from DATE DEFAULT NULL, p_date_to DATE DEFAULT NULL, p_link_switched_off TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inquiry  RECORD;
  v_current  public.offers;
  v_before   public.offer_options;
  v_option   public.offer_options;
  v_offer_id UUID;
  v_deposit  BIGINT := p_client_cents - p_guide_cents;
  v_changed  BOOLEAN;
  v_link_off TEXT;
  v_rate_at  TIMESTAMPTZ := now();
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  IF p_guide_id IS NULL OR btrim(coalesce(p_label, '')) = '' OR p_trip_days IS NULL OR p_party_size IS NULL
     OR p_party_size < 1 THEN
    RAISE EXCEPTION 'an offer needs a guide, an item, the days and the number of anglers' USING ERRCODE = '22023';
  END IF;
  IF p_currency IS NULL OR p_currency NOT IN ('EUR', 'USD', 'ISK', 'NZD') THEN
    RAISE EXCEPTION 'currency % is not supported for a deposit', p_currency USING ERRCODE = '22023';
  END IF;
  IF p_guide_cents IS NULL OR p_client_cents IS NULL OR p_guide_cents <= 0 OR v_deposit <= 0 THEN
    RAISE EXCEPTION 'the client price must be more than the guide''s amount' USING ERRCODE = '22023';
  END IF;
  IF p_eur_rate IS NULL OR p_eur_rate <= 0 THEN
    RAISE EXCEPTION 'no EUR rate for %', p_currency USING ERRCODE = '22023';
  END IF;
  IF p_date_from IS NOT NULL AND p_date_to IS NOT NULL AND p_date_to < p_date_from THEN
    RAISE EXCEPTION 'the trip ends before it starts' USING ERRCODE = '22023';
  END IF;

  SELECT id, status, deposit_paid_at, deposit_amount_cents, btrim(deposit_currency) AS deposit_currency,
         deposit_payment_link_id
    INTO v_inquiry FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry % does not exist', p_inquiry_id USING ERRCODE = 'P0002';
  END IF;
  IF v_inquiry.deposit_paid_at IS NOT NULL OR v_inquiry.status IN ('paid', 'handed_over', 'completed') THEN
    RAISE EXCEPTION 'the deposit is paid: the offer is read-only' USING ERRCODE = '55000';
  END IF;
  IF v_inquiry.status = 'cancelled' THEN
    RAISE EXCEPTION 'the inquiry is cancelled' USING ERRCODE = '55000';
  END IF;
  IF p_price_entry_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.guide_price_entries WHERE id = p_price_entry_id AND guide_id = p_guide_id
  ) THEN
    RAISE EXCEPTION 'price-list entry % is not of guide %', p_price_entry_id, p_guide_id USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_current FROM public.offers
  WHERE inquiry_id = p_inquiry_id AND status IN ('draft', 'presented', 'accepted')
  ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE;
  IF v_current.id IS DISTINCT FROM p_expected_offer_id OR (NOT p_new AND v_current.id IS NULL) THEN
    RAISE EXCEPTION 'the offer changed in the meantime' USING ERRCODE = 'FA409';
  END IF;

  v_changed := v_inquiry.deposit_amount_cents IS DISTINCT FROM v_deposit
            OR v_inquiry.deposit_currency IS DISTINCT FROM p_currency;
  IF v_changed AND v_inquiry.deposit_payment_link_id IS NOT NULL THEN
    IF p_link_switched_off IS DISTINCT FROM v_inquiry.deposit_payment_link_id THEN
      RAISE EXCEPTION 'the payment link must be switched off before the amount changes' USING ERRCODE = 'FA412';
    END IF;
    v_link_off := v_inquiry.deposit_payment_link_id;
  END IF;

  IF p_new THEN
    v_offer_id := gen_random_uuid();
    INSERT INTO public.offers (id, inquiry_id, guide_id, status, created_by, location)
    VALUES (v_offer_id, p_inquiry_id, p_guide_id, 'draft', p_actor, nullif(btrim(p_location), ''));
    INSERT INTO public.offer_options (offer_id, label, price_cents, currency, date_from, date_to, party_size,
                                      guide_price_cents, deposit_cents, trip_days, price_entry_id)
    VALUES (v_offer_id, btrim(p_label), p_client_cents, p_currency, p_date_from, p_date_to, p_party_size,
            p_guide_cents, v_deposit, p_trip_days, p_price_entry_id)
    RETURNING * INTO v_option;
    IF v_current.id IS NOT NULL THEN
      UPDATE public.offers SET status = 'superseded' WHERE id = v_current.id;
      PERFORM public.offer_card_event(p_inquiry_id, 'offer.superseded', p_actor,
        jsonb_build_object('offer_id', v_current.id, 'superseded_by', v_offer_id));
    END IF;
    PERFORM public.offer_card_event(p_inquiry_id, 'offer.drafted', p_actor,
      jsonb_build_object('offer_id', v_offer_id, 'guide_id', p_guide_id, 'location', nullif(btrim(p_location), ''),
                         'option', public.offer_card_option_json(v_option)));
  ELSE
    v_offer_id := v_current.id;
    -- The card's offer has one option; an old offer edited here keeps its first one.
    SELECT * INTO v_before FROM public.offer_options WHERE offer_id = v_offer_id
    ORDER BY is_accepted DESC, created_at, id LIMIT 1 FOR UPDATE;
    UPDATE public.offers SET guide_id = p_guide_id, location = nullif(btrim(p_location), '') WHERE id = v_offer_id;
    UPDATE public.offer_options SET
      label = btrim(p_label), price_cents = p_client_cents, currency = p_currency,
      date_from = p_date_from, date_to = p_date_to, party_size = p_party_size,
      guide_price_cents = p_guide_cents, deposit_cents = v_deposit, trip_days = p_trip_days,
      price_entry_id = p_price_entry_id
    WHERE id = v_before.id
    RETURNING * INTO v_option;
    PERFORM public.offer_card_event(p_inquiry_id, 'offer.updated', p_actor,
      jsonb_build_object('offer_id', v_offer_id, 'guide_id', p_guide_id, 'location', nullif(btrim(p_location), ''),
                         'before', jsonb_build_array(public.offer_card_option_json(v_before)),
                         'after',  jsonb_build_array(public.offer_card_option_json(v_option))));
  END IF;

  IF v_changed THEN
    UPDATE public.inquiries SET
      deposit_amount_cents     = v_deposit,
      deposit_currency         = p_currency,
      deposit_eur_rate         = p_eur_rate,
      deposit_eur_rate_at      = v_rate_at,
      deposit_payment_link_id  = CASE WHEN v_link_off IS NULL THEN deposit_payment_link_id END,
      deposit_payment_link_url = CASE WHEN v_link_off IS NULL THEN deposit_payment_link_url END
    WHERE id = p_inquiry_id;
    PERFORM public.offer_card_event(p_inquiry_id, 'deposit.amount_set', p_actor,
      jsonb_build_object('amount_cents', v_deposit, 'currency', p_currency, 'eur_rate', p_eur_rate,
                         'eur_rate_at', v_rate_at, 'offer_id', v_offer_id)
      || CASE WHEN v_link_off IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('link_switched_off', v_link_off) END);
  END IF;

  RETURN v_offer_id;
END $$;

-- The current offer becomes accepted with its option, when its payment link is created. Already
-- accepted: nothing changes and no event. Not the current offer: FA409.
CREATE FUNCTION public.offer_card_accept(p_inquiry_id UUID, p_offer_id UUID, p_actor UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_offer  public.offers;
  v_option UUID;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_offer FROM public.offers
  WHERE id = p_offer_id AND inquiry_id = p_inquiry_id AND status IN ('draft', 'presented', 'accepted') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the offer changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  IF v_offer.status = 'accepted' AND EXISTS (SELECT 1 FROM public.offer_options WHERE offer_id = p_offer_id AND is_accepted) THEN
    RETURN false;
  END IF;
  SELECT id INTO v_option FROM public.offer_options WHERE offer_id = p_offer_id
  ORDER BY is_accepted DESC, created_at, id LIMIT 1;
  UPDATE public.offer_options SET is_accepted = (id = v_option) WHERE offer_id = p_offer_id;
  UPDATE public.offers SET status = 'accepted' WHERE id = p_offer_id;
  PERFORM public.offer_card_event(p_inquiry_id, 'offer.accepted', p_actor,
    jsonb_build_object('offer_id', p_offer_id, 'option_id', v_option, 'reason', 'payment link created'));
  RETURN true;
END $$;

-- ────────────────────────────────────────────────────────
-- 4. EXECUTE for the service role only (default privileges grant it to everyone)
-- ────────────────────────────────────────────────────────
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('guide_price_entry_propose', 'guide_price_entry_correct', 'guide_price_entry_save',
                        'offer_card_event', 'offer_card_option_json', 'offer_card_save', 'offer_card_accept')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
