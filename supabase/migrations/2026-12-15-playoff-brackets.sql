-- Run once in the Supabase SQL editor (or `supabase db query --linked -f`).
-- Playoff Bracket Challenge: every member fills out the whole fantasy playoff
-- bracket before the first NFL kickoff of the first playoff week. Brackets are
-- private until lock (no copying), then everyone's is visible. Who has and
-- hasn't submitted is public the whole time via bracket_entrants().
create table if not exists brackets (
  id bigint generated always as identity primary key,
  season int not null,
  member_id uuid not null references members (id) on delete cascade,
  -- ESPN team ids: {"q1","q2","s1","s2","champ"}
  picks jsonb not null check (picks ?& array['q1', 'q2', 's1', 's2', 'champ']),
  tiebreak int check (tiebreak between 0 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season, member_id)
);

-- Server-fixed lock so the browser can't move it.
create or replace function bracket_lock(p_season int) returns timestamptz
language sql immutable as $$
  select case when p_season = 2026 then timestamptz '2026-12-18T01:15Z' end; -- SF @ LAC, Thu 8:15 PM ET
$$;

-- Member ids with a bracket in, readable before lock without exposing picks.
create or replace function bracket_entrants(p_season int) returns setof uuid
language sql stable security definer set search_path = public as $$
  select member_id from brackets where season = p_season and auth.uid() is not null;
$$;
grant execute on function bracket_entrants(int) to authenticated;

alter table brackets enable row level security;
drop policy if exists "brackets readable after lock" on brackets;
create policy "brackets readable after lock"
  on brackets for select
  using (auth.uid() is not null and (member_id = auth.uid() or bracket_lock(season) <= now()));
drop policy if exists "own bracket insert" on brackets;
create policy "own bracket insert"
  on brackets for insert
  with check (member_id = auth.uid() and bracket_lock(season) > now());
drop policy if exists "own bracket update" on brackets;
create policy "own bracket update"
  on brackets for update
  using (member_id = auth.uid() and bracket_lock(season) > now())
  with check (member_id = auth.uid() and bracket_lock(season) > now());
drop trigger if exists brackets_touch on brackets;
create trigger brackets_touch before update on brackets
  for each row execute function touch_updated_at();
