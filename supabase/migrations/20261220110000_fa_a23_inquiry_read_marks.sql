-- FA-A.23 — what each person of the team has read in the new panel.
--
-- Additive: two new tables, no existing row, column or policy changes. Nothing reads or writes them
-- until the code of FA-A.23 is deployed.

-- One row per person, written the first time that person opens the Inquiries list. What arrived earlier
-- counts as read, so nothing is lit on the day of the launch, nor for a new member of the team.
create table public.inquiry_read_starts (
  user_id     uuid        primary key references auth.users(id) on delete cascade,
  started_at  timestamptz not null default now()
);

-- One row per inquiry and person: read up to here. Moves only forward.
create table public.inquiry_read_marks (
  inquiry_id    uuid        not null references public.inquiries(id) on delete cascade,
  user_id       uuid        not null references auth.users(id) on delete cascade,
  seen_through  timestamptz not null,
  primary key (inquiry_id, user_id)
);

create index inquiry_read_marks_user_idx on public.inquiry_read_marks (user_id);

comment on table public.inquiry_read_starts is
  'When a person first opened the Inquiries list of the new panel (FA-A.23); anything that arrived earlier is not unread for them. Service role only.';
comment on table public.inquiry_read_marks is
  'How far each person has read an inquiry in the new panel (FA-A.23). Service role only.';
comment on column public.inquiry_read_marks.seen_through is
  'messages.created_at (when it reached us, not when it was written) of the newest message that was on the screen, or the arrival of the inquiry.';

-- Guides, anglers and anonymous visitors read and write nothing here, an admin session neither: the
-- panel goes through the service client after its own guard, always with the id of the session.
alter table public.inquiry_read_starts enable row level security;
alter table public.inquiry_read_marks  enable row level security;
revoke all on table public.inquiry_read_starts, public.inquiry_read_marks from public, anon, authenticated;
grant select, insert, update, delete on table public.inquiry_read_starts, public.inquiry_read_marks to service_role;

create policy "service_role full access on inquiry_read_starts"
  on public.inquiry_read_starts for all to service_role using (true) with check (true);
create policy "service_role full access on inquiry_read_marks"
  on public.inquiry_read_marks for all to service_role using (true) with check (true);
