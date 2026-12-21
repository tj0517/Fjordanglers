-- FA-A.16 — a guide's own files, the agreement proof that points at one of them, and the guide's photos
-- managed from the new panel's guide card.
--
-- 1. Bucket `guide-files`: private, 25 MiB a file, the types FA keeps about a guide (PDF, JPG, PNG, HEIC,
--    WEBP, DOCX, XLSX). One folder per guide, named by the guide's id. The panel reaches it only through
--    the service role after requireStaff(), and shows a file only through a short-lived signed URL.
-- 2. Policies on storage.objects: only `admin` and `staff` sessions may read or write in this bucket
--    (tj, 2026-12-21). A RESTRICTIVE policy keeps every other session out, whatever permissive policy is
--    added later; a permissive one lets the two roles in. No `anon`, no angler, no `guide` session.
-- 3. Table `guide_files`: the list the card shows, with who uploaded what. Same access as the A.10
--    tables: RLS on, no policy, every privilege of anon / authenticated revoked.
-- 4. Functions, same pattern as FA-A.10: audit_log row with the person in the same transaction,
--    SECURITY INVOKER, search_path '', EXECUTE for service_role only.
--    guide_file_add, guide_file_delete (empties agreement_proof when it pointed at the file),
--    guide_file_set_proof (agreement_proof := the file's path, through guide_field_add / _correct),
--    guide_photo_add, guide_photo_delete.
--
-- Additive only.

-- ────────────────────────────────────────────────────────
-- 1. The bucket
-- ────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'guide-files', 'guide-files', false, 26214400,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/heic',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ────────────────────────────────────────────────────────
-- 2. Who may touch it
-- ────────────────────────────────────────────────────────

-- The calling session works in the panel: profiles.role is admin or staff. SECURITY DEFINER so the
-- answer does not depend on the policies of `profiles`; it reads only the caller's own row.
CREATE FUNCTION public.is_panel_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('admin', 'staff')
  )
$$;
REVOKE ALL ON FUNCTION public.is_panel_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_panel_staff() TO authenticated, service_role;

-- Two restrictive policies, not one: anon may not execute is_panel_staff(), and a policy that calls it
-- for anon would make every anonymous read of storage.objects fail, in every bucket.
create policy "guide-files: no anon access"
  on storage.objects as restrictive for all to anon
  using (bucket_id is distinct from 'guide-files')
  with check (bucket_id is distinct from 'guide-files');

create policy "guide-files: panel staff only"
  on storage.objects as restrictive for all to authenticated
  using (bucket_id is distinct from 'guide-files' or public.is_panel_staff())
  with check (bucket_id is distinct from 'guide-files' or public.is_panel_staff());

create policy "guide-files: panel staff read and write"
  on storage.objects for all to authenticated
  using (bucket_id = 'guide-files' and public.is_panel_staff())
  with check (bucket_id = 'guide-files' and public.is_panel_staff());

-- ────────────────────────────────────────────────────────
-- 3. The list of files
-- ────────────────────────────────────────────────────────
CREATE TABLE public.guide_files (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guide_id    UUID NOT NULL REFERENCES public.guides(id) ON DELETE CASCADE,
  -- The object in `guide-files`: <guide id>/<random>-<name>, built by the server from checked parts.
  path        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  size_bytes  BIGINT NOT NULL,
  uploaded_by UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT guide_files_in_guide_folder CHECK (
    starts_with(path, guide_id::text || '/')
    AND position('/' IN substr(path, length(guide_id::text) + 2)) = 0
    AND position('..' IN path) = 0
  ),
  CONSTRAINT guide_files_name CHECK (btrim(name) <> '' AND position('/' IN name) = 0 AND position('..' IN name) = 0),
  CONSTRAINT guide_files_size CHECK (size_bytes BETWEEN 1 AND 26214400),
  CONSTRAINT guide_files_type CHECK (mime_type IN (
    'application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
);
CREATE INDEX guide_files_guide ON public.guide_files (guide_id, created_at);

ALTER TABLE public.guide_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.guide_files FROM anon, authenticated;

COMMENT ON TABLE public.guide_files IS
  'FA-A.16: files FA keeps about a guide, objects in the private bucket guide-files. Written only through guide_file_* functions (service role), with an audit_log row.';

-- ────────────────────────────────────────────────────────
-- 4. Writes
-- ────────────────────────────────────────────────────────

-- A file put into the guide's folder by the panel. The object is uploaded first; this records it.
CREATE FUNCTION public.guide_file_add(
  p_guide_id UUID, p_path TEXT, p_name TEXT, p_mime_type TEXT, p_size_bytes BIGINT, p_actor UUID
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_files;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'an upload needs the person who made it' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.guide_files (guide_id, path, name, mime_type, size_bytes, uploaded_by)
  VALUES (p_guide_id, p_path, p_name, p_mime_type, p_size_bytes, p_actor)
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_files', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- Removes the file from the list and returns its path, for the caller to remove the object. When the
-- guide's confirmed agreement_proof is this path, it is withdrawn in the same transaction.
CREATE FUNCTION public.guide_file_delete(p_guide_id UUID, p_file_id UUID, p_actor UUID) RETURNS TEXT
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_files;
  v_proof UUID;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a delete needs the person who made it' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':agreement_proof', 0));

  DELETE FROM public.guide_files f WHERE f.id = p_file_id AND f.guide_id = p_guide_id RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'file % of guide % does not exist', p_file_id, p_guide_id USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, changed_by)
  VALUES ('guide_files', 'DELETE', v_row.id, to_jsonb(v_row), p_actor);

  SELECT v.id INTO v_proof FROM public.guide_field_values v
  WHERE v.guide_id = p_guide_id AND v.field_key = 'agreement_proof' AND v.state = 'confirmed'
    AND v.value = to_jsonb(v_row.path);
  IF v_proof IS NOT NULL THEN
    PERFORM public.guide_field_withdraw(v_proof, p_actor);
  END IF;
  RETURN v_row.path;
END $$;

-- agreement_proof := this file's path, confirmed, by this person: a new value where there is none, a
-- correction of the confirmed one otherwise (FA-A.10 write path). Returns the confirmed row's id.
CREATE FUNCTION public.guide_file_set_proof(p_guide_id UUID, p_file_id UUID, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_path TEXT;
  v_confirmed public.guide_field_values;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a decision needs the person who made it' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guide_id::text || ':agreement_proof', 0));

  SELECT f.path INTO v_path FROM public.guide_files f WHERE f.id = p_file_id AND f.guide_id = p_guide_id;
  IF v_path IS NULL THEN
    RAISE EXCEPTION 'file % of guide % does not exist', p_file_id, p_guide_id USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_confirmed FROM public.guide_field_values v
  WHERE v.guide_id = p_guide_id AND v.field_key = 'agreement_proof' AND v.state = 'confirmed';
  IF v_confirmed.id IS NULL THEN
    RETURN public.guide_field_add(p_guide_id, 'agreement_proof', to_jsonb(v_path), p_actor);
  END IF;
  IF v_confirmed.value = to_jsonb(v_path) THEN
    RETURN v_confirmed.id;
  END IF;
  RETURN public.guide_field_correct(v_confirmed.id, to_jsonb(v_path), p_actor);
END $$;

-- A photo uploaded into the public bucket guide-photos, added at the end of the guide's gallery.
CREATE FUNCTION public.guide_photo_add(p_guide_id UUID, p_url TEXT, p_actor UUID) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_photos;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'an upload needs the person who made it' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.guide_photos (guide_id, url, sort_order)
  VALUES (
    p_guide_id, p_url,
    coalesce((SELECT max(p.sort_order) + 1 FROM public.guide_photos p WHERE p.guide_id = p_guide_id), 0)
  )
  RETURNING * INTO v_row;
  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_photos', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.id;
END $$;

-- Removes the photo from the gallery and returns its URL, for the caller to remove the object.
CREATE FUNCTION public.guide_photo_delete(p_guide_id UUID, p_photo_id UUID, p_actor UUID) RETURNS TEXT
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_row public.guide_photos;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a delete needs the person who made it' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.guide_photos p WHERE p.id = p_photo_id AND p.guide_id = p_guide_id RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'photo % of guide % does not exist', p_photo_id, p_guide_id USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, changed_by)
  VALUES ('guide_photos', 'DELETE', v_row.id, to_jsonb(v_row), p_actor);
  RETURN v_row.url;
END $$;

DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('guide_file_add', 'guide_file_delete', 'guide_file_set_proof', 'guide_photo_add', 'guide_photo_delete')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
