-- FA-A.21 — the AI summary of an inquiry.
--
-- One row per inquiry, written by the engine (@fa/core) after every message. Additive: one new table
-- and three new functions; no existing row, column or policy changes. Nothing reads or writes it
-- until the code of FA-A.21 is deployed and its switch is on.

create table public.inquiry_ai_summaries (
  inquiry_id        uuid        primary key references public.inquiries(id) on delete cascade,

  -- The summary, in Polish. NULL until the first pass has succeeded.
  headline          text        check (char_length(headline) between 1 and 300),
  details           jsonb       check (jsonb_typeof(details) = 'object'),
  written_at        timestamptz,
  up_to_message_id  uuid        references public.messages(id) on delete set null,

  -- What the AI read about the trip. Never copied over the columns of `inquiries`.
  trip_location     text        check (char_length(trip_location) between 1 and 200),
  trip_party_size   integer     check (trip_party_size > 0),
  trip_days         integer     check (trip_days > 0),
  value_cents       bigint      check (value_cents > 0),
  value_currency    char(3)     check (value_currency ~ '^[A-Z]{3}$'),

  -- Order of the passes: a pass takes the next number before it reads the thread, and may save only
  -- over a lower one. So a higher number always means a thread read later.
  started_run       bigint      not null default 0,
  started_at        timestamptz,
  saved_run         bigint      not null default 0,
  read_at           timestamptz,

  constraint inquiry_ai_summaries_run_check     check (saved_run >= 0 and saved_run <= started_run),
  constraint inquiry_ai_summaries_value_check   check ((value_cents is null) = (value_currency is null)),
  constraint inquiry_ai_summaries_written_check check (
    (headline is null) = (written_at is null)
    and (details is null) = (written_at is null)
    and (read_at is null) = (written_at is null)
  )
);

create index inquiry_ai_summaries_up_to_message_idx on public.inquiry_ai_summaries (up_to_message_id);

comment on table public.inquiry_ai_summaries is
  'AI summary of an inquiry and what the AI read about the trip (FA-A.21). Written by the engine after every message; service role only.';
comment on column public.inquiry_ai_summaries.details is
  '{"agreed": [text], "missing": [text], "next_step": text|null}, in Polish.';
comment on column public.inquiry_ai_summaries.up_to_message_id is
  'The last message the summary covers; NULL when it was written from the form alone.';
comment on column public.inquiry_ai_summaries.read_at is
  'When the pass that wrote the summary began reading the thread. A message later than this is not covered.';

-- Guides, anglers and anonymous visitors read nothing here, an admin session neither: the panels
-- read through the service client after their own guard.
alter table public.inquiry_ai_summaries enable row level security;
revoke all on table public.inquiry_ai_summaries from public, anon, authenticated;
grant select, insert, update, delete on table public.inquiry_ai_summaries to service_role;

create policy "service_role full access on inquiry_ai_summaries"
  on public.inquiry_ai_summaries for all to service_role using (true) with check (true);

-- ─── Which open inquiries still wait for a pass ─────────────────────────────────────────────────
--
-- Open, with something newer than the summary covers. Five minutes of quiet leave the message to the
-- pass its own path starts; ten minutes after a start leave a running pass alone; three passes in a
-- row without a save stop the retries until a message starts one again.
create function public.inquiry_ai_is_due(p_inquiry_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.inquiries i
    left join public.inquiry_ai_summaries s on s.inquiry_id = i.id
    cross join lateral (
      select greatest(i.created_at, max(m.created_at), max(m.occurred_at)) as at
      from public.messages m
      where m.inquiry_id = i.id
        and m.status <> 'draft'
        and m.occurred_at <= now()
    ) last
    where i.id = p_inquiry_id
      and i.status in ('new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment')
      and last.at < now() - interval '5 minutes'
      and (s.read_at is null or last.at > s.read_at)
      and (s.started_at is null or s.started_at < now() - interval '10 minutes')
      and coalesce(s.started_run - s.saved_run, 0) < 3
  );
$$;

create function public.inquiry_ai_due(p_limit integer)
returns setof uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select i.id
  from public.inquiries i
  where public.inquiry_ai_is_due(i.id)
  order by i.created_at desc
  limit greatest(p_limit, 0);
$$;

-- Takes the next run number of an inquiry. With p_only_if_due it returns no row when the inquiry no
-- longer waits, so two overlapping batches cannot both take it: the second waits for the row lock
-- and then sees the first one's start.
create function public.inquiry_ai_begin(p_inquiry_id uuid, p_only_if_due boolean default false)
returns table (run bigint, read_at timestamptz)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  insert into public.inquiry_ai_summaries (inquiry_id)
  values (p_inquiry_id)
  on conflict (inquiry_id) do nothing;

  perform 1 from public.inquiry_ai_summaries s where s.inquiry_id = p_inquiry_id for update;

  if p_only_if_due and not public.inquiry_ai_is_due(p_inquiry_id) then
    return;
  end if;

  return query
    update public.inquiry_ai_summaries s
    set started_run = s.started_run + 1,
        started_at  = clock_timestamp()
    where s.inquiry_id = p_inquiry_id
    returning s.started_run, s.started_at;
end;
$$;

revoke all on function public.inquiry_ai_is_due(uuid)         from public, anon, authenticated;
revoke all on function public.inquiry_ai_due(integer)         from public, anon, authenticated;
revoke all on function public.inquiry_ai_begin(uuid, boolean) from public, anon, authenticated;
grant execute on function public.inquiry_ai_is_due(uuid)         to service_role;
grant execute on function public.inquiry_ai_due(integer)         to service_role;
grant execute on function public.inquiry_ai_begin(uuid, boolean) to service_role;
