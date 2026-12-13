-- Design pass 2 (tj 2026-12-09, batch 8): the forms in a page's card run in three steps; tj wants to
-- see on which step people drop out. Two new funnel events in web_events, with the step and the form:
--   form_step_view     — a step of a form was shown (step 1 when the form is first drawn)
--   form_step_complete — "Continue" on that step passed its checks (on the last step: the form sent)
-- No personal data, as for the other events (no session, no id): the counts per step and form type.
--
-- Additive: the event CHECK takes the two new values; two nullable columns, both set exactly for the
-- step events (and only for them).

ALTER TABLE public.web_events DROP CONSTRAINT web_events_event_check;
ALTER TABLE public.web_events
  ADD CONSTRAINT web_events_event_check
  CHECK (event IN ('page_view', 'form_open', 'form_submit', 'form_step_view', 'form_step_complete'));

ALTER TABLE public.web_events ADD COLUMN step SMALLINT;
ALTER TABLE public.web_events ADD COLUMN form_type TEXT;

ALTER TABLE public.web_events
  ADD CONSTRAINT web_events_step_check CHECK (step IS NULL OR step BETWEEN 1 AND 10);
ALTER TABLE public.web_events
  ADD CONSTRAINT web_events_form_type_check CHECK (form_type IS NULL OR form_type IN ('inquiry_form', 'plan_form', 'suggestion'));
-- A step event names its step and form; no other event carries them.
ALTER TABLE public.web_events
  ADD CONSTRAINT web_events_step_fields_check CHECK (
    (event IN ('form_step_view', 'form_step_complete')) = (step IS NOT NULL AND form_type IS NOT NULL)
  );

COMMENT ON COLUMN public.web_events.step IS 'form_step_view / form_step_complete: the step of the form (1 = the first). NULL on every other event.';
COMMENT ON COLUMN public.web_events.form_type IS 'form_step_view / form_step_complete: which stepped form (inquiry_form, plan_form, suggestion). NULL on every other event.';
