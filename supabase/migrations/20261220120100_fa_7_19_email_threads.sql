-- FA-7.19 — one mail thread per inquiry: the real Message-ID of every e-mail, automatic mails in the
-- conversation, the subject of the thread.
--
-- Why: Resend sends through Amazon SES, which replaces the Message-ID we set. messages.thread_key holds
-- the id we generated — one no mailbox has ever seen — so every In-Reply-To we send points at nothing
-- and each of our replies opens a new thread at the client. Read on production 2026-12-20: a mail
-- stored with <…@mail.fjordanglers.com> is <…@eu-west-1.amazonses.com> in Resend and in the client's
-- reply to it. The mail a client gets right after the form is not in `messages` at all, so the thread
-- has no first message to hang on.
--
-- What:
--   1. messages.email_message_id / email_in_reply_to / email_references — the three header values of
--      RFC 5322 §3.6.4 as mailboxes know them: read back from Resend after a send, and from the
--      received mail for what a client or a guide writes and for copies of what FA sends from its own
--      mailbox.
--   2. messages.automatic — a mail the system sent on an event (the "Inquiry received" mail, the
--      deposit link mail), not one a person or the agent wrote. It is shown in the conversation and it
--      starts the mail thread; no reader counts it as an answer from FA.
--   3. inquiries.email_thread_subject — the subject of the client's mail thread, set by the first
--      e-mail to the client. Every later one is "Re: " + this.
--   4. inquiry_ai_is_due skips automatic rows: a mail the system sent is nothing new to read.
--
-- Additive. Old rows keep thread_key; nothing is backfilled — the real id of an old mail is looked up
-- in Resend when a reply needs it.

-- ────────────────────────────────────────────────────────
-- 1 + 2. messages
-- ────────────────────────────────────────────────────────
ALTER TABLE public.messages
  ADD COLUMN email_message_id  TEXT,
  ADD COLUMN email_in_reply_to TEXT,
  ADD COLUMN email_references  TEXT[]  NOT NULL DEFAULT '{}',
  ADD COLUMN automatic         BOOLEAN NOT NULL DEFAULT false,
  -- One id in angle brackets, nothing else: these values go back out as mail headers.
  ADD CONSTRAINT messages_email_message_id_shape
    CHECK (email_message_id IS NULL
           OR (email_message_id ~ '^<[^<>[:space:]]+>$' AND char_length(email_message_id) <= 500)),
  ADD CONSTRAINT messages_email_in_reply_to_shape
    CHECK (email_in_reply_to IS NULL
           OR (email_in_reply_to ~ '^<[^<>[:space:]]+>$' AND char_length(email_in_reply_to) <= 500)),
  ADD CONSTRAINT messages_email_references_size
    CHECK (cardinality(email_references) <= 100),
  ADD CONSTRAINT messages_automatic_is_system_mail
    CHECK (NOT automatic OR (direction = 'outbound' AND drafted_by IS NULL));

CREATE INDEX messages_email_message_id_idx
  ON public.messages (email_message_id) WHERE email_message_id IS NOT NULL;

COMMENT ON COLUMN public.messages.email_message_id IS
  'E-mail only: the Message-ID of this mail as mailboxes know it, with its angle brackets (FA-7.19). For a mail sent through Resend it is the id Amazon SES gave it, read back after the send; NULL until it is known.';
COMMENT ON COLUMN public.messages.email_in_reply_to IS
  'E-mail only: the In-Reply-To of this mail — the Message-ID it answers.';
COMMENT ON COLUMN public.messages.email_references IS
  'E-mail only: the References of this mail, oldest first.';
COMMENT ON COLUMN public.messages.automatic IS
  'True for a mail the system sent on an event (inquiry received, deposit link). Shown in the conversation and first in the mail thread; never counted as a reply from a person or the agent.';
COMMENT ON COLUMN public.messages.thread_key IS
  'WhatsApp and Instagram: the conversation id. E-mail before FA-7.19: a Message-ID we generated and Amazon SES replaced — no mailbox knows it, but old replies quote it in References, so it still helps to match them. E-mail since FA-7.19: not written; see email_message_id.';

-- ────────────────────────────────────────────────────────
-- 3. inquiries
-- ────────────────────────────────────────────────────────
ALTER TABLE public.inquiries
  ADD COLUMN email_thread_subject TEXT,
  ADD CONSTRAINT inquiries_email_thread_subject_one_line
    CHECK (email_thread_subject IS NULL
           OR (email_thread_subject !~ '[\r\n]' AND char_length(email_thread_subject) BETWEEN 1 AND 300));

COMMENT ON COLUMN public.inquiries.email_thread_subject IS
  'Subject of the mail thread with the client, without "Re:" (FA-7.19). Set by the first e-mail to the client; every later e-mail to the client is "Re: " + this, so mailboxes keep one thread. NULL: no e-mail to the client yet, or a conversation from before FA-7.19 (it then follows the subject of its last e-mail).';

-- ────────────────────────────────────────────────────────
-- 4. inquiry_ai_is_due: an automatic mail is nothing new
-- ────────────────────────────────────────────────────────
-- The one change against 20261219170000 is the `automatic` line. CREATE OR REPLACE keeps the owner
-- and the grants (service_role only).
create or replace function public.inquiry_ai_is_due(p_inquiry_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.inquiries i
    left join public.inquiry_ai_summaries s on s.inquiry_id = i.id
    cross join lateral (
      select greatest(i.created_at, max(m.created_at), max(m.occurred_at)) as at
      from public.messages m
      where m.inquiry_id = i.id
        and m.status <> 'draft'
        and not m.automatic
        and m.occurred_at <= now()
    ) last
    where i.id = p_inquiry_id
      and i.status in ('new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment')
      and last.at < now() - interval '5 minutes'
      and (s.read_at is null or last.at > s.read_at)
      and (s.started_at is null or s.started_at < now() - interval '10 minutes')
      and coalesce(s.started_run - s.saved_run, 0) < 3
  );
$$;
