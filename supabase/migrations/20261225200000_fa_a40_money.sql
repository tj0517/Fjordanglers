-- FA-A.40 — money: yearly goals, refunds of a deposit, Stripe fees, from–to months of a fixed fee, the
-- country of a campaign, daily rates.
--
-- Additive for the live code: new tables, new functions, new columns the old panel does not name. Two
-- things act on its writes: a new fixed fee starts in the current month (column default), and switching
-- one off records the current month as its last (trigger). `active` and `amount_pln` keep their meaning.
--
-- Undo, before the code ships: remove the functions of sections 2–4 and the tables yearly_goals,
-- deposit_refunds, stripe_fees, daily_rates and ad_campaign_countries; the trigger
-- fixed_costs_last_month_on_switch_off with its function; the columns fixed_costs.first_month,
-- last_month, amount_cents, manual_cost_entries.spent_on, amount_cents and ad_campaigns.spend_cents.
-- Events already written stay (inquiry_events is append-only).

-- ────────────────────────────────────────────────────────
-- 1. Goals, rates, the country of a campaign
-- ────────────────────────────────────────────────────────
CREATE TABLE public.yearly_goals (
  year               INTEGER     PRIMARY KEY CHECK (year BETWEEN 2025 AND 2100),
  -- NULL: no such goal for this year.
  earned_eur_cents   BIGINT      CHECK (earned_eur_cents > 0),
  bookings_per_month INTEGER     CHECK (bookings_per_month > 0),
  ads_max_percent    INTEGER     CHECK (ads_max_percent BETWEEN 1 AND 100),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by         UUID        NOT NULL
);
COMMENT ON TABLE public.yearly_goals IS
  'The owner''s goals for one year (FA-A.40): earnings in the year, bookings in each month, ad cost as a share of earnings. Service role only.';

-- One frozen rate per calendar day: written once the day is over, never changed. Weekends and holidays
-- carry the last published rate, so an amount never depends on when it is read.
CREATE TABLE public.daily_rates (
  day          DATE          NOT NULL,
  currency     TEXT          NOT NULL CHECK (currency ~ '^[A-Z]{3}$' AND currency <> 'EUR'),
  -- Units of the currency for 1 EUR, as inquiries.deposit_eur_rate.
  per_eur      NUMERIC(14,6) NOT NULL CHECK (per_eur > 0),
  published_on DATE          NOT NULL,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  PRIMARY KEY (day, currency),
  CONSTRAINT daily_rates_not_from_the_future CHECK (published_on <= day)
);
COMMENT ON TABLE public.daily_rates IS
  'ECB reference rates per calendar day, frozen (FA-A.40): costs in PLN and Stripe fees convert at the rate of their day. The service role may add rows, never change or delete them.';

CREATE TABLE public.ad_campaign_countries (
  -- ad_campaigns.campaign_name. Not a foreign key: that column repeats per day.
  campaign_name TEXT        PRIMARY KEY CHECK (btrim(campaign_name) <> ''),
  -- The rows of the Ads screen (AD_COUNTRIES in @fa/core): Chile and Argentina are Patagonia.
  country       TEXT        NOT NULL CHECK (country IN ('Iceland', 'New Zealand', 'Patagonia', 'Norway', 'Sweden', 'Finland', 'Denmark')),
  set_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  set_by        UUID        NOT NULL
);
COMMENT ON TABLE public.ad_campaign_countries IS
  'Which country an ad campaign is for, set by the owner (FA-A.40). A campaign without a row is "Not assigned". Service role only.';

-- Spend in integer cents, computed by the database: no float arithmetic in the app.
ALTER TABLE public.ad_campaigns
  ADD COLUMN spend_cents BIGINT GENERATED ALWAYS AS (round(spend * 100)::bigint) STORED;
COMMENT ON COLUMN public.ad_campaigns.spend_cents IS 'spend in cents of the ad account''s currency, PLN (FA-A.40).';

-- ────────────────────────────────────────────────────────
-- 2. Costs
-- ────────────────────────────────────────────────────────
-- Months are stored as their first day. NULL first_month: a fee from before FA-A.40 whose months are not
-- set yet; the panel says so and leaves it out. last_month one month before first_month: added by
-- mistake and switched off at once, so it counts in no month.
ALTER TABLE public.fixed_costs
  ADD COLUMN first_month  DATE CHECK (extract(day FROM first_month) = 1),
  ADD COLUMN last_month   DATE CHECK (extract(day FROM last_month) = 1),
  ADD COLUMN amount_cents BIGINT GENERATED ALWAYS AS (round(amount_pln * 100)::bigint) STORED,
  ADD CONSTRAINT fixed_costs_months_in_order CHECK (last_month >= first_month - interval '1 month');
-- Set apart from ADD COLUMN, so the rows already there stay NULL.
ALTER TABLE public.fixed_costs
  ALTER COLUMN first_month SET DEFAULT date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw')::date;
COMMENT ON COLUMN public.fixed_costs.first_month IS 'First day of the first month the fee counts (FA-A.40).';
COMMENT ON COLUMN public.fixed_costs.last_month IS 'First day of the last month the fee counts; NULL while it is on (FA-A.40).';

-- The old panel only sets active = false: the current month is then the last one (tj, 2026-12-25).
CREATE FUNCTION public.fixed_costs_set_last_month() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.last_month := greatest(date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw')::date, NEW.first_month);
  RETURN NEW;
END $$;
CREATE TRIGGER fixed_costs_last_month_on_switch_off BEFORE UPDATE OF active ON public.fixed_costs
  FOR EACH ROW WHEN (OLD.active AND NOT NEW.active AND NEW.last_month IS NULL)
  EXECUTE FUNCTION public.fixed_costs_set_last_month();

ALTER TABLE public.manual_cost_entries
  ADD COLUMN spent_on     DATE,
  ADD COLUMN amount_cents BIGINT GENERATED ALWAYS AS (round(amount_pln * 100)::bigint) STORED,
  ADD CONSTRAINT manual_cost_entries_day_in_month CHECK (
    spent_on IS NULL OR month = extract(year FROM spent_on)::int || '-' || lpad(extract(month FROM spent_on)::int::text, 2, '0'));
COMMENT ON COLUMN public.manual_cost_entries.spent_on IS 'The day of the cost (FA-A.40); NULL for entries of the old panel, which know only the month.';

CREATE FUNCTION public.add_fixed_fee(p_name TEXT, p_amount_cents BIGINT, p_first_month DATE) RETURNS UUID
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.fixed_costs (name, amount_pln, billing_cycle, category, first_month)
  VALUES (p_name, p_amount_cents / 100::numeric, 'monthly', 'other', p_first_month)
  RETURNING id;
$$;

-- A new amount counts from the current month and the earlier months keep the old one (tj, 2026-12-25):
-- the fee ends with last month and a new one starts now. One that starts now or later is corrected in place.
CREATE FUNCTION public.change_fixed_fee(p_id UUID, p_amount_cents BIGINT) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_fee   public.fixed_costs;
  v_month DATE := date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw')::date;
BEGIN
  SELECT * INTO v_fee FROM public.fixed_costs WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this fee no longer exists' USING ERRCODE = 'P0002';
  END IF;
  IF NOT v_fee.active THEN
    RAISE EXCEPTION 'this fee is switched off' USING ERRCODE = 'FA409';
  END IF;
  IF v_fee.first_month IS NULL THEN
    RAISE EXCEPTION 'the months of this fee are not set yet' USING ERRCODE = '55000';
  END IF;
  IF v_fee.first_month >= v_month THEN
    UPDATE public.fixed_costs SET amount_pln = p_amount_cents / 100::numeric, updated_at = now() WHERE id = p_id;
    RETURN;
  END IF;
  UPDATE public.fixed_costs
     SET active = false, last_month = (v_month - interval '1 month')::date, updated_at = now()
   WHERE id = p_id;
  INSERT INTO public.fixed_costs (name, amount_pln, billing_cycle, category, notes, first_month)
  VALUES (v_fee.name, p_amount_cents / 100::numeric, v_fee.billing_cycle, v_fee.category, v_fee.notes, v_month);
END $$;

CREATE FUNCTION public.add_one_off_cost(p_name TEXT, p_amount_cents BIGINT, p_spent_on DATE) RETURNS UUID
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.manual_cost_entries (month, name, amount_pln, category, spent_on)
  VALUES (to_char(p_spent_on, 'YYYY-MM'), p_name, p_amount_cents / 100::numeric, 'other', p_spent_on)
  RETURNING id;
$$;

-- ────────────────────────────────────────────────────────
-- 3. Refunds of a deposit
-- ────────────────────────────────────────────────────────
CREATE TABLE public.deposit_refunds (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id        UUID        NOT NULL REFERENCES public.inquiries(id) ON DELETE CASCADE,
  -- In the currency of the deposit; it converts at the deposit's frozen rate.
  amount_cents      BIGINT      NOT NULL CHECK (amount_cents > 0),
  currency          TEXT        NOT NULL CHECK (currency IN ('EUR', 'USD', 'ISK', 'NZD')),
  refunded_on       DATE        NOT NULL,
  -- Made in Stripe (its id) or marked by a person (who).
  stripe_refund_id  TEXT        UNIQUE,
  marked_by         UUID,
  -- No longer counts: a person took back a mistake, or Stripe reported that the refund failed.
  taken_back_at     TIMESTAMPTZ,
  taken_back_by     UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT deposit_refunds_one_origin CHECK (num_nonnulls(stripe_refund_id, marked_by) = 1),
  CONSTRAINT deposit_refunds_person_takes_back_own CHECK (
    (taken_back_by IS NULL OR taken_back_at IS NOT NULL)
    AND (marked_by IS NULL OR taken_back_at IS NULL OR taken_back_by IS NOT NULL)
    AND (stripe_refund_id IS NULL OR taken_back_by IS NULL))
);
CREATE INDEX deposit_refunds_inquiry_id_idx ON public.deposit_refunds (inquiry_id);
COMMENT ON TABLE public.deposit_refunds IS
  'Refunds of a paid deposit (FA-A.40), made in Stripe or marked by the owner. A row with taken_back_at does not count. Written by record_stripe_refund, mark_refund and take_back_refund only. Service role only.';

-- Holds for every caller: a counting refund needs a paid deposit in the same currency, is not dated before
-- the payment or in the future, and all of them together never exceed the deposit. The lock on the inquiry
-- makes parallel refunds wait for each other.
CREATE FUNCTION public.deposit_refunds_fit_deposit() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inquiry public.inquiries;
  v_before  BIGINT;
BEGIN
  SELECT * INTO v_inquiry FROM public.inquiries WHERE id = NEW.inquiry_id FOR UPDATE;
  IF v_inquiry.deposit_paid_at IS NULL OR v_inquiry.deposit_amount_cents IS NULL THEN
    RAISE EXCEPTION 'there is no paid deposit to refund' USING ERRCODE = '55000';
  END IF;
  IF upper(btrim(v_inquiry.deposit_currency)) IS DISTINCT FROM NEW.currency THEN
    RAISE EXCEPTION 'the refund is not in the currency of the deposit' USING ERRCODE = '23514';
  END IF;
  IF NEW.refunded_on < (v_inquiry.deposit_paid_at AT TIME ZONE 'Europe/Warsaw')::date
    OR NEW.refunded_on > (now() AT TIME ZONE 'Europe/Warsaw')::date THEN
    RAISE EXCEPTION 'the refund is dated before the payment or in the future' USING ERRCODE = '22008';
  END IF;
  SELECT coalesce(sum(amount_cents), 0) INTO v_before
    FROM public.deposit_refunds
   WHERE inquiry_id = NEW.inquiry_id AND taken_back_at IS NULL AND id <> NEW.id;
  IF v_before + NEW.amount_cents > v_inquiry.deposit_amount_cents THEN
    RAISE EXCEPTION 'the refund is larger than what is left of the deposit' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER deposit_refunds_fit_deposit BEFORE INSERT OR UPDATE ON public.deposit_refunds
  FOR EACH ROW WHEN (NEW.taken_back_at IS NULL) EXECUTE FUNCTION public.deposit_refunds_fit_deposit();

-- A refund made outside Stripe, marked by the owner, in the currency of the deposit.
CREATE FUNCTION public.mark_refund(p_inquiry_id UUID, p_actor UUID, p_amount_cents BIGINT, p_refunded_on DATE)
RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_refund public.deposit_refunds;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.deposit_refunds (inquiry_id, amount_cents, currency, refunded_on, marked_by)
  SELECT p_inquiry_id, p_amount_cents, upper(btrim(deposit_currency)), p_refunded_on, p_actor
    FROM public.inquiries WHERE id = p_inquiry_id AND deposit_paid_at IS NOT NULL
  RETURNING * INTO v_refund;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'there is no paid deposit to refund' USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, payload)
  VALUES (p_inquiry_id, 'payment.refunded', 'admin', p_actor::text, 'app', 'app', jsonb_build_object(
    'refund_id', v_refund.id, 'amount_cents', p_amount_cents, 'currency', v_refund.currency, 'refunded_on', p_refunded_on));
  RETURN v_refund.id;
END $$;

-- Takes back a refund marked by hand, once. One made in Stripe: 55000.
CREATE FUNCTION public.take_back_refund(p_refund_id UUID, p_actor UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_refund public.deposit_refunds;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_refund FROM public.deposit_refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'refund not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_refund.marked_by IS NULL THEN
    RAISE EXCEPTION 'a refund made in Stripe cannot be taken back here' USING ERRCODE = '55000';
  END IF;
  IF v_refund.taken_back_at IS NOT NULL THEN
    RAISE EXCEPTION 'this refund is already taken back' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.deposit_refunds SET taken_back_at = now(), taken_back_by = p_actor WHERE id = p_refund_id;
  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, actor_id, source, channel, payload)
  VALUES (v_refund.inquiry_id, 'payment.refund_taken_back', 'admin', p_actor::text, 'app', 'app', jsonb_build_object(
    'refund_id', v_refund.id, 'amount_cents', v_refund.amount_cents, 'currency', v_refund.currency, 'refunded_on', v_refund.refunded_on));
END $$;

-- What Stripe says about one refund now; safe to repeat, in parallel and in any order.
--   recorded:         a new refund, with its event
--   failed:           it did not go through and no longer counts. One never seen before is kept as failed,
--                     so a late, older report cannot record it
--   unchanged:        nothing new
--   not_this_payment: the inquiry's deposit is not the payment of this session; nothing changes
-- The deposit not recorded yet: 55000, to be tried again.
CREATE FUNCTION public.record_stripe_refund(
  p_inquiry_id UUID, p_stripe_session_id TEXT, p_stripe_refund_id TEXT, p_amount_cents BIGINT, p_currency TEXT,
  p_refunded_at TIMESTAMPTZ, p_failed BOOLEAN, p_source TEXT
) RETURNS TEXT
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inquiry public.inquiries;
  v_refund  public.deposit_refunds;
  v_day     DATE := (p_refunded_at AT TIME ZONE 'Europe/Warsaw')::date;
BEGIN
  SELECT * INTO v_inquiry FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_this_payment'; END IF;
  IF v_inquiry.deposit_paid_at IS NULL THEN
    RAISE EXCEPTION 'the deposit is not recorded yet' USING ERRCODE = '55000';
  END IF;
  IF p_stripe_session_id IS NULL OR v_inquiry.deposit_stripe_session_id IS DISTINCT FROM p_stripe_session_id THEN
    RETURN 'not_this_payment';
  END IF;

  SELECT * INTO v_refund FROM public.deposit_refunds WHERE stripe_refund_id = p_stripe_refund_id;
  IF FOUND AND (v_refund.taken_back_at IS NOT NULL OR NOT p_failed) THEN RETURN 'unchanged'; END IF;
  IF FOUND THEN
    UPDATE public.deposit_refunds SET taken_back_at = now() WHERE id = v_refund.id;
  ELSE
    INSERT INTO public.deposit_refunds (inquiry_id, amount_cents, currency, refunded_on, stripe_refund_id, taken_back_at)
    VALUES (p_inquiry_id, p_amount_cents, upper(p_currency), v_day, p_stripe_refund_id, CASE WHEN p_failed THEN now() END)
    RETURNING * INTO v_refund;
  END IF;

  INSERT INTO public.inquiry_events (inquiry_id, type, actor_kind, source, channel, payload, occurred_at)
  VALUES (p_inquiry_id, CASE WHEN p_failed THEN 'payment.refund_failed' ELSE 'payment.refunded' END, 'system', p_source, 'stripe',
    jsonb_build_object('refund_id', v_refund.id, 'amount_cents', v_refund.amount_cents, 'currency', v_refund.currency,
                       'refunded_on', v_refund.refunded_on, 'stripe_refund_id', p_stripe_refund_id),
    CASE WHEN p_failed THEN now() ELSE p_refunded_at END);
  RETURN CASE WHEN p_failed THEN 'failed' ELSE 'recorded' END;
END $$;

-- ────────────────────────────────────────────────────────
-- 4. What Stripe charges us
-- ────────────────────────────────────────────────────────
-- No event: a fee is our cost, not a change of the inquiry, and the History tab is read by the whole team.
CREATE TABLE public.stripe_fees (
  -- The balance transaction that took the fee, so the same fee is never saved twice.
  balance_transaction_id TEXT        PRIMARY KEY,
  -- NULL: the fee of a payout to our bank account, not of a client's payment.
  inquiry_id             UUID        UNIQUE REFERENCES public.inquiries(id) ON DELETE CASCADE,
  -- In the currency of the Stripe balance. Stripe gives a fee back as a negative one.
  fee_cents              BIGINT      NOT NULL,
  currency               TEXT        NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  charged_at             TIMESTAMPTZ NOT NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.stripe_fees IS
  'Stripe''s fees (FA-A.40): one per deposit paid through Stripe, and one per payout to our bank account (inquiry_id NULL). Owner''s numbers: never shown to staff. Service role only.';

-- True: saved now. False: saved before, or the inquiry's deposit is not the payment of this session. The
-- deposit not recorded yet: 55000, to be tried again.
CREATE FUNCTION public.record_payment_fee(
  p_inquiry_id UUID, p_stripe_session_id TEXT, p_balance_transaction_id TEXT, p_fee_cents BIGINT, p_currency TEXT, p_charged_at TIMESTAMPTZ
) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inquiry public.inquiries;
BEGIN
  SELECT * INTO v_inquiry FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF v_inquiry.deposit_paid_at IS NULL THEN
    RAISE EXCEPTION 'the deposit is not recorded yet' USING ERRCODE = '55000';
  END IF;
  IF p_stripe_session_id IS NULL OR v_inquiry.deposit_stripe_session_id IS DISTINCT FROM p_stripe_session_id THEN
    RETURN false;
  END IF;
  INSERT INTO public.stripe_fees (balance_transaction_id, inquiry_id, fee_cents, currency, charged_at)
  VALUES (p_balance_transaction_id, p_inquiry_id, p_fee_cents, upper(p_currency), p_charged_at)
  ON CONFLICT DO NOTHING;
  RETURN FOUND;
END $$;

-- ────────────────────────────────────────────────────────
-- 5. Access: the service role only, and no more than it needs
-- ────────────────────────────────────────────────────────
DO $$
DECLARE
  t TEXT;
  f regprocedure;
BEGIN
  FOREACH t IN ARRAY ARRAY['yearly_goals', 'daily_rates', 'ad_campaign_countries', 'deposit_refunds', 'stripe_fees'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);
    EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO service_role', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
                   'service_role full access on ' || t, t);
  END LOOP;
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('fixed_costs_set_last_month', 'add_fixed_fee', 'change_fixed_fee', 'add_one_off_cost',
                        'deposit_refunds_fit_deposit', 'mark_refund', 'take_back_refund', 'record_stripe_refund', 'record_payment_fee')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
-- Rates and Stripe's fees are only ever added. A refund is only ever taken back.
GRANT UPDATE ON TABLE public.yearly_goals TO service_role;
GRANT UPDATE, DELETE ON TABLE public.ad_campaign_countries TO service_role;
GRANT UPDATE (taken_back_at, taken_back_by) ON TABLE public.deposit_refunds TO service_role;
