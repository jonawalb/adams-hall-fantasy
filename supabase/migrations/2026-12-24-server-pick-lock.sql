-- Run once in the Supabase SQL editor. Works with the site as already deployed.
-- NFL picks locked on picks.kickoff, a value the browser sends, so a request
-- with a made-up future kickoff could add or change a pick after the game
-- started. The lock now comes from nfl_games, which members can't write.

-- 1) Kickoff times the server trusts. No policies: members can't touch it.
create table if not exists nfl_games (
  game_id text primary key, -- ESPN scoreboard event id
  season int not null,
  week int not null,
  kickoff timestamptz not null,
  -- Commissioner extension. Set it together with LOCK_EXTENSIONS in src/lib/pickem.ts.
  lock_override timestamptz
);
create index if not exists nfl_games_week_idx on nfl_games (season, week);
alter table nfl_games enable row level security;
revoke all on nfl_games from anon, authenticated;

-- Weeks 1-16 from data/nfl/slate.json. Later weeks come from sync_nfl_games().
insert into nfl_games (game_id, season, week, kickoff) values
  ('401872656', 2026, 1, '2026-09-10T00:20Z'),
  ('401872657', 2026, 1, '2026-09-11T00:35Z'),
  ('401872925', 2026, 1, '2026-09-13T17:00Z'),
  ('401872923', 2026, 1, '2026-09-13T17:00Z'),
  ('401872924', 2026, 1, '2026-09-13T17:00Z'),
  ('401872659', 2026, 1, '2026-09-13T17:00Z'),
  ('401872658', 2026, 1, '2026-09-13T17:00Z'),
  ('401872661', 2026, 1, '2026-09-13T17:00Z'),
  ('401872922', 2026, 1, '2026-09-13T17:00Z'),
  ('401872660', 2026, 1, '2026-09-13T17:00Z'),
  ('401872928', 2026, 1, '2026-09-13T20:25Z'),
  ('401872927', 2026, 1, '2026-09-13T20:25Z'),
  ('401872929', 2026, 1, '2026-09-13T20:25Z'),
  ('401872926', 2026, 1, '2026-09-13T20:25Z'),
  ('401872930', 2026, 1, '2026-09-14T00:20Z'),
  ('401872931', 2026, 1, '2026-09-15T00:15Z'),
  ('401872932', 2026, 2, '2026-09-18T00:15Z'),
  ('401872933', 2026, 2, '2026-09-20T17:00Z'),
  ('401872937', 2026, 2, '2026-09-20T17:00Z'),
  ('401872939', 2026, 2, '2026-09-20T17:00Z'),
  ('401872946', 2026, 2, '2026-09-20T17:00Z'),
  ('401872936', 2026, 2, '2026-09-20T17:00Z'),
  ('401872935', 2026, 2, '2026-09-20T17:00Z'),
  ('401872938', 2026, 2, '2026-09-20T17:00Z'),
  ('401872934', 2026, 2, '2026-09-20T17:00Z'),
  ('401872940', 2026, 2, '2026-09-20T20:05Z'),
  ('401872941', 2026, 2, '2026-09-20T20:05Z'),
  ('401872944', 2026, 2, '2026-09-20T20:25Z'),
  ('401872943', 2026, 2, '2026-09-20T20:25Z'),
  ('401872942', 2026, 2, '2026-09-20T20:25Z'),
  ('401872945', 2026, 2, '2026-09-21T00:20Z'),
  ('401872947', 2026, 2, '2026-09-22T00:15Z'),
  ('401872948', 2026, 3, '2026-09-25T00:15Z'),
  ('401872953', 2026, 3, '2026-09-27T17:00Z'),
  ('401872949', 2026, 3, '2026-09-27T17:00Z'),
  ('401872954', 2026, 3, '2026-09-27T17:00Z'),
  ('401872951', 2026, 3, '2026-09-27T17:00Z'),
  ('401872952', 2026, 3, '2026-09-27T17:00Z'),
  ('401872956', 2026, 3, '2026-09-27T17:00Z'),
  ('401872950', 2026, 3, '2026-09-27T17:00Z'),
  ('401872955', 2026, 3, '2026-09-27T17:00Z'),
  ('401872957', 2026, 3, '2026-09-27T17:00Z'),
  ('401872958', 2026, 3, '2026-09-27T20:05Z'),
  ('401872959', 2026, 3, '2026-09-27T20:05Z'),
  ('401872960', 2026, 3, '2026-09-27T20:25Z'),
  ('401872961', 2026, 3, '2026-09-27T20:25Z'),
  ('401872962', 2026, 3, '2026-09-28T00:20Z'),
  ('401872963', 2026, 3, '2026-09-29T00:15Z'),
  ('401872964', 2026, 4, '2026-10-02T00:15Z'),
  ('401872965', 2026, 4, '2026-10-04T13:30Z'),
  ('401872971', 2026, 4, '2026-10-04T17:00Z'),
  ('401872972', 2026, 4, '2026-10-04T17:00Z'),
  ('401872969', 2026, 4, '2026-10-04T17:00Z'),
  ('401872966', 2026, 4, '2026-10-04T17:00Z'),
  ('401872970', 2026, 4, '2026-10-04T17:00Z'),
  ('401872968', 2026, 4, '2026-10-04T17:00Z'),
  ('401872973', 2026, 4, '2026-10-04T17:00Z'),
  ('401872967', 2026, 4, '2026-10-04T17:00Z'),
  ('401872974', 2026, 4, '2026-10-04T20:05Z'),
  ('401872976', 2026, 4, '2026-10-04T20:25Z'),
  ('401872975', 2026, 4, '2026-10-04T20:25Z'),
  ('401872977', 2026, 4, '2026-10-04T20:25Z'),
  ('401872978', 2026, 4, '2026-10-05T00:20Z'),
  ('401872979', 2026, 4, '2026-10-06T00:15Z'),
  ('401872980', 2026, 5, '2026-10-09T00:15Z'),
  ('401872981', 2026, 5, '2026-10-11T13:30Z'),
  ('401872990', 2026, 5, '2026-10-11T17:00Z'),
  ('401872984', 2026, 5, '2026-10-11T17:00Z'),
  ('401872982', 2026, 5, '2026-10-11T17:00Z'),
  ('401872986', 2026, 5, '2026-10-11T17:00Z'),
  ('401872987', 2026, 5, '2026-10-11T17:00Z'),
  ('401872983', 2026, 5, '2026-10-11T17:00Z'),
  ('401872985', 2026, 5, '2026-10-11T17:00Z'),
  ('401872988', 2026, 5, '2026-10-11T17:00Z'),
  ('401872989', 2026, 5, '2026-10-11T20:05Z'),
  ('401872991', 2026, 5, '2026-10-11T20:25Z'),
  ('401872992', 2026, 5, '2026-10-11T20:25Z'),
  ('401872993', 2026, 5, '2026-10-12T00:20Z'),
  ('401872994', 2026, 5, '2026-10-13T00:15Z'),
  ('401872995', 2026, 6, '2026-10-16T00:15Z'),
  ('401872996', 2026, 6, '2026-10-18T13:30Z'),
  ('401872999', 2026, 6, '2026-10-18T17:00Z'),
  ('401872997', 2026, 6, '2026-10-18T17:00Z'),
  ('401873003', 2026, 6, '2026-10-18T17:00Z'),
  ('401873001', 2026, 6, '2026-10-18T17:00Z'),
  ('401873000', 2026, 6, '2026-10-18T17:00Z'),
  ('401872998', 2026, 6, '2026-10-18T17:00Z'),
  ('401873002', 2026, 6, '2026-10-18T17:00Z'),
  ('401873004', 2026, 6, '2026-10-18T20:05Z'),
  ('401873006', 2026, 6, '2026-10-18T20:25Z'),
  ('401873005', 2026, 6, '2026-10-18T20:25Z'),
  ('401873007', 2026, 6, '2026-10-19T00:20Z'),
  ('401873008', 2026, 6, '2026-10-20T00:15Z'),
  ('401873010', 2026, 7, '2026-10-23T00:15Z'),
  ('401873011', 2026, 7, '2026-10-25T13:30Z'),
  ('401873017', 2026, 7, '2026-10-25T17:00Z'),
  ('401873013', 2026, 7, '2026-10-25T17:00Z'),
  ('401873014', 2026, 7, '2026-10-25T17:00Z'),
  ('401873015', 2026, 7, '2026-10-25T17:00Z'),
  ('401873018', 2026, 7, '2026-10-25T17:00Z'),
  ('401873012', 2026, 7, '2026-10-25T17:00Z'),
  ('401873016', 2026, 7, '2026-10-25T17:00Z'),
  ('401873019', 2026, 7, '2026-10-25T20:05Z'),
  ('401873020', 2026, 7, '2026-10-25T20:25Z'),
  ('401873021', 2026, 7, '2026-10-25T20:25Z'),
  ('401873022', 2026, 7, '2026-10-26T00:20Z'),
  ('401873009', 2026, 7, '2026-10-27T00:15Z'),
  ('401873023', 2026, 8, '2026-10-30T00:15Z'),
  ('401873026', 2026, 8, '2026-11-01T18:00Z'),
  ('401873031', 2026, 8, '2026-11-01T18:00Z'),
  ('401873024', 2026, 8, '2026-11-01T18:00Z'),
  ('401873030', 2026, 8, '2026-11-01T18:00Z'),
  ('401873029', 2026, 8, '2026-11-01T18:00Z'),
  ('401873027', 2026, 8, '2026-11-01T18:00Z'),
  ('401873025', 2026, 8, '2026-11-01T18:00Z'),
  ('401873028', 2026, 8, '2026-11-01T18:00Z'),
  ('401873032', 2026, 8, '2026-11-01T21:05Z'),
  ('401873033', 2026, 8, '2026-11-01T21:25Z'),
  ('401873034', 2026, 8, '2026-11-01T21:25Z'),
  ('401873035', 2026, 8, '2026-11-02T01:20Z'),
  ('401873036', 2026, 8, '2026-11-03T01:15Z'),
  ('401873037', 2026, 9, '2026-11-06T01:15Z'),
  ('401873038', 2026, 9, '2026-11-08T14:30Z'),
  ('401873040', 2026, 9, '2026-11-08T18:00Z'),
  ('401873045', 2026, 9, '2026-11-08T18:00Z'),
  ('401873042', 2026, 9, '2026-11-08T18:00Z'),
  ('401873039', 2026, 9, '2026-11-08T18:00Z'),
  ('401873044', 2026, 9, '2026-11-08T18:00Z'),
  ('401873043', 2026, 9, '2026-11-08T18:00Z'),
  ('401873041', 2026, 9, '2026-11-08T18:00Z'),
  ('401873046', 2026, 9, '2026-11-08T21:05Z'),
  ('401873049', 2026, 9, '2026-11-08T21:25Z'),
  ('401873047', 2026, 9, '2026-11-08T21:25Z'),
  ('401873048', 2026, 9, '2026-11-08T21:25Z'),
  ('401873050', 2026, 9, '2026-11-09T01:20Z'),
  ('401873051', 2026, 9, '2026-11-10T01:15Z'),
  ('401873052', 2026, 10, '2026-11-13T01:15Z'),
  ('401873053', 2026, 10, '2026-11-15T14:30Z'),
  ('401873058', 2026, 10, '2026-11-15T18:00Z'),
  ('401873056', 2026, 10, '2026-11-15T18:00Z'),
  ('401873060', 2026, 10, '2026-11-15T18:00Z'),
  ('401873057', 2026, 10, '2026-11-15T18:00Z'),
  ('401873059', 2026, 10, '2026-11-15T18:00Z'),
  ('401873055', 2026, 10, '2026-11-15T18:00Z'),
  ('401873054', 2026, 10, '2026-11-15T18:00Z'),
  ('401873062', 2026, 10, '2026-11-15T21:05Z'),
  ('401873061', 2026, 10, '2026-11-15T21:05Z'),
  ('401873063', 2026, 10, '2026-11-15T21:25Z'),
  ('401873064', 2026, 10, '2026-11-16T01:20Z'),
  ('401873065', 2026, 10, '2026-11-17T01:15Z'),
  ('401873066', 2026, 11, '2026-11-20T01:15Z'),
  ('401873070', 2026, 11, '2026-11-22T18:00Z'),
  ('401873071', 2026, 11, '2026-11-22T18:00Z'),
  ('401873073', 2026, 11, '2026-11-22T18:00Z'),
  ('401873072', 2026, 11, '2026-11-22T18:00Z'),
  ('401873067', 2026, 11, '2026-11-22T18:00Z'),
  ('401873076', 2026, 11, '2026-11-22T18:00Z'),
  ('401873068', 2026, 11, '2026-11-22T18:00Z'),
  ('401873074', 2026, 11, '2026-11-22T21:05Z'),
  ('401873075', 2026, 11, '2026-11-22T21:25Z'),
  ('401873069', 2026, 11, '2026-11-22T21:25Z'),
  ('401873077', 2026, 11, '2026-11-23T01:20Z'),
  ('401873078', 2026, 11, '2026-11-24T01:15Z'),
  ('401873079', 2026, 12, '2026-11-26T01:00Z'),
  ('401873081', 2026, 12, '2026-11-26T18:00Z'),
  ('401873080', 2026, 12, '2026-11-26T21:30Z'),
  ('401873082', 2026, 12, '2026-11-27T01:20Z'),
  ('401873083', 2026, 12, '2026-11-27T20:00Z'),
  ('401873087', 2026, 12, '2026-11-29T18:00Z'),
  ('401873088', 2026, 12, '2026-11-29T18:00Z'),
  ('401873089', 2026, 12, '2026-11-29T18:00Z'),
  ('401873084', 2026, 12, '2026-11-29T18:00Z'),
  ('401873090', 2026, 12, '2026-11-29T18:00Z'),
  ('401873085', 2026, 12, '2026-11-29T18:00Z'),
  ('401873093', 2026, 12, '2026-11-29T21:05Z'),
  ('401873092', 2026, 12, '2026-11-29T21:25Z'),
  ('401873091', 2026, 12, '2026-11-29T21:25Z'),
  ('401873086', 2026, 12, '2026-11-30T01:20Z'),
  ('401873094', 2026, 12, '2026-12-01T01:15Z'),
  ('401873096', 2026, 13, '2026-12-04T01:15Z'),
  ('401873098', 2026, 13, '2026-12-06T18:00Z'),
  ('401873100', 2026, 13, '2026-12-06T18:00Z'),
  ('401873097', 2026, 13, '2026-12-06T18:00Z'),
  ('401873102', 2026, 13, '2026-12-06T18:00Z'),
  ('401873099', 2026, 13, '2026-12-06T18:00Z'),
  ('401873095', 2026, 13, '2026-12-06T18:00Z'),
  ('401873101', 2026, 13, '2026-12-06T18:00Z'),
  ('401873103', 2026, 13, '2026-12-06T21:05Z'),
  ('401873104', 2026, 13, '2026-12-06T21:05Z'),
  ('401873106', 2026, 13, '2026-12-06T21:25Z'),
  ('401873105', 2026, 13, '2026-12-06T21:25Z'),
  ('401873107', 2026, 13, '2026-12-07T01:20Z'),
  ('401873108', 2026, 13, '2026-12-08T01:15Z'),
  ('401873109', 2026, 14, '2026-12-11T01:15Z'),
  ('401873119', 2026, 14, '2026-12-13T18:00Z'),
  ('401873110', 2026, 14, '2026-12-13T18:00Z'),
  ('401873117', 2026, 14, '2026-12-13T18:00Z'),
  ('401873111', 2026, 14, '2026-12-13T18:00Z'),
  ('401873112', 2026, 14, '2026-12-13T18:00Z'),
  ('401873114', 2026, 14, '2026-12-13T18:00Z'),
  ('401873113', 2026, 14, '2026-12-13T18:00Z'),
  ('401873115', 2026, 14, '2026-12-13T18:00Z'),
  ('401873116', 2026, 14, '2026-12-13T18:00Z'),
  ('401873118', 2026, 14, '2026-12-13T21:05Z'),
  ('401873120', 2026, 14, '2026-12-13T21:25Z'),
  ('401873121', 2026, 14, '2026-12-13T21:25Z'),
  ('401873122', 2026, 14, '2026-12-14T01:20Z'),
  ('401873123', 2026, 14, '2026-12-15T01:15Z'),
  ('401873124', 2026, 15, '2026-12-18T01:15Z'),
  ('401873125', 2026, 15, '2026-12-19T22:00Z'),
  ('401873126', 2026, 15, '2026-12-20T01:20Z'),
  ('401873133', 2026, 15, '2026-12-20T18:00Z'),
  ('401873131', 2026, 15, '2026-12-20T18:00Z'),
  ('401873130', 2026, 15, '2026-12-20T18:00Z'),
  ('401873128', 2026, 15, '2026-12-20T18:00Z'),
  ('401873134', 2026, 15, '2026-12-20T18:00Z'),
  ('401873127', 2026, 15, '2026-12-20T18:00Z'),
  ('401873129', 2026, 15, '2026-12-20T18:00Z'),
  ('401873132', 2026, 15, '2026-12-20T18:00Z'),
  ('401873135', 2026, 15, '2026-12-20T21:05Z'),
  ('401873137', 2026, 15, '2026-12-20T21:25Z'),
  ('401873136', 2026, 15, '2026-12-20T21:25Z'),
  ('401873138', 2026, 15, '2026-12-21T01:20Z'),
  ('401873139', 2026, 15, '2026-12-22T01:15Z'),
  ('401873140', 2026, 16, '2026-12-25T01:15Z'),
  ('401873141', 2026, 16, '2026-12-25T18:00Z'),
  ('401873142', 2026, 16, '2026-12-25T21:30Z'),
  ('401873143', 2026, 16, '2026-12-26T01:15Z'),
  ('401873145', 2026, 16, '2026-12-26T21:30Z'),
  ('401873147', 2026, 16, '2026-12-27T01:00Z'),
  ('401873146', 2026, 16, '2026-12-27T18:00Z'),
  ('401873150', 2026, 16, '2026-12-27T18:00Z'),
  ('401873148', 2026, 16, '2026-12-27T18:00Z'),
  ('401873151', 2026, 16, '2026-12-27T18:00Z'),
  ('401873144', 2026, 16, '2026-12-27T18:00Z'),
  ('401873149', 2026, 16, '2026-12-27T18:00Z'),
  ('401873152', 2026, 16, '2026-12-27T21:05Z'),
  ('401873153', 2026, 16, '2026-12-27T21:25Z'),
  ('401873154', 2026, 16, '2026-12-28T01:20Z'),
  ('401873155', 2026, 16, '2026-12-29T01:15Z')
on conflict (game_id) do nothing;
update nfl_games set lock_override = '2026-10-30T01:00Z' where game_id = '401873023';

-- 2) When a pick locks. Null if the game, season and week don't belong together.
create or replace function nfl_pick_lock(p_season int, p_week int, p_game_id text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce(lock_override, kickoff) from nfl_games
  where game_id = p_game_id and season = p_season and week = p_week;
$$;

-- Replace whatever kickoff the browser sent with the real lock time.
create or replace function stamp_pick_kickoff() returns trigger
language plpgsql set search_path = public as $$
begin
  new.kickoff := nfl_pick_lock(new.season, new.week, new.game_id);
  if new.kickoff is null then
    raise exception 'no kickoff time on file for game % in week %', new.game_id, new.week;
  end if;
  return new;
end $$;
drop trigger if exists picks_stamp_kickoff on picks;
create trigger picks_stamp_kickoff before insert or update on picks
  for each row execute function stamp_pick_kickoff();

-- 3) The policies ask nfl_games, never the row's own kickoff. An unknown game
-- gives null, which RLS treats as "no".
drop policy if exists "own picks insert" on picks;
create policy "own picks insert"
  on picks for insert
  with check (member_id = auth.uid() and nfl_pick_lock(season, week, game_id) > now());
drop policy if exists "own picks update before kickoff" on picks;
create policy "own picks update before kickoff"
  on picks for update
  using (member_id = auth.uid() and nfl_pick_lock(season, week, game_id) > now())
  with check (member_id = auth.uid() and nfl_pick_lock(season, week, game_id) > now());
-- Same clock for revealing picks, so a rescheduled game can't show them early.
drop policy if exists "picks readable by members" on picks;
create policy "picks readable by members"
  on picks for select
  using (auth.uid() is not null and (
    member_id = auth.uid() or coalesce(nfl_pick_lock(season, week, game_id), kickoff) <= now()
  ));

-- 4) Keep nfl_games current from ESPN (new weeks, flexed games). pg_net answers
-- after the transaction, so each run saves the last run's answers and asks again.
create table if not exists nfl_sync_requests (
  request_id bigint primary key,
  created_at timestamptz not null default now()
);
alter table nfl_sync_requests enable row level security;
revoke all on nfl_sync_requests from anon, authenticated;

create or replace function sync_nfl_games() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  body jsonb;
  yr int := extract(year from now() - interval '2 months'); -- January belongs to last year's season
begin
  for r in
    select q.request_id, h.status_code, h.content
    from nfl_sync_requests q join net._http_response h on h.id = q.request_id
    order by q.request_id
  loop
    begin
      if r.status_code = 200 then
        body := r.content::jsonb;
        if body #>> '{season,type}' = '2' then -- regular season only
          insert into nfl_games (game_id, season, week, kickoff)
          select e ->> 'id', (body #>> '{season,year}')::int, (body #>> '{week,number}')::int, (e ->> 'date')::timestamptz
          from jsonb_array_elements(body -> 'events') e
          on conflict (game_id) do update
            set season = excluded.season, week = excluded.week, kickoff = excluded.kickoff
            -- Once a game has started, its lock never moves.
            where nfl_games.kickoff > now();
        end if;
      else
        raise warning 'sync_nfl_games: ESPN answered %', r.status_code;
      end if;
    exception when others then
      raise warning 'sync_nfl_games: %', sqlerrm; -- one bad answer shouldn't stop the rest
    end;
    delete from nfl_sync_requests where request_id = r.request_id;
  end loop;
  delete from nfl_sync_requests where created_at < now() - interval '1 day';

  -- The week being played and the one after it.
  insert into nfl_sync_requests (request_id)
  select net.http_get(
    url := format('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&dates=%s&week=%s', yr, w.week),
    headers := '{"User-Agent": "Mozilla/5.0", "Accept": "application/json"}'::jsonb,
    timeout_milliseconds := 15000
  )
  from (
    select n as week from generate_series(1, 18) n
    where coalesce((select max(g.kickoff) from nfl_games g where g.season = yr and g.week = n), 'infinity') > now() - interval '1 day'
    order by n limit 2
  ) w;
end $$;
revoke execute on function sync_nfl_games() from public, anon, authenticated;

select cron.schedule('sync-nfl-games', '*/15 * * * *', 'select sync_nfl_games()');
select sync_nfl_games(); -- first request now; the next run saves the answers
