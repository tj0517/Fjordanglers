-- FA-7.20 — the season page at /2027 and its two sign-ups.
--
-- Why: the page is the one link in the Christmas e-mails. Its texts are edited in the panel, and a
-- sign-up needs a place to be kept together with the consent the person gave.
--
-- What:
--   1. site_pages — a page of the site's own that sits under no country hub. One row: /2027, hidden.
--   2. newsletter_signups — who asked for the news, through which form, under which consent text, and
--      when they confirmed the address (double opt-in).
--   3. Both are read and written by the server only. The public reads the texts of a visible page.
--
-- Additive: no deployed code reads either table. The page stays a 404 until it is switched on in the panel.

-- ────────────────────────────────────────────────────────
-- 1. site_pages
-- ────────────────────────────────────────────────────────
CREATE TABLE public.site_pages (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug       TEXT        NOT NULL UNIQUE,
  visible    BOOLEAN     NOT NULL DEFAULT false,
  texts      JSONB       NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT site_pages_slug_format CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60),
  CONSTRAINT site_pages_texts_object CHECK (jsonb_typeof(texts) = 'object')
);

COMMENT ON TABLE public.site_pages IS
  'Pages of the site that belong to no country hub (FA-7.20): today /2027. The layout is in code, every text is in texts (a flat object of strings, keys in packages/db/src/shared/season-page/texts.ts), edited in the panel. visible = false: the address is a 404. Every change is in audit_log.';
COMMENT ON COLUMN public.site_pages.updated_by IS
  'Who changed the page last. NULL: the row is as a migration wrote it.';

ALTER TABLE public.site_pages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_pages FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, slug, visible, texts) ON public.site_pages TO anon, authenticated;

CREATE POLICY "public reads visible site_pages"
  ON public.site_pages FOR SELECT TO anon, authenticated
  USING (visible);

-- SECURITY DEFINER: audit_log has no policy for any API role.
CREATE FUNCTION public.site_pages_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (NEW.visible, NEW.texts) IS DISTINCT FROM (OLD.visible, OLD.texts) THEN
    INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
    VALUES ('site_pages', 'UPDATE', NEW.id,
            jsonb_build_object('visible', OLD.visible, 'texts', OLD.texts),
            jsonb_build_object('visible', NEW.visible, 'texts', NEW.texts),
            NEW.updated_by);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER site_pages_audit
  AFTER UPDATE ON public.site_pages
  FOR EACH ROW EXECUTE FUNCTION public.site_pages_audit();

REVOKE ALL ON FUNCTION public.site_pages_audit() FROM PUBLIC, anon, authenticated;

-- ────────────────────────────────────────────────────────
-- 2. newsletter_signups
-- ────────────────────────────────────────────────────────
CREATE TABLE public.newsletter_signups (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email            TEXT        NOT NULL,
  list             TEXT        NOT NULL,
  consent_text     TEXT        NOT NULL,
  source_path      TEXT        NOT NULL,
  requested_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  token_hash       TEXT        NOT NULL UNIQUE,
  token_expires_at TIMESTAMPTZ NOT NULL,
  confirmed_at     TIMESTAMPTZ,
  CONSTRAINT newsletter_signups_email_list_key UNIQUE (email, list),
  CONSTRAINT newsletter_signups_email_lower CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  CONSTRAINT newsletter_signups_list_valid CHECK (list IN ('news', 'season_one_crew')),
  CONSTRAINT newsletter_signups_consent_not_empty CHECK (char_length(consent_text) BETWEEN 1 AND 1000),
  CONSTRAINT newsletter_signups_token_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

COMMENT ON TABLE public.newsletter_signups IS
  'Who asked for FjordAnglers news by e-mail (FA-7.20). Only a row with confirmed_at may be written to: the person opened the link in our mail and pressed the button. Whether a season_one_crew row really has a season one booking is checked in the panel, never told to the visitor.';
COMMENT ON COLUMN public.newsletter_signups.list IS
  'Which form: news (the ticket) or season_one_crew (the 10% block for people who booked in 2026).';
COMMENT ON COLUMN public.newsletter_signups.consent_text IS
  'The words next to the button when the person signed up, copied from the page by the server.';
COMMENT ON COLUMN public.newsletter_signups.token_hash IS
  'SHA-256 of the token in the confirmation link. The token itself is only in the mail.';

ALTER TABLE public.newsletter_signups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.newsletter_signups FROM PUBLIC, anon, authenticated;
-- The panel roles may read everything but the token.
GRANT SELECT (id, email, list, consent_text, source_path, requested_at, confirmed_at)
  ON public.newsletter_signups TO authenticated;

CREATE POLICY "panel roles read newsletter_signups"
  ON public.newsletter_signups FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role IN ('admin', 'staff')
    )
  );

-- ────────────────────────────────────────────────────────
-- 3. The page, hidden
-- ────────────────────────────────────────────────────────
INSERT INTO public.site_pages (slug, visible, texts) VALUES ('2027', false, $t${
  "heroTitle": "Season\ntwo.",
  "heroText": "Our first season is a wrap. Here is our plan for 2027, and how to hear about it first.",
  "heroButton": "Get the 2027 news",
  "oneHeading": "You made season one happen",
  "oneText": "We started FjordAnglers with one idea: you should talk to the guide who takes you out. In our first season you trusted us with your trips. Thank you.",
  "stat1Number": "103",
  "stat1Label": "anglers",
  "stat2Number": "52",
  "stat2Label": "trips booked",
  "stat3Number": "6",
  "stat3Label": "countries",
  "crewAmount": "10%",
  "crewAmountLabel": "off your next trip",
  "crewHeading": "For the season one crew",
  "crewText": "Fished with us in our first season, or have a trip booked from it? Sign up with the email you booked with and take 10% off one 2027 trip.",
  "crewEmailLabel": "The email you booked with",
  "crewButton": "Get my 10%",
  "crewConsent": "Book by March 31, 2027. One trip per booking, not combined with other offers. By signing up you also agree to get FjordAnglers news by email. Unsubscribe anytime.",
  "crewDone": "Open the link we sent you and confirm. We match your email with your season one booking on our side. No email in a few minutes? Look in spam.",
  "crewLastDay": "2027-03-31",
  "planHeading": "Next,\nthe world.",
  "planText": "Season one took us to six countries. In 2027 we plan to open new waters around the world. We are not naming them yet. Want to know first? Leave your email.",
  "planLink": "Tell me first",
  "monthsHeading": "Pick your month",
  "monthsText": "Somewhere we guide is always at its best. Follow the line through the year.",
  "monthsLink": "See trips",
  "january": "Chinook salmon | Patagonia, from mid-January\nBrown trout | New Zealand\nBrook trout | Patagonia",
  "february": "Brown trout | New Zealand, Patagonia\nChinook salmon | Patagonia, early February only\nBrook trout | Patagonia",
  "march": "Brown trout | New Zealand, Patagonia\nSea trout | Patagonia, from mid-March\nBrook trout | Patagonia",
  "april": "Sea trout | Iceland; Patagonia until April 14\nBrown trout | Iceland, New Zealand",
  "may": "Brown trout | Iceland\nSea trout | Iceland\nRainbow trout | New Zealand",
  "june": "Rainbow trout | New Zealand\nBrown trout | Iceland",
  "july": "Atlantic salmon | Iceland, from mid-July\nArctic char | Iceland\nRainbow trout | New Zealand",
  "august": "Atlantic salmon | Iceland\nArctic char | Iceland\nRainbow trout | New Zealand",
  "september": "Sea trout | Iceland\nBrown trout | Iceland",
  "october": "Sea trout | Patagonia, from October 16",
  "november": "Sea trout | Patagonia, until late November",
  "december": "Brown trout | New Zealand, Patagonia\nBrook trout | Patagonia",
  "newHeading": "New locations",
  "newText": "We are still working on these",
  "newLink": "Get the news",
  "newMonths": "4,5,6,7,8,9,10",
  "signHeading": "Be on the list for season two",
  "signText": "New trips, open dates and reports from the water, from Tymon and Krzychu. We write when there is something worth reading.",
  "signEmailLabel": "Your email",
  "signButton": "Send me the news",
  "signConsent": "By signing up you agree to get FjordAnglers news by email: 2027 trips, open dates and reports from the water. Unsubscribe anytime.",
  "signDone": "Open the link we sent you and confirm. If it is not there in a few minutes, look in spam.",
  "ticketNumber": "2027",
  "ticketText": "Season two\nAdmit one angler",
  "signatureName": "Tymon & Krzychu",
  "signatureRole": "Co-founders, FjordAnglers",
  "askText": "Already know where you want to fish?",
  "askLink": "See our trips",
  "mailSubject": "Confirm your email for the FjordAnglers news",
  "mailHeading": "One click and you are on the list.",
  "mailText": "You asked for FjordAnglers news at this address. Confirm it and we will write when there is something worth reading.",
  "mailButton": "Confirm my email",
  "mailNote": "The link works for 7 days. If this was not you, ignore this email and nothing happens.",
  "confirmHeading": "Is this you?",
  "confirmText": "Press the button and you are on the list.",
  "confirmButton": "Yes, sign me up",
  "confirmedHeading": "You are on the list",
  "confirmedText": "Thank you. If you signed up as season one crew, reply to any email from Tymon when you are ready to book.",
  "expiredHeading": "This link no longer works",
  "expiredText": "Sign up again and we will send you a new one.",
  "metaTitle": "Season two: our 2027 plans",
  "metaDescription": "What FjordAnglers plans for 2027, which month to fish where, and how to hear about new waters first."
}$t$::jsonb);
