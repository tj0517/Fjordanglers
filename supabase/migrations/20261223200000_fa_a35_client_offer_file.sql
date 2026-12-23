-- FA-A.35 — a client's own offer: the marker on the inquiry, the versions of its file, a private bucket.
--
-- 1. inquiries.has_custom_offer: "This client has a custom offer". Off: a classic trip, nothing changes.
-- 2. Bucket `client-offers`: private, PDF and DOCX, 25 MiB a file. No browser session reaches it, staff
--    included: a file gets in through a signed upload URL and is read through a short-lived signed URL,
--    both issued after requireStaff(). The guide never gets the file (tj, 2026-12-23).
-- 3. Table `client_offer_files`: every version, one of them current at most. A replaced or removed file
--    keeps its row and its object; nothing is overwritten.
-- 4. Writes: one function per change, each with exactly one inquiry_events row in the same transaction.
--    A change based on a file that is no longer the current one is refused with FA409.
--
-- Additive only. Undo, before the code ships: remove the three functions, the table, the policy, the
-- bucket (it must be empty) and the column. Events already written stay (inquiry_events is append-only).

-- ────────────────────────────────────────────────────────
-- 1. The marker
-- ────────────────────────────────────────────────────────
ALTER TABLE public.inquiries ADD COLUMN has_custom_offer BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.inquiries.has_custom_offer IS
  'A person marked that this client has a custom offer (FA-A.35). Written by client_offer_mark only; turning it off keeps the files.';

-- ────────────────────────────────────────────────────────
-- 2. The bucket
-- ────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'client-offers', 'client-offers', false, 26214400,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- RESTRICTIVE, as on message-attachments: no permissive policy added later can open the bucket.
create policy "client-offers: no browser access"
  on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id is distinct from 'client-offers')
  with check (bucket_id is distinct from 'client-offers');

-- ────────────────────────────────────────────────────────
-- 3. The versions
-- ────────────────────────────────────────────────────────
CREATE TABLE public.client_offer_files (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id  UUID        NOT NULL REFERENCES public.inquiries(id) ON DELETE CASCADE,
  -- The object in `client-offers`: <inquiry id>/<uuid>/<name>, built by the server from checked parts.
  path        TEXT        NOT NULL UNIQUE,
  name        TEXT        NOT NULL,
  mime_type   TEXT        NOT NULL,
  size_bytes  BIGINT      NOT NULL,
  uploaded_by UUID        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Replaced or removed: when and by whom. NULL: this is the current file.
  retired_at  TIMESTAMPTZ,
  retired_by  UUID,

  CONSTRAINT client_offer_files_name CHECK (
    btrim(name) <> '' AND char_length(name) <= 100 AND position('/' IN name) = 0 AND position('..' IN name) = 0),
  CONSTRAINT client_offer_files_path CHECK (
    path ~ ('^' || inquiry_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[^/]+$')
    AND split_part(path, '/', 3) = name),
  CONSTRAINT client_offer_files_size CHECK (size_bytes BETWEEN 1 AND 26214400),
  CONSTRAINT client_offer_files_type CHECK (
    (mime_type = 'application/pdf' AND right(name, 4) = '.pdf')
    OR (mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' AND right(name, 5) = '.docx')),
  CONSTRAINT client_offer_files_retired_whole CHECK ((retired_at IS NULL) = (retired_by IS NULL))
);
CREATE UNIQUE INDEX client_offer_files_one_current ON public.client_offer_files (inquiry_id) WHERE retired_at IS NULL;
CREATE INDEX client_offer_files_inquiry ON public.client_offer_files (inquiry_id, created_at);

COMMENT ON TABLE public.client_offer_files IS
  'Versions of the offer file of a client (FA-A.35), objects in the private bucket client-offers. The current one has no retired_at; replaced and removed ones stay. Written by client_offer_file_add and client_offer_file_withdraw only. Service role only; never shown to a guide.';

ALTER TABLE public.client_offer_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.client_offer_files FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_offer_files TO service_role;
CREATE POLICY "service_role full access on client_offer_files"
  ON public.client_offer_files FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ────────────────────────────────────────────────────────
-- 4. The writes, each with its event in one transaction
-- ────────────────────────────────────────────────────────

-- Locks the inquiry, so two changes of one offer run one after the other. Any phase. Returns the marker.
CREATE FUNCTION public.lock_client_offer(p_inquiry_id UUID, p_actor UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_marked BOOLEAN;
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'a change needs the person who made it' USING ERRCODE = '22023';
  END IF;
  SELECT has_custom_offer INTO v_marked FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'inquiry not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_marked;
END $$;

-- The marker on or off; the files are not touched. Already so: FA409.
CREATE FUNCTION public.client_offer_mark(p_inquiry_id UUID, p_actor UUID, p_on BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_marked BOOLEAN := public.lock_client_offer(p_inquiry_id, p_actor);
BEGIN
  IF p_on IS NULL THEN
    RAISE EXCEPTION 'the marker is either on or off' USING ERRCODE = '22023';
  END IF;
  IF v_marked = p_on THEN
    RAISE EXCEPTION 'the offer marker was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  UPDATE public.inquiries SET has_custom_offer = p_on WHERE id = p_inquiry_id;
  PERFORM public.care_event(p_inquiry_id, 'offer.custom_set', p_actor, jsonb_build_object('value', p_on));
END $$;

-- A new version becomes the current one; the previous one, if any, is retired. The object is uploaded and
-- checked first; this records it. p_expected_file_id: the current file the person saw, NULL when there
-- was none. Changed since, or the marker is off: FA409, nothing changes.
CREATE FUNCTION public.client_offer_file_add(
  p_inquiry_id UUID, p_actor UUID, p_path TEXT, p_name TEXT, p_mime_type TEXT, p_size_bytes BIGINT,
  p_expected_file_id UUID DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_marked  BOOLEAN := public.lock_client_offer(p_inquiry_id, p_actor);
  v_current UUID;
  v_new     UUID;
BEGIN
  IF NOT v_marked THEN
    RAISE EXCEPTION 'the offer marker was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  SELECT f.id INTO v_current FROM public.client_offer_files f WHERE f.inquiry_id = p_inquiry_id AND f.retired_at IS NULL;
  IF v_current IS DISTINCT FROM p_expected_file_id THEN
    RAISE EXCEPTION 'the offer file was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;

  UPDATE public.client_offer_files SET retired_at = now(), retired_by = p_actor WHERE id = v_current;
  INSERT INTO public.client_offer_files (inquiry_id, path, name, mime_type, size_bytes, uploaded_by)
  VALUES (p_inquiry_id, p_path, p_name, p_mime_type, p_size_bytes, p_actor)
  RETURNING id INTO v_new;

  IF v_current IS NULL THEN
    PERFORM public.care_event(p_inquiry_id, 'offer.file_added', p_actor, jsonb_build_object('file_id', v_new));
  ELSE
    PERFORM public.care_event(p_inquiry_id, 'offer.file_replaced', p_actor,
      jsonb_build_object('file_id', v_new, 'previous_file_id', v_current));
  END IF;
  RETURN v_new;
END $$;

-- Withdraws the current file; it stays among the previous ones. Not the current one any more: FA409.
CREATE FUNCTION public.client_offer_file_withdraw(p_inquiry_id UUID, p_actor UUID, p_file_id UUID) RETURNS VOID
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM public.lock_client_offer(p_inquiry_id, p_actor);
  UPDATE public.client_offer_files SET retired_at = now(), retired_by = p_actor
   WHERE id = p_file_id AND inquiry_id = p_inquiry_id AND retired_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'the offer file was changed in the meantime' USING ERRCODE = 'FA409';
  END IF;
  PERFORM public.care_event(p_inquiry_id, 'offer.file_removed', p_actor, jsonb_build_object('file_id', p_file_id));
END $$;

-- EXECUTE for the service role only (default privileges grant it to everyone).
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('lock_client_offer', 'client_offer_mark', 'client_offer_file_add', 'client_offer_file_withdraw')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
