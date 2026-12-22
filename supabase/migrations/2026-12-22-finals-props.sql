-- Championship prop card: one row per member, hidden until the first Week 17
-- kickoff, then public. Same rules as brackets.
create table if not exists prop_picks (
  id bigint generated always as identity primary key,
  season int not null,
  member_id uuid not null references members (id) on delete cascade,
  picks jsonb not null check (jsonb_typeof(picks) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season, member_id)
);
create or replace function prop_lock(p_season int) returns timestamptz
language sql immutable as $$
  select case when p_season = 2026 then timestamptz '2027-01-01T01:15Z' end; -- Thu Dec 31, 8:15 PM ET
$$;
alter table prop_picks enable row level security;
drop policy if exists "props readable after lock" on prop_picks;
create policy "props readable after lock" on prop_picks for select
  using (auth.uid() is not null and (member_id = auth.uid() or prop_lock(season) <= now()));
drop policy if exists "own props insert" on prop_picks;
create policy "own props insert" on prop_picks for insert
  with check (member_id = auth.uid() and prop_lock(season) > now());
drop policy if exists "own props update" on prop_picks;
create policy "own props update" on prop_picks for update
  using (member_id = auth.uid() and prop_lock(season) > now())
  with check (member_id = auth.uid() and prop_lock(season) > now());
drop trigger if exists prop_picks_touch on prop_picks;
create trigger prop_picks_touch before update on prop_picks
  for each row execute function touch_updated_at();
