-- FA-7.08 — a second hero button on pages built from sections ("Book a call" next to "Plan your
-- trip" on /iceland/multi-day), editable in /admin/pages like the first one (tj decision 3,
-- 2026-12-08).
--
-- Additive only: two nullable columns and the same rule the first button has
-- (landing_pages_cta_complete) — both or neither, a short label, a link that is a site path, an
-- anchor on the page or an https address. A page without them draws no second button, so every
-- existing row keeps exactly what it shows today.

ALTER TABLE public.landing_pages
  ADD COLUMN cta2_label TEXT,
  ADD COLUMN cta2_href  TEXT;

ALTER TABLE public.landing_pages
  ADD CONSTRAINT landing_pages_cta2_complete CHECK (
    (cta2_label IS NULL AND cta2_href IS NULL)
    OR (cta2_label IS NOT NULL AND btrim(cta2_label) <> '' AND char_length(cta2_label) <= 40
        AND cta2_href IS NOT NULL AND char_length(cta2_href) <= 300
        AND (cta2_href ~ '^/[^/]' OR cta2_href = '/' OR cta2_href ~ '^#[A-Za-z0-9_-]+$' OR cta2_href ~ '^https://'))
  );

COMMENT ON COLUMN public.landing_pages.cta2_label IS
  'Second hero button (secondary style), with cta2_href; both or neither. None = no second button.';
COMMENT ON COLUMN public.landing_pages.cta2_href IS
  'Link of the second hero button: a site path, an anchor on the page, or an https URL.';
