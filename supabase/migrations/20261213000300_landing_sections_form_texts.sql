-- Design pass 2, batch 10 (tj 2026-12-09): the texts of a form section's questions, editable in
-- /admin per form — "Plan your trip", "Get my suggestion" and the inquiry form (whose `items` are
-- its trip options, so the texts need a place of their own). A JSON object of optional strings,
-- validated by the section type's schema in the app (src/lib/landing/section-types.ts); a key
-- that is absent or empty means the default text in code. Every other section type keeps `{}`.
--
-- Additive and backward compatible: every existing row gets `{}` (= the defaults), so pages draw
-- exactly as before until someone edits a text.

ALTER TABLE public.landing_sections
  ADD COLUMN form_texts JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.landing_sections
  ADD CONSTRAINT landing_sections_form_texts_shape
  CHECK (jsonb_typeof(form_texts) = 'object' AND pg_column_size(form_texts) <= 8192);

COMMENT ON COLUMN public.landing_sections.form_texts IS
  'Form sections only (plan_form, suggestion, inquiry_form): their questions'' texts; absent/empty key = the default in code.';
