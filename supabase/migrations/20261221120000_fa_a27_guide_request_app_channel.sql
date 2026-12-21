-- FA-A.27 — a guide request may be sent through the guide app ('app').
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

ALTER TABLE public.guide_requests DROP CONSTRAINT guide_requests_channel_check;
ALTER TABLE public.guide_requests ADD CONSTRAINT guide_requests_channel_check
  CHECK (channel = ANY (ARRAY['whatsapp', 'email', 'app']));
