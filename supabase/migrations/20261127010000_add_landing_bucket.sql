-- FA-7.01 — Storage bucket "landing": the photos of pages built from sections
--
-- Public read through the bucket's public URL (/storage/v1/object/public/landing/<path>). There is
-- deliberately no SELECT policy on storage.objects for this bucket: a public bucket serves its
-- files by URL without one, and without one nobody can list the bucket — photos uploaded for a
-- page that is not visible yet cannot be discovered (tj decision A, 2026-12-06).
--
-- Writes only by the service role (the admin upload in FA-7.02, after requireAdmin()). The size
-- and MIME limits are bucket settings, enforced by the Storage server, not only by the UI.
-- ON CONFLICT DO UPDATE: the bucket ends with exactly these settings even if it already existed.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('landing', 'landing', true, 10485760,                       -- 10 MiB
        ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- No write policy for anon or authenticated: they are refused. The service role bypasses RLS.
-- RESTRICTIVE guards (tj, 2026-12-06): even if a later write policy is written too broadly
-- ("any bucket"), the browser roles still cannot write into landing. For every other bucket the
-- predicate is true, so these change nothing there. IS DISTINCT FROM, not <>: a NULL bucket_id
-- must not turn the check into NULL.
CREATE POLICY "landing: no browser inserts" ON storage.objects
  AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id IS DISTINCT FROM 'landing');
CREATE POLICY "landing: no browser updates" ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id IS DISTINCT FROM 'landing') WITH CHECK (bucket_id IS DISTINCT FROM 'landing');
CREATE POLICY "landing: no browser deletes" ON storage.objects
  AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (bucket_id IS DISTINCT FROM 'landing');
