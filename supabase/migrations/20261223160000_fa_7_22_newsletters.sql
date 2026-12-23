-- FA-7.22 — newsletters written and sent from the new panel.
--
-- Why: the news to confirmed sign-ups (newsletter_signups, FA-7.20) is written by hand in Resend. The
-- panel gets a section where a founder builds it from a blog post, tests it and sends it.
--
-- What:
--   1. newsletters — one row per newsletter: what is in it, where it is on its way (status), and the
--      exact HTML and text that went out.
--   2. A guard: only a draft can be changed or removed, the status moves along fixed steps, and
--      nothing is scheduled or sent unless exactly this content went out as a test first.
--   3. Who: admin and staff read, only the server writes. Every status change is in audit_log.
--   4. newsletter-images — the public bucket for the pictures in the mails.
--   5. The texts of the footer, edited in the panel: a row of site_pages, never visible as a page.
--
-- Additive: no deployed code reads any of it (read on production 2026-12-23: neither exists).

-- ────────────────────────────────────────────────────────
-- 1. The table
-- ────────────────────────────────────────────────────────

-- What a test proves: this subject, inbox line, HTML and text, to the letter. The server computes the same.
CREATE FUNCTION public.newsletter_content_hash(p_subject TEXT, p_inbox_text TEXT, p_html TEXT, p_body_text TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT encode(sha256(convert_to(p_subject || E'\n' || p_inbox_text || E'\n' || p_html || E'\n' || p_body_text, 'UTF8')), 'hex')
$$;

CREATE TABLE public.newsletters (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  status                TEXT        NOT NULL DEFAULT 'draft',
  subject               TEXT        NOT NULL DEFAULT '',
  inbox_text            TEXT        NOT NULL DEFAULT '',
  content               JSONB       NOT NULL,
  signature             TEXT        NOT NULL DEFAULT 'krzychu',
  html                  TEXT,
  body_text             TEXT,
  tested_hash           TEXT,
  tested_at             TIMESTAMPTZ,
  scheduled_at          TIMESTAMPTZ,
  sending_at            TIMESTAMPTZ,
  campaign_requested_at TIMESTAMPTZ,
  sent_at               TIMESTAMPTZ,
  recipient_count       INTEGER,
  resend_broadcast_id   TEXT        UNIQUE,
  failure               TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by            UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by            UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  sent_by               UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT newsletters_status_valid CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'failed')),
  -- Both become parts of a mail header or of one line in a mailbox.
  CONSTRAINT newsletters_subject_one_line CHECK (subject !~ '[\r\n]' AND char_length(subject) <= 200),
  CONSTRAINT newsletters_inbox_text_one_line CHECK (inbox_text !~ '[\r\n]' AND char_length(inbox_text) <= 300),
  CONSTRAINT newsletters_content_object CHECK (jsonb_typeof(content) = 'object' AND octet_length(content::text) <= 200000),
  CONSTRAINT newsletters_signature_valid CHECK (signature IN ('krzychu', 'tymon', 'both')),
  -- Past the draft there is a mail, it can be unsubscribed from, and it is the one that was tested.
  CONSTRAINT newsletters_tested_as_sent CHECK (
    status = 'draft'
    OR coalesce(
      btrim(subject) <> ''
      AND position('{{{RESEND_UNSUBSCRIBE_URL}}}' IN html) > 0
      AND position('{{{RESEND_UNSUBSCRIBE_URL}}}' IN body_text) > 0
      AND tested_hash = public.newsletter_content_hash(subject, inbox_text, html, body_text),
      false)
  ),
  CONSTRAINT newsletters_draft_has_no_journey CHECK (
    status <> 'draft'
    OR (scheduled_at IS NULL AND sending_at IS NULL AND campaign_requested_at IS NULL AND sent_at IS NULL
        AND recipient_count IS NULL AND resend_broadcast_id IS NULL AND sent_by IS NULL)
  ),
  CONSTRAINT newsletters_scheduled_has_time CHECK (status <> 'scheduled' OR scheduled_at IS NOT NULL),
  CONSTRAINT newsletters_sending_has_time CHECK (status <> 'sending' OR sending_at IS NOT NULL),
  CONSTRAINT newsletters_sent_is_complete CHECK (
    status <> 'sent'
    OR coalesce(sent_at IS NOT NULL AND campaign_requested_at IS NOT NULL AND resend_broadcast_id <> '' AND recipient_count > 0, false)
  ),
  CONSTRAINT newsletters_failed_says_why CHECK (status <> 'failed' OR coalesce(btrim(failure) <> '', false))
);
-- What the cron looks for every few minutes.
CREATE INDEX newsletters_waiting ON public.newsletters (status, scheduled_at) WHERE status IN ('scheduled', 'sending');

COMMENT ON TABLE public.newsletters IS
  'Newsletters written in the new panel (FA-7.22). draft -> scheduled or sending -> sent or failed. Only a draft can be edited or removed; a sent one keeps the exact HTML and text that went out. Written by the server only; status changes are in audit_log.';
COMMENT ON COLUMN public.newsletters.content IS
  'What the panel edits: {hero, blocks}. The shape is checked in code (packages/db/src/shared/newsletter/content.ts); every text is plain text, never HTML.';
COMMENT ON COLUMN public.newsletters.signature IS
  'Who signs the mail: krzychu, tymon or both. The sender is the same for all three.';
COMMENT ON COLUMN public.newsletters.html IS
  'The mail as it goes out, set when it is scheduled or sent. {{{RESEND_UNSUBSCRIBE_URL}}} is filled by Resend for each recipient.';
COMMENT ON COLUMN public.newsletters.tested_hash IS
  'newsletter_content_hash() of the mail last sent as a test. Any change of the content makes it differ, and the row can then be neither scheduled nor sent.';
COMMENT ON COLUMN public.newsletters.campaign_requested_at IS
  'Set just before Resend is asked to create the campaign. From then on the mail may have gone out, so the row can never become a draft again.';
COMMENT ON COLUMN public.newsletters.sent_by IS
  'Who pressed Send, or Schedule for a newsletter sent later by the cron.';

-- ────────────────────────────────────────────────────────
-- 2. The guard
-- ────────────────────────────────────────────────────────
CREATE FUNCTION public.newsletters_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'newsletters: a newsletter starts as a draft' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'newsletters: a % newsletter cannot be removed', OLD.status USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;

  IF (NEW.id, NEW.created_at) IS DISTINCT FROM (OLD.id, OLD.created_at) THEN
    RAISE EXCEPTION 'newsletters: id and created_at cannot change' USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft', 'scheduled', 'sending') THEN
      RAISE EXCEPTION 'newsletters: a draft cannot become %', NEW.status USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- Past the draft the content is closed. An account that is deleted may still leave the row (SET NULL).
  IF (NEW.subject, NEW.inbox_text, NEW.content, NEW.signature, NEW.html, NEW.body_text, NEW.tested_hash, NEW.tested_at)
     IS DISTINCT FROM
     (OLD.subject, OLD.inbox_text, OLD.content, OLD.signature, OLD.html, OLD.body_text, OLD.tested_hash, OLD.tested_at) THEN
    RAISE EXCEPTION 'newsletters: a % newsletter cannot be edited', OLD.status USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'sent' OR (OLD.status = 'failed' AND NEW.status = 'failed') THEN
    IF (to_jsonb(NEW) - ARRAY['created_by', 'updated_by', 'sent_by']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['created_by', 'updated_by', 'sent_by'])
       OR coalesce(NEW.created_by <> OLD.created_by OR NEW.updated_by <> OLD.updated_by OR NEW.sent_by <> OLD.sent_by, false)
       OR (OLD.created_by IS NULL AND NEW.created_by IS NOT NULL)
       OR (OLD.updated_by IS NULL AND NEW.updated_by IS NOT NULL)
       OR (OLD.sent_by IS NULL AND NEW.sent_by IS NOT NULL) THEN
      RAISE EXCEPTION 'newsletters: a % newsletter cannot be changed', OLD.status USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'scheduled' AND NEW.status IN ('draft', 'sending'))
    OR (OLD.status = 'sending' AND NEW.status IN ('sent', 'failed'))
    -- Back to a draft only while Resend was never asked for a campaign.
    OR (OLD.status IN ('sending', 'failed') AND NEW.status = 'draft' AND OLD.campaign_requested_at IS NULL)
  ) THEN
    RAISE EXCEPTION 'newsletters: a % newsletter cannot become %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;

  IF OLD.campaign_requested_at IS NOT NULL AND NEW.campaign_requested_at IS DISTINCT FROM OLD.campaign_requested_at THEN
    RAISE EXCEPTION 'newsletters: the campaign was already requested' USING ERRCODE = '23514';
  END IF;
  IF NEW.status <> 'draft' AND NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at THEN
    RAISE EXCEPTION 'newsletters: cancel the newsletter to give it another time' USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER newsletters_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.newsletters
  FOR EACH ROW EXECUTE FUNCTION public.newsletters_guard();

-- ────────────────────────────────────────────────────────
-- 3. Access and the audit line
-- ────────────────────────────────────────────────────────
ALTER TABLE public.newsletters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.newsletters FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.newsletters TO authenticated;

CREATE POLICY "panel roles read newsletters"
  ON public.newsletters FOR SELECT TO authenticated
  USING (public.is_panel_staff());

-- Every status change, a new draft and a removed one. SECURITY DEFINER: audit_log has no policy for any API role.
CREATE FUNCTION public.newsletters_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    v_old := jsonb_build_object('status', OLD.status, 'subject', OLD.subject, 'scheduled_at', OLD.scheduled_at);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_new := jsonb_build_object('status', NEW.status, 'subject', NEW.subject, 'scheduled_at', NEW.scheduled_at,
                                'recipient_count', NEW.recipient_count, 'resend_broadcast_id', NEW.resend_broadcast_id, 'failure', NEW.failure);
  END IF;
  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES ('newsletters', TG_OP, coalesce(NEW.id, OLD.id), v_old, v_new,
          CASE WHEN TG_OP = 'DELETE' THEN OLD.updated_by ELSE NEW.updated_by END);
  RETURN NULL;
END;
$$;

CREATE TRIGGER newsletters_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.newsletters
  FOR EACH ROW EXECUTE FUNCTION public.newsletters_audit();

-- Removes a draft in the name of the person who asked, so the audit line has the right one. False: no such draft.
CREATE FUNCTION public.newsletter_delete_draft(p_id UUID, p_actor UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a delete needs the person who made it' USING ERRCODE = '22023';
  END IF;
  UPDATE public.newsletters SET updated_by = p_actor WHERE id = p_id AND status = 'draft';
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM public.newsletters WHERE id = p_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.newsletter_content_hash(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_content_hash(TEXT, TEXT, TEXT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.newsletters_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletters_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.newsletter_delete_draft(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_delete_draft(UUID, UUID) TO service_role;

-- ────────────────────────────────────────────────────────
-- 4. The pictures
-- ────────────────────────────────────────────────────────
-- Public: a mailbox loads them without a session. A file gets in only through a signed upload URL
-- issued after requireStaff(), or from the server itself. RESTRICTIVE, as on message-attachments: no
-- permissive policy added later can open the bucket to the browser keys.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('newsletter-images', 'newsletter-images', true, 5242880, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "newsletter-images: no browser access"
  on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id is distinct from 'newsletter-images')
  with check (bucket_id is distinct from 'newsletter-images');

-- ────────────────────────────────────────────────────────
-- 5. The texts of the footer
-- ────────────────────────────────────────────────────────
INSERT INTO public.site_pages (slug, visible, texts) VALUES ('newsletter', false, $t${
  "footerReason": "You're getting this because you signed up for FjordAnglers news.",
  "footerUnsubscribe": "Unsubscribe",
  "footerCompany": "FjordAnglers, Tymon Jezionek\nOtwarta 38b/11, 80-169 Gdańsk, Poland"
}$t$::jsonb);

COMMENT ON TABLE public.site_pages IS
  'Texts of the site that belong to no country hub, edited in the panel. 2027 (FA-7.20): a page; visible = false makes its address a 404. newsletter (FA-7.22): the footer of every newsletter, not a page, so never visible. The layout is in code, every text is in texts (a flat object of strings; keys in packages/db/src/shared/season-page/texts.ts and packages/db/src/shared/newsletter/footer.ts). Every change is in audit_log.';
