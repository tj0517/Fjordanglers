-- FA-A.39 — which client a review is about: an optional link from a testimonial to an inquiry.
--
-- Production before this migration (supabase-prod, read-only, 2026-12-25): public.testimonials has 3 rows
-- and no column that names a client; the newest migration is 20261225210000.
--
-- What: testimonials.inquiry_id, empty for every existing row. The guide and the trip follow from the
-- inquiry, so there is no second column for them.
-- ON DELETE SET NULL: deleting an inquiry (or a test one) keeps the review and only drops the link; the
-- panel then says "No client".
--
-- No RLS change: the table keeps "enabled, no policy, REVOKE ALL FROM anon, authenticated" from
-- 20261012000000, and a new column gets no grant of its own. Public pages read named columns through the
-- service role, and this one is not among them.
--
-- Additive only. Undo: ALTER TABLE public.testimonials DROP COLUMN inquiry_id (loses only the links).

ALTER TABLE public.testimonials
  ADD COLUMN inquiry_id UUID
    CONSTRAINT testimonials_inquiry_id_fkey REFERENCES public.inquiries (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.testimonials.inquiry_id IS
  'INTERNAL — the inquiry of the client this review is about (FA-A.39). NULL = no client chosen, or the inquiry was deleted. Never sent to a public page.';

-- Deleting an inquiry looks for its reviews; most rows have none.
CREATE INDEX testimonials_inquiry_id_idx ON public.testimonials (inquiry_id) WHERE inquiry_id IS NOT NULL;
