-- FA-A.13 — the conversation archive.
--
-- Every conversation with guides and clients, imported from exports (WhatsApp, Instagram, Messenger,
-- a mailbox, iMessage) and from guide profiles, each attached to a person. It feeds the vector store
-- (FA-A.14) and the extraction of guide facts (FA-A.15).
--
-- Separate from `messages`, which drives live inquiries: this migration only reads `messages`, to copy
-- the e-mails that are already there. Additive: five tables, a private bucket and the functions below;
-- no existing row, column or policy changes. Undo = drop them; nothing else depends on them.

-- ─── 1. Imports: one row per uploaded file ──────────────────────────────────────────────────────

create table public.archive_imports (
  id             uuid        primary key default gen_random_uuid(),
  file_name      text        not null check (char_length(file_name) between 1 and 255),
  -- NULL until the file has been recognised.
  channel        text        check (channel in ('whatsapp', 'instagram', 'messenger', 'email', 'imessage', 'profile')),
  status         text        not null default 'uploading'
                             check (status in ('uploading', 'processing', 'done', 'partial', 'failed')),
  imported_by    uuid        references auth.users(id) on delete set null,
  -- The raw file in the bucket `archive-uploads`; NULL once it has been deleted.
  storage_path   text        unique,
  conversations  integer     not null default 0 check (conversations >= 0),
  messages       integer     not null default 0 check (messages >= 0),
  new_messages   integer     not null default 0 check (new_messages >= 0),
  -- Names of the conversations that did not go in.
  failures       text[]      not null default '{}',
  created_at     timestamptz not null default now(),
  finished_at    timestamptz
);

create index archive_imports_created_idx on public.archive_imports (created_at desc);
create index archive_imports_imported_by_idx on public.archive_imports (imported_by);

comment on table public.archive_imports is
  'One row per file uploaded to the conversation archive (FA-A.13): who, when, counts, outcome. Never holds message content. Service role only.';
comment on column public.archive_imports.messages is
  'Messages in the file, known ones included. new_messages = how many of them were added.';

-- ─── 2. Conversations, each attached to a guide, a client or nobody ─────────────────────────────

create table public.archive_conversations (
  id             uuid        primary key default gen_random_uuid(),
  channel        text        not null
                             check (channel in ('whatsapp', 'instagram', 'messenger', 'email', 'imessage', 'profile')),
  -- What makes it the same conversation in the next export: thread id, e-mail address, phone.
  match_key      text        not null check (match_key <> ''),
  -- The name in the export.
  title          text        not null,
  is_group       boolean     not null default false,
  participants   text[]      not null default '{}',

  guide_id       uuid        references public.guides(id) on delete set null,
  -- A client has no table of their own: the client is the person of this inquiry (their oldest one).
  inquiry_id     uuid        references public.inquiries(id) on delete set null,
  person_kind    text        not null generated always as (
                               case when guide_id is not null then 'guide'
                                    when inquiry_id is not null then 'client'
                                    else 'unknown' end
                             ) stored,
  matched_by     text        check (matched_by in ('phone', 'email', 'instagram', 'name', 'inquiry', 'manual')),
  -- NULL = matched by the panel itself.
  assigned_by    uuid        references auth.users(id) on delete set null,
  assigned_at    timestamptz,

  message_count  integer     not null default 0 check (message_count >= 0),
  first_at       timestamptz,
  last_at        timestamptz,
  created_at     timestamptz not null default now(),

  constraint archive_conversations_key_unique   unique (channel, match_key),
  constraint archive_conversations_one_person   check (guide_id is null or inquiry_id is null),
  constraint archive_conversations_matched_how  check (matched_by is not null or (guide_id is null and inquiry_id is null)),
  -- A group is attached only by a person, never by the panel (tj, 2026-12-20).
  constraint archive_conversations_group_manual check (not is_group or matched_by is null or matched_by = 'manual')
);

create index archive_conversations_guide_idx on public.archive_conversations (guide_id);
create index archive_conversations_inquiry_idx on public.archive_conversations (inquiry_id);
create index archive_conversations_assigned_by_idx on public.archive_conversations (assigned_by);
create index archive_conversations_unknown_idx on public.archive_conversations (last_at desc, id) where person_kind = 'unknown';

comment on table public.archive_conversations is
  'Archived conversations (FA-A.13), one row per thread of a channel, attached to a guide, a client or nobody. Skipping deletes the row and, with it, its content. Service role only.';
comment on column public.archive_conversations.inquiry_id is
  'The client: the person of this inquiry. All inquiries with the same e-mail are one client, named by the oldest.';
comment on column public.archive_conversations.matched_by is
  'How the person was found; manual = chosen by someone in the panel, and no import ever changes that.';

-- ─── 3. Messages ────────────────────────────────────────────────────────────────────────────────

create table public.archive_messages (
  -- Stable: an import never replaces a stored message, so FA-A.15 can quote it by this id.
  id              uuid        primary key default gen_random_uuid(),
  conversation_id uuid        not null references public.archive_conversations(id) on delete cascade,
  import_id       uuid        references public.archive_imports(id) on delete set null,
  author          text        not null,
  -- NULL = the export does not say which side wrote it.
  direction       text        check (direction in ('inbound', 'outbound')),
  occurred_at     timestamptz not null,
  -- Order inside the file, for messages of the same minute.
  position        integer     not null default 0,
  subject         text,
  body            text        not null,
  -- Kinds only: ["photo", "voice"]. The files themselves are never kept.
  media           jsonb       not null default '[]' check (jsonb_typeof(media) = 'array'),
  -- The channel's own id, when it has one (e-mail Message-ID, iMessage guid).
  external_id     text,
  dedup_key       text        not null check (dedup_key <> ''),
  created_at      timestamptz not null default now(),

  constraint archive_messages_dedup_unique unique (dedup_key, conversation_id)
);

create unique index archive_messages_external_id_unique on public.archive_messages (external_id) where external_id is not null;
create index archive_messages_conversation_idx on public.archive_messages (conversation_id, occurred_at, position);
create index archive_messages_import_idx on public.archive_messages (import_id);

comment on table public.archive_messages is
  'Messages of the archived conversations (FA-A.13), each with author, time and text. Not the live thread: that is `messages`. Service role only.';
comment on column public.archive_messages.dedup_key is
  'The same message in another export has the same key. Without an id of the channel: hash of minute, text and "has media", plus a counter, so two identical messages in one minute stay two.';

-- ─── 4. Guide profiles (.md): source documents, not messages ────────────────────────────────────

create table public.archive_documents (
  id              uuid        primary key default gen_random_uuid(),
  conversation_id uuid        not null references public.archive_conversations(id) on delete cascade,
  import_id       uuid        references public.archive_imports(id) on delete set null,
  body            text        not null,
  content_hash    text        not null,
  created_at      timestamptz not null default now(),
  constraint archive_documents_content_unique unique (conversation_id, content_hash)
);

create index archive_documents_import_idx on public.archive_documents (import_id);

comment on table public.archive_documents is
  'Guide profiles uploaded as .md (FA-A.13). Each changed version of a file is a new row of the same conversation (channel profile). Service role only.';

-- ─── 5. Which conversations a file held ─────────────────────────────────────────────────────────

create table public.archive_import_conversations (
  import_id       uuid    not null references public.archive_imports(id) on delete cascade,
  conversation_id uuid    not null references public.archive_conversations(id) on delete cascade,
  messages        integer not null default 0 check (messages >= 0),
  new_messages    integer not null default 0 check (new_messages >= 0),
  primary key (import_id, conversation_id)
);

create index archive_import_conversations_conversation_idx on public.archive_import_conversations (conversation_id);

comment on table public.archive_import_conversations is
  'Which conversations an uploaded file held (FA-A.13), also when it added nothing to them. Service role only.';

-- ─── 6. Access: the service role only ───────────────────────────────────────────────────────────
-- Guides, anglers and anonymous visitors read nothing here, an admin session neither: the panel reads
-- through the service client after requireStaff().

alter table public.archive_imports              enable row level security;
alter table public.archive_conversations        enable row level security;
alter table public.archive_messages             enable row level security;
alter table public.archive_documents            enable row level security;
alter table public.archive_import_conversations enable row level security;

revoke all on table public.archive_imports, public.archive_conversations, public.archive_messages,
  public.archive_documents, public.archive_import_conversations from public, anon, authenticated;
grant select, insert, update, delete on table public.archive_imports, public.archive_conversations,
  public.archive_messages, public.archive_documents, public.archive_import_conversations to service_role;

create policy "service_role full access on archive_imports"
  on public.archive_imports for all to service_role using (true) with check (true);
create policy "service_role full access on archive_conversations"
  on public.archive_conversations for all to service_role using (true) with check (true);
create policy "service_role full access on archive_messages"
  on public.archive_messages for all to service_role using (true) with check (true);
create policy "service_role full access on archive_documents"
  on public.archive_documents for all to service_role using (true) with check (true);
create policy "service_role full access on archive_import_conversations"
  on public.archive_import_conversations for all to service_role using (true) with check (true);

-- ─── 7. The bucket for uploads: temporary space ─────────────────────────────────────────────────
-- Private, 50 MiB, zip only: the browser packs the text of the export and leaves the media out. A file
-- gets in only through a signed upload URL issued after requireStaff(), and is deleted after processing.
-- The policy is RESTRICTIVE, as on `landing`: no permissive policy added later can open the bucket.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('archive-uploads', 'archive-uploads', false, 52428800, array['application/zip'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "archive-uploads: no browser access"
  on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id is distinct from 'archive-uploads')
  with check (bucket_id is distinct from 'archive-uploads');

-- ─── 8. Saving one conversation of a file ───────────────────────────────────────────────────────
-- One transaction per conversation, so a file can go in partly and say which part. The caller cuts a
-- very long conversation into several calls. Already known messages are left as they are.

create function public.archive_save_conversation(
  p_import_id       uuid,
  p_conversation_id uuid,     -- a known conversation, or NULL: found by channel and key, else created
  p_channel         text,
  p_match_key       text,
  p_title           text,
  p_is_group        boolean,
  p_participants    text[],
  p_guide_id        uuid,     -- the match, used only while the conversation has no person
  p_inquiry_id      uuid,
  p_matched_by      text,
  p_in_file         integer,  -- messages in this call, known ones included
  p_messages        jsonb,    -- [{author, direction, occurred_at, position, subject, body, media, external_id, dedup_key}]
  p_document        jsonb,    -- {body, content_hash} of a profile
  p_known           jsonb     -- [{id, external_id}]: stored messages that this file gives an id to
) returns table (conversation_id uuid, added integer)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_conversation public.archive_conversations%rowtype;
  v_created      boolean := false;
  v_added        integer := 0;
  v_docs         integer := 0;
begin
  if p_conversation_id is not null then
    select * into v_conversation from public.archive_conversations c where c.id = p_conversation_id for update;
  end if;
  if v_conversation.id is null then
    insert into public.archive_conversations (channel, match_key, title, is_group, participants)
    values (p_channel, p_match_key, p_title, p_is_group, p_participants)
    on conflict (channel, match_key) do nothing
    returning * into v_conversation;
    v_created := v_conversation.id is not null;
    if not v_created then
      select * into v_conversation from public.archive_conversations c
       where c.channel = p_channel and c.match_key = p_match_key for update;
    end if;
  end if;

  -- The person: never over an existing one, and never on a group.
  if p_is_group and not v_conversation.is_group then
    update public.archive_conversations c
       set is_group    = true,
           guide_id    = case when c.matched_by = 'manual' then c.guide_id end,
           inquiry_id  = case when c.matched_by = 'manual' then c.inquiry_id end,
           assigned_by = case when c.matched_by = 'manual' then c.assigned_by end,
           assigned_at = case when c.matched_by = 'manual' then c.assigned_at end,
           matched_by  = case when c.matched_by = 'manual' then c.matched_by end
     where c.id = v_conversation.id;
  elsif v_conversation.person_kind = 'unknown' and not v_conversation.is_group
        and (p_guide_id is not null or p_inquiry_id is not null) then
    update public.archive_conversations c
       set guide_id = p_guide_id, inquiry_id = p_inquiry_id, matched_by = p_matched_by,
           assigned_by = null, assigned_at = now()
     where c.id = v_conversation.id;
  end if;

  update public.archive_messages m
     set external_id = k.external_id
    from jsonb_to_recordset(coalesce(p_known, '[]')) as k(id uuid, external_id text)
   where m.id = k.id
     and m.external_id is null
     and not exists (select 1 from public.archive_messages o where o.external_id = k.external_id);

  insert into public.archive_messages
    (conversation_id, import_id, author, direction, occurred_at, position, subject, body, media, external_id, dedup_key)
  select v_conversation.id, p_import_id, r.author, r.direction, r.occurred_at, coalesce(r.position, 0),
         r.subject, r.body, coalesce(r.media, '[]'), r.external_id, r.dedup_key
    from jsonb_to_recordset(coalesce(p_messages, '[]')) as r(
      author text, direction text, occurred_at timestamptz, position integer, subject text,
      body text, media jsonb, external_id text, dedup_key text)
  on conflict do nothing;
  get diagnostics v_added = row_count;

  if p_document is not null then
    insert into public.archive_documents (conversation_id, import_id, body, content_hash)
    values (v_conversation.id, p_import_id, p_document->>'body', p_document->>'content_hash')
    on conflict do nothing;
    get diagnostics v_docs = row_count;
    v_added := v_added + v_docs;
  end if;

  -- Everything in it is already stored under another conversation: no empty one is left behind.
  if v_created and v_added = 0 then
    delete from public.archive_conversations c where c.id = v_conversation.id;
    return query select null::uuid, 0;
    return;
  end if;

  update public.archive_conversations c
     set message_count = s.n, first_at = s.first_at, last_at = s.last_at
    from (select count(*)::integer as n, min(m.occurred_at) as first_at, max(m.occurred_at) as last_at
            from public.archive_messages m where m.conversation_id = v_conversation.id) s
   where c.id = v_conversation.id;

  insert into public.archive_import_conversations as l (import_id, conversation_id, messages, new_messages)
  values (p_import_id, v_conversation.id, p_in_file, v_added)
  on conflict on constraint archive_import_conversations_pkey do update
    set messages = l.messages + excluded.messages, new_messages = l.new_messages + excluded.new_messages;

  return query select v_conversation.id, v_added;
end;
$$;

-- ─── 9. The same conversation in a later export ─────────────────────────────────────────────────
-- WhatsApp gives a conversation no id, only the contact's name on that phone. What a later export of
-- the same conversation does share is its messages.

create function public.archive_shared_conversations(p_channel text, p_dedup_keys text[])
returns table (conversation_id uuid, title text, shared bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.title, count(*)
    from public.archive_messages m
    join public.archive_conversations c on c.id = m.conversation_id
   where m.dedup_key = any (p_dedup_keys) and c.channel = p_channel
   group by c.id, c.title
   order by count(*) desc, c.id;
$$;

-- ─── 10. Assigning and skipping: a person's decision, with its audit row ────────────────────────
-- The audit rows say who and when, never a name from the export and never any content.

create function public.archive_assign_conversation(
  p_conversation_id uuid, p_guide_id uuid, p_inquiry_id uuid, p_actor uuid
) returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_old public.archive_conversations%rowtype;
begin
  if p_actor is null then
    raise exception 'archive_assign_conversation: actor is required' using errcode = '22004';
  end if;
  if (p_guide_id is null) = (p_inquiry_id is null) then
    raise exception 'archive_assign_conversation: exactly one of guide and client' using errcode = '22023';
  end if;

  select * into v_old from public.archive_conversations c where c.id = p_conversation_id for update;
  if v_old.id is null then
    raise exception 'archive_assign_conversation: no such conversation' using errcode = 'P0002';
  end if;

  update public.archive_conversations c
     set guide_id = p_guide_id, inquiry_id = p_inquiry_id, matched_by = 'manual',
         assigned_by = p_actor, assigned_at = now()
   where c.id = p_conversation_id;

  insert into public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  values ('archive_conversations', 'ASSIGN', p_conversation_id,
          jsonb_build_object('guide_id', v_old.guide_id, 'inquiry_id', v_old.inquiry_id, 'matched_by', v_old.matched_by),
          jsonb_build_object('guide_id', p_guide_id, 'inquiry_id', p_inquiry_id, 'matched_by', 'manual'), p_actor);
end;
$$;

-- Returns how many messages went. The content goes with the row (ON DELETE CASCADE).
create function public.archive_skip_conversation(p_conversation_id uuid, p_actor uuid)
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_old public.archive_conversations%rowtype;
begin
  if p_actor is null then
    raise exception 'archive_skip_conversation: actor is required' using errcode = '22004';
  end if;
  delete from public.archive_conversations c where c.id = p_conversation_id returning * into v_old;
  if v_old.id is null then
    raise exception 'archive_skip_conversation: no such conversation' using errcode = 'P0002';
  end if;

  insert into public.audit_log (table_name, operation, record_id, new_data, changed_by)
  values ('archive_conversations', 'SKIP', p_conversation_id,
          jsonb_build_object('channel', v_old.channel, 'messages', v_old.message_count), p_actor);
  return v_old.message_count;
end;
$$;

-- ─── 11. The list of conversations without a person ─────────────────────────────────────────────

create function public.archive_unassigned(p_limit integer, p_offset integer)
returns table (
  id uuid, channel text, title text, is_group boolean, participants text[], message_count integer,
  first_at timestamptz, last_at timestamptz, total bigint, latest jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  with page as (
    select c.*, count(*) over () as total
      from public.archive_conversations c
     where c.person_kind = 'unknown'
     order by c.last_at desc nulls first, c.id
     limit least(greatest(p_limit, 0), 200) offset greatest(p_offset, 0)
  )
  select p.id, p.channel, p.title, p.is_group, p.participants, p.message_count, p.first_at, p.last_at, p.total,
         coalesce(
           (select jsonb_agg(jsonb_build_object('author', l.author, 'at', l.occurred_at, 'body', left(l.body, 300), 'media', l.media)
                             order by l.occurred_at, l.position)
              from (select m.author, m.occurred_at, m.position, m.body, m.media
                      from public.archive_messages m where m.conversation_id = p.id
                     order by m.occurred_at desc, m.position desc limit 3) l),
           (select jsonb_agg(jsonb_build_object('author', '', 'at', d.created_at, 'body', left(d.body, 300), 'media', '[]'::jsonb))
              from (select x.body, x.created_at from public.archive_documents x where x.conversation_id = p.id
                     order by x.created_at desc limit 1) d),
           '[]'::jsonb)
    from page p
   order by p.last_at desc nulls first, p.id;
$$;

-- The list of imports. `only_*`: the conversation, when the file holds exactly one that is still here.
create function public.archive_import_list(p_limit integer)
returns table (
  id uuid, file_name text, channel text, status text, imported_by uuid, created_at timestamptz,
  conversations integer, messages integer, new_messages integer, failures text[],
  present bigint, unassigned bigint, only_conversation_id uuid, only_guide_id uuid, only_inquiry_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select i.id, i.file_name, i.channel, i.status, i.imported_by, i.created_at,
         i.conversations, i.messages, i.new_messages, i.failures,
         s.present, s.unassigned,
         case when s.present = 1 then s.ids[1] end,
         case when s.present = 1 then s.guides[1] end,
         case when s.present = 1 then s.inquiries[1] end
    from (select * from public.archive_imports x
           where x.status <> 'uploading'
           order by x.created_at desc, x.id limit least(greatest(p_limit, 0), 200)) i
   cross join lateral (
     select count(*) as present,
            count(*) filter (where c.person_kind = 'unknown') as unassigned,
            array_agg(c.id) as ids, array_agg(c.guide_id) as guides, array_agg(c.inquiry_id) as inquiries
       from public.archive_import_conversations l
       join public.archive_conversations c on c.id = l.conversation_id
      where l.import_id = i.id
   ) s
   order by i.created_at desc, i.id;
$$;

-- ─── 12. The e-mails that are already in `messages` ─────────────────────────────────────────────
-- One conversation per client (e-mail address), attached to the client of their inquiry. Drafts stay
-- out: they were never sent. Safe to run again: a copied message is known by the id of its source.

create function public.archive_copy_inquiry_emails()
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  c_import constant uuid := 'a1300000-0000-4000-8000-000000000001';
  v_added  integer;
begin
  if not exists (select 1 from public.messages m where m.channel = 'email' and m.status <> 'draft') then
    return 0;
  end if;

  insert into public.archive_imports (id, file_name, channel, status, finished_at)
  values (c_import, 'E-mails from inquiries', 'email', 'done', now())
  on conflict (id) do nothing;

  create temporary table archive_copy_clients on commit drop as
  select i.id as inquiry_id,
         k.match_key,
         first_value(i.id) over client as client_id,
         first_value(i.angler_name) over client as client_name
    from public.inquiries i
   cross join lateral (
     select case when btrim(i.angler_email) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then lower(btrim(i.angler_email))
                 else 'inquiry:' || i.id end as match_key
   ) k
  window client as (partition by k.match_key order by i.created_at, i.id);

  insert into public.archive_conversations
    (channel, match_key, title, participants, inquiry_id, matched_by, assigned_at)
  select distinct 'email', c.match_key, c.client_name,
         case when c.match_key like 'inquiry:%' then '{}'::text[] else array[c.match_key] end,
         c.client_id, 'inquiry', now()
    from pg_temp.archive_copy_clients c
   where exists (select 1 from public.messages m
                  where m.inquiry_id = c.inquiry_id and m.channel = 'email' and m.status <> 'draft')
  on conflict (channel, match_key) do nothing;

  insert into public.archive_messages
    (conversation_id, import_id, author, direction, occurred_at, subject, body, external_id, dedup_key)
  select a.id, c_import,
         case m.direction when 'outbound' then 'FjordAnglers' else i.angler_name end,
         m.direction, m.occurred_at, m.subject, m.body,
         -- Only an outbound row carries its own Message-ID; should two rows share one, the first keeps it.
         case when m.direction = 'outbound' and m.thread_key ~ '^<.+@.+>$'
               and row_number() over (partition by m.direction, m.thread_key order by m.occurred_at, m.id) = 1
              then m.thread_key end,
         'src:' || m.id
    from public.messages m
    join public.inquiries i on i.id = m.inquiry_id
    join pg_temp.archive_copy_clients c on c.inquiry_id = m.inquiry_id
    join public.archive_conversations a on a.channel = 'email' and a.match_key = c.match_key
   where m.channel = 'email' and m.status <> 'draft'
  on conflict do nothing;
  get diagnostics v_added = row_count;

  update public.archive_conversations c
     set message_count = s.n, first_at = s.first_at, last_at = s.last_at
    from (select m.conversation_id, count(*)::integer as n, min(m.occurred_at) as first_at, max(m.occurred_at) as last_at
            from public.archive_messages m group by m.conversation_id) s
   where c.id = s.conversation_id and c.channel = 'email';

  insert into public.archive_import_conversations (import_id, conversation_id, messages, new_messages)
  select c_import, m.conversation_id, count(*), count(*)
    from public.archive_messages m where m.import_id = c_import group by m.conversation_id
  on conflict on constraint archive_import_conversations_pkey do update
    set messages = excluded.messages, new_messages = excluded.new_messages;

  update public.archive_imports i
     set conversations = s.conversations, messages = s.messages, new_messages = s.messages
    from (select count(*)::integer as conversations, coalesce(sum(l.messages), 0)::integer as messages
            from public.archive_import_conversations l where l.import_id = c_import) s
   where i.id = c_import;

  drop table pg_temp.archive_copy_clients;
  return v_added;
end;
$$;

revoke all on function public.archive_save_conversation(uuid, uuid, text, text, text, boolean, text[], uuid, uuid, text, integer, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.archive_shared_conversations(text, text[]) from public, anon, authenticated;
revoke all on function public.archive_assign_conversation(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.archive_skip_conversation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.archive_unassigned(integer, integer) from public, anon, authenticated;
revoke all on function public.archive_import_list(integer) from public, anon, authenticated;
revoke all on function public.archive_copy_inquiry_emails() from public, anon, authenticated;
grant execute on function public.archive_save_conversation(uuid, uuid, text, text, text, boolean, text[], uuid, uuid, text, integer, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.archive_shared_conversations(text, text[]) to service_role;
grant execute on function public.archive_assign_conversation(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.archive_skip_conversation(uuid, uuid) to service_role;
grant execute on function public.archive_unassigned(integer, integer) to service_role;
grant execute on function public.archive_import_list(integer) to service_role;
grant execute on function public.archive_copy_inquiry_emails() to service_role;

do $$
begin
  raise notice 'FA-A.13: % e-mails copied from messages to the archive', public.archive_copy_inquiry_emails();
end;
$$;
