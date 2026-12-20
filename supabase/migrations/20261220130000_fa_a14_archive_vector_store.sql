-- FA-A.14 — the conversation archive, searchable by meaning.
--
-- Conversations of the archive (FA-A.13) are cut into chunks of consecutive messages, each chunk is
-- turned into a vector by the embeddings provider (Voyage AI) and stored here, next to the archive.
-- A search compares the vector of a question with these and returns chunks with links back to the
-- archive's messages. FA-A.15 (fields from conversations) and FA-A.19 (the bot) read through it.
--
-- Additive: the extension `vector`, three tables and four functions; no existing row, column or
-- policy changes. Person and channel are never copied into a chunk: they are read from the conversation,
-- so reassigning one changes the search at once, and skipping one deletes its chunks with it (cascade).
-- Undo = drop the four functions and three tables (the extension may stay); the archive is untouched.

create extension if not exists vector with schema extensions;

-- ─── 1. Chunks: a window of messages, or a part of a profile document, with its vector ──────────

create table public.archive_chunks (
  id              uuid        primary key default gen_random_uuid(),
  conversation_id uuid        not null references public.archive_conversations(id) on delete cascade,
  -- A part of a profile (.md); NULL for a window of messages.
  document_id     uuid        references public.archive_documents(id) on delete cascade,
  -- The archive messages the window covers, in order. Messages are never deleted one by one (FA-A.13):
  -- they go with their conversation, and so does this row.
  message_ids     uuid[]      not null default '{}',
  -- The text that was embedded: author and date of every message are in it.
  body            text        not null check (body <> ''),
  -- sha256 of model, chunker version and body: the same text under the same model is never sent twice.
  content_hash    text        not null check (content_hash ~ '^[0-9a-f]{64}$'),
  model           text        not null check (model <> ''),
  embedding       extensions.vector(1024) not null,
  first_at        timestamptz,
  last_at         timestamptz,
  created_at      timestamptz not null default now(),

  constraint archive_chunks_one_source  check ((document_id is null) <> (cardinality(message_ids) = 0)),
  constraint archive_chunks_hash_unique unique (conversation_id, content_hash)
);

create index archive_chunks_document_idx on public.archive_chunks (document_id);
-- Cosine distance, as the provider's vectors are normalised.
create index archive_chunks_embedding_idx on public.archive_chunks using hnsw (embedding extensions.vector_cosine_ops);

comment on table public.archive_chunks is
  'Chunks of archived conversations with their embedding (FA-A.14): a window of consecutive messages or a part of a profile. Person and channel come from archive_conversations. Service role only.';

-- ─── 2. What has been indexed: per conversation, what the chunks were cut from ──────────────────
-- A conversation is indexed for a model when its row for that model holds the counts it has now.
-- Messages and documents are only ever added (or deleted with the conversation), so counts are enough.

create table public.archive_index_state (
  conversation_id uuid        not null references public.archive_conversations(id) on delete cascade,
  model           text        not null check (model <> ''),
  messages        integer     not null check (messages >= 0),
  documents       integer     not null check (documents >= 0),
  indexed_at      timestamptz not null default now(),
  primary key (conversation_id, model)
);

comment on table public.archive_index_state is
  'Per conversation and model: the message/document counts its chunks were made from (FA-A.14). Service role only.';

-- ─── 3. The last run per model: the failure shown under the counter until a run succeeds ────────

create table public.archive_index_status (
  model         text        primary key check (model <> ''),
  -- A short reason (provider status, missing key); never any text of the archive.
  last_error    text        check (char_length(last_error) <= 300),
  failed_at     timestamptz,
  succeeded_at  timestamptz,
  constraint archive_index_status_failure_whole check ((last_error is null) = (failed_at is null))
);

comment on table public.archive_index_status is
  'Per model: when indexing last failed and why, cleared by the next run that succeeds (FA-A.14). Service role only.';

-- ─── 4. Access: the service role only ───────────────────────────────────────────────────────────

alter table public.archive_chunks       enable row level security;
alter table public.archive_index_state  enable row level security;
alter table public.archive_index_status enable row level security;

revoke all on table public.archive_chunks, public.archive_index_state, public.archive_index_status
  from public, anon, authenticated;
grant select, insert, update, delete on table public.archive_chunks, public.archive_index_state, public.archive_index_status
  to service_role;

create policy "service_role full access on archive_chunks"
  on public.archive_chunks for all to service_role using (true) with check (true);
create policy "service_role full access on archive_index_state"
  on public.archive_index_state for all to service_role using (true) with check (true);
create policy "service_role full access on archive_index_status"
  on public.archive_index_status for all to service_role using (true) with check (true);

-- ─── 5. Counting and finding what is not indexed ────────────────────────────────────────────────

create function public.archive_index_counts(p_model text, p_guide_id uuid)
returns table (indexed bigint, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*) filter (
           where s.messages = c.message_count
             and s.documents = (select count(*) from public.archive_documents d where d.conversation_id = c.id)),
         count(*)
    from public.archive_conversations c
    left join public.archive_index_state s on s.conversation_id = c.id and s.model = p_model
   where p_guide_id is null or c.guide_id = p_guide_id;
$$;

create function public.archive_index_pending(p_model text, p_limit integer)
returns table (conversation_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id
    from public.archive_conversations c
    left join public.archive_index_state s on s.conversation_id = c.id and s.model = p_model
   where s.conversation_id is null or s.messages <> c.message_count
      or s.documents <> (select count(*) from public.archive_documents d where d.conversation_id = c.id)
   order by c.created_at, c.id
   limit least(greatest(p_limit, 0), 10000);
$$;

-- ─── 6. Saving the chunks of one conversation: one transaction ──────────────────────────────────
-- Chunks of this model not in p_keep are gone (their text changed); p_chunks are new ones with their
-- vectors. Chunks of another model are not touched: each model is its own index.
-- A conversation skipped in the meantime is left alone: 0.

create function public.archive_index_save(
  p_conversation_id uuid,
  p_model           text,
  p_messages        integer,
  p_documents       integer,
  p_keep            text[],   -- content_hash of every chunk the conversation has now
  p_chunks          jsonb     -- [{document_id, message_ids, body, content_hash, embedding, first_at, last_at}]
) returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_added integer;
begin
  perform 1 from public.archive_conversations c where c.id = p_conversation_id for update;
  if not found then
    return 0;
  end if;

  delete from public.archive_chunks k
   where k.conversation_id = p_conversation_id and k.model = p_model
     and not (k.content_hash = any (coalesce(p_keep, '{}')));

  insert into public.archive_chunks
    (conversation_id, document_id, message_ids, body, content_hash, model, embedding, first_at, last_at)
  select p_conversation_id, r.document_id, coalesce(r.message_ids, '{}'), r.body, r.content_hash, p_model,
         (r.embedding)::text::extensions.vector, r.first_at, r.last_at
    from jsonb_to_recordset(coalesce(p_chunks, '[]')) as r(
      document_id uuid, message_ids uuid[], body text, content_hash text, embedding jsonb,
      first_at timestamptz, last_at timestamptz)
  on conflict on constraint archive_chunks_hash_unique do nothing;
  get diagnostics v_added = row_count;

  insert into public.archive_index_state as s (conversation_id, model, messages, documents, indexed_at)
  values (p_conversation_id, p_model, p_messages, p_documents, now())
  on conflict (conversation_id, model) do update
    set messages = excluded.messages, documents = excluded.documents, indexed_at = excluded.indexed_at;

  return v_added;
end;
$$;

-- ─── 7. Search: the nearest chunks, filtered by person and channel ──────────────────────────────
-- The filters are read from the conversation at the moment of the search. Iterative scan keeps the
-- HNSW index returning rows until the limit is met when a filter discards the nearest ones.

create function public.archive_search(
  p_embedding  extensions.vector,
  p_model      text,
  p_limit      integer,
  p_guide_id   uuid,
  p_inquiry_id uuid,
  p_channel    text
) returns table (
  chunk_id uuid, conversation_id uuid, channel text, title text, guide_id uuid, inquiry_id uuid,
  document_id uuid, message_ids uuid[], first_at timestamptz, last_at timestamptz, body text, similarity double precision
)
language sql
stable
security invoker
set search_path = ''
set hnsw.iterative_scan = 'relaxed_order'
as $$
  select * from (
    select k.id as chunk_id, c.id as conversation_id, c.channel, c.title, c.guide_id, c.inquiry_id, k.document_id,
           k.message_ids, k.first_at, k.last_at, k.body, 1 - (k.embedding operator(extensions.<=>) p_embedding) as similarity
      from public.archive_chunks k
      join public.archive_conversations c on c.id = k.conversation_id
     where k.model = p_model
       and (p_guide_id is null or c.guide_id = p_guide_id)
       and (p_inquiry_id is null or c.inquiry_id = p_inquiry_id)
       and (p_channel is null or c.channel = p_channel)
     order by k.embedding operator(extensions.<=>) p_embedding
     limit least(greatest(p_limit, 1), 50)
  ) hits
  order by hits.similarity desc;
$$;

revoke all on function public.archive_index_counts(text, uuid) from public, anon, authenticated;
revoke all on function public.archive_index_pending(text, integer) from public, anon, authenticated;
revoke all on function public.archive_index_save(uuid, text, integer, integer, text[], jsonb) from public, anon, authenticated;
revoke all on function public.archive_search(extensions.vector, text, integer, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.archive_index_counts(text, uuid) to service_role;
grant execute on function public.archive_index_pending(text, integer) to service_role;
grant execute on function public.archive_index_save(uuid, text, integer, integer, text[], jsonb) to service_role;
grant execute on function public.archive_search(extensions.vector, text, integer, uuid, uuid, text) to service_role;
