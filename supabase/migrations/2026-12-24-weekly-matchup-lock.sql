-- Run once in the Supabase SQL editor, after 2026-12-24-server-pick-lock.sql.
-- Works with the site as already deployed.
-- Matchup Pick'Em locked on matchup_picks.lock_at, a value the browser sends,
-- so a request with a made-up future lock could add or change a pick after the
-- week locked. The lock now comes from nfl_games, which members can't write.
-- Saved picks aren't touched.

-- 1) Commissioner extensions for Matchup Pick'Em only. No policies: members
-- can't touch it. Set it together with MATCHUP_LOCK_OVERRIDES in src/lib/matchups.ts.
create table if not exists matchup_lock_overrides (
  season int not null,
  week int not null,
  lock_at timestamptz not null,
  primary key (season, week)
);
alter table matchup_lock_overrides enable row level security;
revoke all on matchup_lock_overrides from anon, authenticated;
insert into matchup_lock_overrides values (2026, 9, '2026-11-06T02:00Z') on conflict do nothing;

-- 2) When a matchup locks: the week's first NFL kickoff, or its extension.
-- Null if the week has no kickoffs on file, or if the matchup id
-- ("season-week-home-away") names another week. The site scores by that id, so
-- a finished week's matchup must not get in under a week that is still open.
create or replace function matchup_pick_lock(p_season int, p_week int, p_matchup_id text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select lock_at from matchup_lock_overrides where season = p_season and week = p_week),
    (select min(coalesce(lock_override, kickoff)) from nfl_games where season = p_season and week = p_week)
  )
  where p_matchup_id ~ format('^%s-%s-[0-9]+-[0-9]+$', p_season, p_week);
$$;

-- Replace whatever lock the browser sent with the real one.
create or replace function stamp_matchup_lock() returns trigger
language plpgsql set search_path = public as $$
begin
  new.lock_at := matchup_pick_lock(new.season, new.week, new.matchup_id);
  if new.lock_at is null then
    raise exception 'no lock time on file for matchup % in week %', new.matchup_id, new.week;
  end if;
  return new;
end $$;
drop trigger if exists matchup_picks_stamp_lock on matchup_picks;
create trigger matchup_picks_stamp_lock before insert or update on matchup_picks
  for each row execute function stamp_matchup_lock();

-- 3) The policies ask matchup_pick_lock, never the row's own lock_at. A null
-- lock counts as "no".
drop policy if exists "own matchup picks insert" on matchup_picks;
create policy "own matchup picks insert"
  on matchup_picks for insert
  with check (member_id = auth.uid() and matchup_pick_lock(season, week, matchup_id) > now());
drop policy if exists "own matchup picks update" on matchup_picks;
create policy "own matchup picks update"
  on matchup_picks for update
  using (member_id = auth.uid() and matchup_pick_lock(season, week, matchup_id) > now())
  with check (member_id = auth.uid() and matchup_pick_lock(season, week, matchup_id) > now());
