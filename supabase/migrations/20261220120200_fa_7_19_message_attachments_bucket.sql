-- FA-7.19 — the bucket for files FA attaches to an e-mail to a client.
--
-- Private, 25 MiB a file, and only the types a reply may carry: PDF, JPG, PNG, HEIC, WEBP, DOCX, XLSX.
-- A file gets in only through a signed upload URL issued after requireAdmin(), for a path under the
-- inquiry's id, and is read only through a short-lived signed URL issued the same way. The type an
-- upload declares is the browser's word, so before a mail is sent the server checks again whose file
-- it is, what it is and how much the files weigh together.
-- The policy is RESTRICTIVE, as on `landing` and `archive-uploads`: no permissive policy added later
-- can open the bucket to the browser keys.
--
-- Which files went out with which message is kept in messages.media — the column is there for this,
-- and is '[]' in every row on production (read 2026-12-20).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'message-attachments', 'message-attachments', false, 26214400,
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

create policy "message-attachments: no browser access"
  on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id is distinct from 'message-attachments')
  with check (bucket_id is distinct from 'message-attachments');

COMMENT ON COLUMN public.messages.media IS
  'Files of the message, a JSON array. WhatsApp inbound: {type, id} — Meta''s media id. E-mail outbound (FA-7.19): {type: "file", path, name, mime, size} — path is the object in the private bucket message-attachments, size in bytes.';
