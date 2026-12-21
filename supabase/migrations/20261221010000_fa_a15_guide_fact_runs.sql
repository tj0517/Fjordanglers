-- FA-A.15 — a record of every run that reads a guide's conversations and proposes field values.
--
-- Why: the guide card shows the date of the last run, also when it found nothing, and every run
-- costs model tokens that must be known afterwards (tj, 2026-12-21). The proposals themselves go to
-- guide_field_values / guide_price_entries through the FA-A.10 functions; this table holds only the
-- run: when, by whom, how it ended, what it wrote and rejected, tokens and cost.
--
-- Additive: one table and two functions; no existing row, column, policy or function changes.
-- Undo = drop the two functions and the table; no other table refers to it.
--
-- Access: RLS on, no policy, every privilege of anon / authenticated revoked, as the FA-A.10 tables.
-- Written only by the functions below (SECURITY INVOKER, search_path '', EXECUTE for service_role),
-- each of which writes its audit_log row in the same transaction.

create table public.guide_fact_runs (
  id                uuid        primary key default gen_random_uuid(),
  guide_id          uuid        not null references public.guides(id) on delete cascade,
  started_by        uuid        references auth.users(id) on delete set null,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz,
  status            text        not null default 'running' check (status in ('running', 'done', 'failed')),
  -- The model that read the conversations; NULL until the run ends or when it made no call.
  model             text,
  proposals_written integer     not null default 0 check (proposals_written >= 0),
  quotes_rejected   integer     not null default 0 check (quotes_rejected >= 0),
  input_tokens      bigint      not null default 0 check (input_tokens >= 0),
  output_tokens     bigint      not null default 0 check (output_tokens >= 0),
  -- Millionths of the currency unit: one guide's run costs cents or less, which whole cents would round away.
  cost_micros       bigint      not null default 0 check (cost_micros >= 0),
  cost_currency     char(3)     not null default 'USD' check (cost_currency ~ '^[A-Z]{3}$'),
  -- What went wrong, never a message's text.
  failure           text,

  constraint guide_fact_runs_finished_shape check ((status = 'running') = (finished_at is null)),
  constraint guide_fact_runs_failure_shape  check ((status = 'failed') = (failure is not null))
);

create index guide_fact_runs_guide_idx on public.guide_fact_runs (guide_id, started_at desc);

alter table public.guide_fact_runs enable row level security;
revoke all on public.guide_fact_runs from anon, authenticated;

comment on table public.guide_fact_runs is
  'Runs of the AI that reads a guide''s conversations and proposes field values (FA-A.15): when, by whom, outcome, proposals written, quotes rejected, tokens and cost (integer millionths of cost_currency). Server-only: RLS on, no policy; written by guide_fact_run_start / guide_fact_run_finish.';

-- A run begins. Returns its id.
create function public.guide_fact_run_start(p_guide_id uuid, p_actor uuid)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_row public.guide_fact_runs;
begin
  insert into public.guide_fact_runs (guide_id, started_by)
  values (p_guide_id, p_actor)
  returning * into v_row;

  insert into public.audit_log (table_name, operation, record_id, new_data, changed_by)
  values ('guide_fact_runs', 'INSERT', v_row.id, to_jsonb(v_row), p_actor);
  return v_row.id;
end $$;

-- A running run ends, once: a second finish raises 55000, as a second decision does in FA-A.10.
create function public.guide_fact_run_finish(
  p_id uuid, p_status text, p_model text, p_proposals_written integer, p_quotes_rejected integer,
  p_input_tokens bigint, p_output_tokens bigint, p_cost_micros bigint, p_failure text default null
) returns void
language plpgsql set search_path = '' as $$
declare
  v_old public.guide_fact_runs;
  v_new public.guide_fact_runs;
begin
  select * into strict v_old from public.guide_fact_runs where id = p_id for update;
  if v_old.status <> 'running' then
    raise exception 'run % has already ended', p_id using errcode = '55000';
  end if;

  update public.guide_fact_runs set
    status            = p_status,
    finished_at       = now(),
    model             = p_model,
    proposals_written = p_proposals_written,
    quotes_rejected   = p_quotes_rejected,
    input_tokens      = p_input_tokens,
    output_tokens     = p_output_tokens,
    cost_micros       = p_cost_micros,
    failure           = p_failure
  where id = p_id
  returning * into v_new;

  insert into public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  values ('guide_fact_runs', 'UPDATE', p_id, to_jsonb(v_old), to_jsonb(v_new), v_old.started_by);
end $$;

revoke all on function public.guide_fact_run_start(uuid, uuid) from public, anon, authenticated;
revoke all on function public.guide_fact_run_finish(uuid, text, text, integer, integer, bigint, bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.guide_fact_run_start(uuid, uuid) to service_role;
grant execute on function public.guide_fact_run_finish(uuid, text, text, integer, integer, bigint, bigint, bigint, text) to service_role;
