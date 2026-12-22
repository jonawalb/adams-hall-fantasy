-- Approved and run 2026-12-22. Sends phone notifications to league members.
-- The pick-deadline-check and reminder-cleanup cron jobs have called these two
-- functions since Sept 8, but they were never created, so no reminder ever went out.
create table if not exists nfl_weeks (
  season int not null,
  week int not null,
  first_kickoff timestamptz not null,
  primary key (season, week)
);
insert into nfl_weeks values
  (2026, 16, '2026-12-25T01:15Z'),
  (2026, 17, '2027-01-01T01:15Z') -- add Week 18 once the NFL sets its kickoff times
on conflict do nothing;
create table if not exists pick_reminders (
  season int not null,
  week int not null,
  member_id uuid not null references members (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (season, week, member_id)
);
alter table nfl_weeks enable row level security;
alter table pick_reminders enable row level security;

-- One reminder per member per week, in the last 6 hours before the first
-- kickoff, only to members with notifications on and no NFL picks in.
create or replace function check_pick_deadlines() returns void
language plpgsql security definer set search_path = public as $$
declare
  wk nfl_weeks;
  late uuid[];
  func_url text;
  service_key text;
begin
  select * into wk from nfl_weeks
    where first_kickoff > now() and first_kickoff <= now() + interval '6 hours'
    order by first_kickoff limit 1;
  if wk is null then return; end if;
  select decrypted_secret into func_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into service_key from vault.decrypted_secrets where name = 'service_role_key';
  if func_url is null or service_key is null then return; end if;

  with due as (
    insert into pick_reminders (season, week, member_id)
    select distinct wk.season, wk.week, s.member_id
    from push_subscriptions s
    where not exists (select 1 from picks p where p.member_id = s.member_id and p.season = wk.season and p.week = wk.week)
    on conflict do nothing
    returning member_id
  )
  select array_agg(member_id) into late from due;
  if late is null then return; end if;

  perform net.http_post(
    url := func_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || service_key),
    body := jsonb_build_object(
      'title', 'Pick, you fucking wuss',
      'body', 'Week ' || wk.week || ' locks at ' || to_char(wk.first_kickoff at time zone 'America/New_York', 'FMHH12:MI AM') || ' ET and you have nothing in.',
      'url', '/pickem/',
      'member_ids', to_jsonb(late)
    )
  );
end $$;

create or replace function cleanup_old_reminders() returns void
language sql security definer set search_path = public as $$
  delete from pick_reminders where sent_at < now() - interval '60 days';
$$;
revoke execute on function check_pick_deadlines() from public, anon, authenticated;
revoke execute on function cleanup_old_reminders() from public, anon, authenticated;
