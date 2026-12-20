-- FA-7.19 — email_templates: the texts of the three e-mails a client gets from the system.
--
-- Why: the subject, heading, paragraphs, steps and button label of these mails are written into the
-- React templates, so a word changes only with a deploy. They move to rows the new panel edits
-- ("Emails"); the layout stays in code. A missing or unreadable row never stops a mail: the sender
-- then uses the same texts kept in code.
--
-- What:
--   1. email_templates — one row per mail, under a key the code knows.
--   2. Who reads and writes: the panel roles (profiles.role admin or staff), and of a row only its
--      texts. The key, updated_at and updated_by are not theirs to set: a trigger stamps them.
--   3. Every change of a text writes one audit_log row in the same transaction.
--   4. Seed: the three mails. "Inquiry received" carries the copy agreed on 2026-12-20, with the
--      country as a variable; the two deposit mails say what today's templates say.
--
-- Additive: no deployed code reads the table (read on production 2026-12-20: it does not exist).

-- ────────────────────────────────────────────────────────
-- 1. The table
-- ────────────────────────────────────────────────────────
CREATE TABLE public.email_templates (
  key        TEXT        PRIMARY KEY,
  subject    TEXT        NOT NULL,
  preheader  TEXT        NOT NULL DEFAULT '',
  eyebrow    TEXT        NOT NULL DEFAULT '',
  heading    TEXT        NOT NULL,
  body       TEXT        NOT NULL,
  steps      JSONB,
  cta_label  TEXT,
  signature  TEXT        NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT email_templates_key_shape
    CHECK (key ~ '^[a-z][a-z0-9_]{2,62}$'),
  -- A subject becomes a mail header: one line, always.
  CONSTRAINT email_templates_subject_one_line
    CHECK (subject !~ '[\r\n]' AND char_length(subject) BETWEEN 1 AND 200),
  CONSTRAINT email_templates_preheader_one_line
    CHECK (preheader !~ '[\r\n]' AND char_length(preheader) <= 300),
  CONSTRAINT email_templates_eyebrow_one_line
    CHECK (eyebrow !~ '[\r\n]' AND char_length(eyebrow) <= 80),
  CONSTRAINT email_templates_heading_one_line
    CHECK (heading !~ '[\r\n]' AND char_length(heading) BETWEEN 1 AND 200),
  CONSTRAINT email_templates_body_size
    CHECK (char_length(body) BETWEEN 1 AND 6000),
  CONSTRAINT email_templates_steps_object
    CHECK (steps IS NULL OR jsonb_typeof(steps) = 'object'),
  CONSTRAINT email_templates_cta_label_one_line
    CHECK (cta_label IS NULL OR (cta_label !~ '[\r\n]' AND char_length(cta_label) BETWEEN 1 AND 80)),
  CONSTRAINT email_templates_signature_size
    CHECK (char_length(signature) <= 200)
);

COMMENT ON TABLE public.email_templates IS
  'Texts of the e-mails a client gets from the system (FA-7.19), edited in the new panel ("Emails"). One row per mail; the layout is in code (apps/web/src/emails). Texts are plain text, never HTML, and may hold the variables {firstName} {tripTitle} {replyBy} {guideName} {dates} {ref} {country} — the list and the check live in code. A missing row is not an error: the sender falls back to the texts in code. Every change is in audit_log (table_name email_templates, the key inside old_data/new_data).';
COMMENT ON COLUMN public.email_templates.key IS
  'Which mail, as the code names it: inquiry_received_angler, deposit_link_angler, deposit_confirmed_angler.';
COMMENT ON COLUMN public.email_templates.subject IS
  'Subject line. For a mail that is sent as a reply in a running conversation (the deposit link) it is used only when that mail is the first one to the client.';
COMMENT ON COLUMN public.email_templates.preheader IS
  'The line a mailbox shows next to the subject.';
COMMENT ON COLUMN public.email_templates.eyebrow IS
  'The small label above the heading.';
COMMENT ON COLUMN public.email_templates.body IS
  'Paragraphs, separated by an empty line. A line holding only --- splits the text shown above the card from the text shown at the end of the mail.';
COMMENT ON COLUMN public.email_templates.steps IS
  'The dark "what happens next" block: {"eyebrow": text, "title": text, "items": [{"title": text, "text": text}]}. NULL: the mail has no such block.';
COMMENT ON COLUMN public.email_templates.cta_label IS
  'Label of the one main button. NULL: the mail has no button.';
COMMENT ON COLUMN public.email_templates.signature IS
  'Sign-off under the mail: the first line is the name, the rest the line below it.';
COMMENT ON COLUMN public.email_templates.updated_by IS
  'Who changed the texts last. NULL: the row is as a migration wrote it.';

-- ────────────────────────────────────────────────────────
-- 2. Access: the panel roles, the texts only
-- ────────────────────────────────────────────────────────
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.email_templates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.email_templates TO authenticated;
-- No INSERT and no DELETE: which mails exist is decided in code. No UPDATE of key, updated_at, updated_by.
GRANT UPDATE (subject, preheader, eyebrow, heading, body, steps, cta_label, signature)
  ON public.email_templates TO authenticated;

CREATE POLICY "panel roles read email_templates"
  ON public.email_templates FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role IN ('admin', 'staff')
    )
  );

CREATE POLICY "panel roles update email_templates"
  ON public.email_templates FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role IN ('admin', 'staff')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid()) AND p.role IN ('admin', 'staff')
    )
  );

-- ────────────────────────────────────────────────────────
-- 3. The stamp and the audit row
-- ────────────────────────────────────────────────────────
CREATE FUNCTION public.email_templates_stamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.key IS DISTINCT FROM OLD.key THEN
    RAISE EXCEPTION 'email_templates: the key of a template cannot change' USING ERRCODE = '23514';
  END IF;

  -- No text changed: the row stays exactly as it was, with its old stamp.
  IF (NEW.subject, NEW.preheader, NEW.eyebrow, NEW.heading, NEW.body, NEW.steps, NEW.cta_label, NEW.signature)
     IS NOT DISTINCT FROM
     (OLD.subject, OLD.preheader, OLD.eyebrow, OLD.heading, OLD.body, OLD.steps, OLD.cta_label, OLD.signature) THEN
    RETURN OLD;
  END IF;

  NEW.updated_at := now();
  -- A signed-in panel user is recorded as themselves. The service role has no user of its own: the
  -- server action passes the id it has checked.
  IF (SELECT auth.uid()) IS NOT NULL THEN
    NEW.updated_by := (SELECT auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER email_templates_stamp
  BEFORE UPDATE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.email_templates_stamp();

-- audit_log.record_id is a uuid and a template's key is text, so record_id stays NULL and the key is
-- the first field of old_data and new_data; after it come only the texts that changed.
-- SECURITY DEFINER: the panel roles have no way into audit_log (RLS on, no policy).
CREATE FUNCTION public.email_templates_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_before jsonb := to_jsonb(OLD);
  v_after  jsonb := to_jsonb(NEW);
  v_old    jsonb := '{}'::jsonb;
  v_new    jsonb := '{}'::jsonb;
  v_col    text;
BEGIN
  FOREACH v_col IN ARRAY ARRAY['subject', 'preheader', 'eyebrow', 'heading', 'body', 'steps', 'cta_label', 'signature'] LOOP
    IF v_before -> v_col IS DISTINCT FROM v_after -> v_col THEN
      v_old := v_old || jsonb_build_object(v_col, v_before -> v_col);
      v_new := v_new || jsonb_build_object(v_col, v_after -> v_col);
    END IF;
  END LOOP;

  IF v_new <> '{}'::jsonb THEN
    INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
    VALUES ('email_templates', 'UPDATE', NULL,
            jsonb_build_object('key', OLD.key) || v_old,
            jsonb_build_object('key', NEW.key) || v_new,
            NEW.updated_by);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER email_templates_audit
  AFTER UPDATE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.email_templates_audit();

REVOKE ALL ON FUNCTION public.email_templates_stamp() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_templates_audit() FROM PUBLIC, anon, authenticated;

-- ────────────────────────────────────────────────────────
-- 4. The three mails
-- ────────────────────────────────────────────────────────
INSERT INTO public.email_templates (key, subject, preheader, eyebrow, heading, body, steps, cta_label, signature)
VALUES
  (
    'inquiry_received_angler',
    '{country}, {dates}: your inquiry is with us',
    $t$You'll hear back from me with availability and a price by {replyBy}.$t$,
    'Inquiry received',
    'Thanks, {firstName}. Your {country} trip is in good hands.',
    $t$I've passed your request to our guides in {country}. You'll hear back from me with availability and a price by {replyBy}.
---
Anything you'd like the guide to know, like a species you're after or how much walking suits you? Just reply to this email.$t$,
    jsonb_build_object(
      'eyebrow', 'How it works',
      'title', 'What happens next',
      'items', jsonb_build_array(
        jsonb_build_object('title', 'We check with the guide.',
                           'text', $t$Dates, waters and what's fishing best when you want to come.$t$),
        jsonb_build_object('title', 'You get a plan and a price.',
                           'text', $t$Written by me, with the guide's name and the days laid out.$t$),
        jsonb_build_object('title', 'You decide.',
                           'text', 'A deposit holds your dates. Nothing to pay until then.')
      )
    ),
    NULL,
    E'Tymon\nFjordAnglers'
  ),
  (
    'deposit_link_angler',
    'Secure your booking for {tripTitle}',
    'Availability is confirmed. Pay the deposit to secure your booking.',
    'Availability confirmed',
    'Secure your booking, {firstName}.',
    $t$Great news: we've confirmed availability for {tripTitle}. To secure your booking, please pay the Booking & Curation Fee with the button below.

The remaining balance is paid directly to the guide on or before the trip date. FjordAnglers retains the deposit as a Booking & Curation Fee.
---
This link expires after 24 hours. If you have any questions, just reply to this email.$t$,
    NULL,
    'Pay the deposit',
    E'Tymon\nFjordAnglers'
  ),
  (
    'deposit_confirmed_angler',
    'Booking confirmed — {tripTitle}',
    'Your deposit has been received and your booking is confirmed.',
    'Deposit received',
    'Your booking is confirmed, {firstName}.',
    $t$Your deposit has been received and your booking for {tripTitle} is now confirmed. We're looking forward to your trip.
---
Questions? Just reply to this email and we'll help.$t$,
    jsonb_build_object(
      'eyebrow', 'Before your trip',
      'title', 'What happens next',
      'items', jsonb_build_array(
        jsonb_build_object('title', 'Full trip details.',
                           'text', $t$We'll be in touch with the plan for your days.$t$),
        jsonb_build_object('title', $t$Your guide's contact.$t$,
                           'text', $t$You'll get the guide's contact information from us.$t$),
        jsonb_build_object('title', 'The remaining balance.',
                           'text', $t$We'll send instructions for paying it. The balance is paid directly to the guide, not through FjordAnglers.$t$)
      )
    ),
    NULL,
    E'Tymon\nFjordAnglers'
  );
