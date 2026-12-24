// Runs the real migrations in an in-process Postgres and tries to cheat.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const ME = "00000000-0000-0000-0000-000000000001";
const RIVAL = "00000000-0000-0000-0000-000000000002";
const FAR_FUTURE = "2099-01-01T00:00Z";
const migration = (name) => fs.readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");

// The parts of Supabase the migrations touch, plus the tables from schema.sql.
const BASE = `
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  create schema cron;
  create table cron.job (name text, schedule text, command text);
  create function cron.schedule(text, text, text) returns void language sql as $$ insert into cron.job values ($1, $2, $3) $$;
  create schema net;
  create table net.requests (id bigint generated always as identity, url text);
  create table net._http_response (id bigint, status_code int, content text);
  create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language sql as $$ insert into net.requests (url) values (url) returning id $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;

  create table members (id uuid primary key);
  insert into members values ('${ME}'), ('${RIVAL}');
  create table picks (
    id bigint generated always as identity primary key,
    member_id uuid not null references members (id) on delete cascade,
    season int not null,
    week int not null,
    game_id text not null,
    pick text not null check (pick in ('home', 'away')),
    kickoff timestamptz not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (member_id, season, week, game_id)
  );
  alter table picks enable row level security;
  create policy "own picks insert" on picks for insert with check (member_id = auth.uid() and kickoff > now());
  create policy "own picks update before kickoff" on picks for update using (member_id = auth.uid() and kickoff > now());
  create function touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
  create trigger picks_touch before update on picks for each row execute function touch_updated_at();
`;

async function start(...extra) {
  const db = new PGlite();
  await db.exec(BASE);
  for (const m of ["2026-09-02-picks-visibility", "2026-09-03-matchup-picks", "2026-11-25-pick-lock-integrity", ...extra]) await db.exec(migration(m));
  return db;
}

// One database for the file (starting one takes seconds), reset for each test.
let shared;
async function league() {
  shared ??= start("2026-12-24-server-pick-lock", "2026-12-24-weekly-matchup-lock");
  const db = await shared;
  await db.exec(`delete from picks; delete from matchup_picks; delete from matchup_lock_overrides where season = 2030; delete from nfl_games where season = 2030;
    insert into nfl_games (game_id, season, week, kickoff) values
      ('early', 2030, 1, now() + interval '1 hour'),
      ('late', 2030, 1, now() - interval '1 minute')`);
  return db;
}

async function as(db, uid, fn) {
  await db.exec(`set test.uid = '${uid}'; set role authenticated`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role; reset test.uid");
  }
}

// What the site sends: an upsert that reads the row back.
const submit = (db, uid, { game, pick = "home", kickoff = FAR_FUTURE, season = 2030, week = 1, member = uid }) =>
  as(db, uid, async () =>
    (
      await db.query(
        `insert into picks (member_id, season, week, game_id, pick, kickoff) values ($1, $2, $3, $4, $5, $6)
         on conflict (member_id, season, week, game_id) do update set pick = excluded.pick, kickoff = excluded.kickoff
         returning pick, kickoff`,
        [member, season, week, game, pick, kickoff],
      )
    ).rows[0],
  );
const POLICY = /row-level security policy/;

test("the hole: before this migration a made-up kickoff beat the lock", async () => {
  const db = await start();
  // Week 15 was over; the row still goes in.
  assert.equal((await submit(db, ME, { game: "401873100", season: 2026, week: 15 })).pick, "home");
});

test("early picks save, can be changed, and store the real kickoff", async () => {
  const db = await league();
  await submit(db, ME, { game: "early" });
  const row = await submit(db, ME, { game: "early", pick: "away" });
  assert.equal(row.pick, "away");
  const real = (await db.query("select kickoff from nfl_games where game_id = 'early'")).rows[0].kickoff;
  assert.deepEqual(row.kickoff, real);
});

test("a wrong kickoff from the browser can't block a valid pick either", async () => {
  const db = await league();
  assert.equal((await submit(db, ME, { game: "early", kickoff: "2020-01-01T00:00Z" })).pick, "home");
});

test("late picks are refused, with or without a spoofed kickoff", async () => {
  const db = await league();
  await assert.rejects(submit(db, ME, { game: "late", kickoff: "2020-01-01T00:00Z" }), POLICY);
  await assert.rejects(submit(db, ME, { game: "late" }), POLICY);
});

test("a saved pick can't be changed or moved after kickoff", async () => {
  const db = await league();
  await submit(db, ME, { game: "early" });
  await db.exec("update nfl_games set kickoff = now() - interval '1 minute' where game_id = 'early'");
  await assert.rejects(submit(db, ME, { game: "early", pick: "away" }), POLICY);
  // A plain update matches no rows, even aimed at the kickoff itself.
  const { affectedRows } = await as(db, ME, () => db.query(`update picks set pick = 'away', kickoff = '${FAR_FUTURE}'`));
  assert.equal(affectedRows, 0);
  assert.equal((await db.query("select pick from picks")).rows[0].pick, "home");
});

test("an open pick can't be turned into a pick on a started game", async () => {
  const db = await league();
  await submit(db, ME, { game: "early" });
  await assert.rejects(as(db, ME, () => db.query("update picks set game_id = 'late'")), POLICY);
});

test("a row spoofed before the fix is locked too", async () => {
  const db = await league();
  await db.exec(`alter table picks disable trigger picks_stamp_kickoff;
    insert into picks (member_id, season, week, game_id, pick, kickoff) values ('${ME}', 2030, 1, 'late', 'home', '${FAR_FUTURE}');
    alter table picks enable trigger picks_stamp_kickoff`);
  await assert.rejects(submit(db, ME, { game: "late", pick: "away" }), POLICY);
  // And its fake kickoff no longer hides it from the league.
  assert.equal((await as(db, RIVAL, () => db.query("select * from picks"))).rows.length, 1);
});

test("unknown games and mismatched weeks are refused", async () => {
  const db = await league();
  await assert.rejects(submit(db, ME, { game: "nope" }), /no kickoff time on file/);
  await assert.rejects(submit(db, ME, { game: "early", week: 2 }), /no kickoff time on file/);
  await assert.rejects(submit(db, ME, { game: "early", season: 2031 }), /no kickoff time on file/);
});

test("members can't pick for each other, edit kickoffs, or run the sync", async () => {
  const db = await league();
  await assert.rejects(submit(db, ME, { game: "early", member: RIVAL }), POLICY);
  await assert.rejects(as(db, ME, () => db.query("update nfl_games set kickoff = now() + interval '1 day'")), /permission denied/);
  await assert.rejects(as(db, ME, () => db.query("select sync_nfl_games()")), /permission denied/);
});

test("other members' picks stay hidden until kickoff", async () => {
  const db = await league();
  await submit(db, ME, { game: "early" });
  const seen = () => as(db, RIVAL, async () => (await db.query("select * from picks")).rows.length);
  assert.equal(await seen(), 0);
  await db.exec("update nfl_games set kickoff = now() - interval '1 minute' where game_id = 'early'");
  assert.equal(await seen(), 1);
});

test("a commissioner extension reopens a started game", async () => {
  const db = await league();
  await db.exec("update nfl_games set lock_override = now() + interval '1 hour' where game_id = 'late'");
  assert.equal((await submit(db, ME, { game: "late" })).pick, "home");
});

test("the migration loads the whole slate and can run twice", async () => {
  const db = await league();
  await db.exec(migration("2026-12-24-server-pick-lock"));
  const slate = JSON.parse(fs.readFileSync(new URL("../data/nfl/slate.json", import.meta.url), "utf8"));
  const { rows } = await db.query("select game_id from nfl_games where season = 2026");
  const ids = new Set(rows.map((r) => r.game_id));
  for (let w = 1; w <= 16; w++) for (const g of slate.weeks[w].games) assert.ok(ids.has(g.id), `week ${w} game ${g.id}`);
});

test("the ESPN sync adds new games, follows flexes, and never moves a started game", async () => {
  const db = await league();
  assert.ok((await db.query("select * from cron.job where name = 'sync-nfl-games'")).rows.length);
  await db.exec("delete from nfl_sync_requests; select sync_nfl_games()");
  const pending = (await db.query("select request_id from nfl_sync_requests order by 1")).rows.map((r) => r.request_id);
  assert.equal(pending.length, 2);
  const at = (h) => new Date(Date.now() + h * 3600_000).toISOString();
  const answer = (type, events) => JSON.stringify({ season: { year: 2030, type }, week: { number: 1 }, events });
  const flexed = at(5);
  await db.query("insert into net._http_response values ($1, 200, $2), ($3, 200, '<html>down</html>')", [
    pending[0],
    answer(2, [{ id: "early", date: flexed }, { id: "late", date: at(5) }, { id: "new", date: at(48) }]),
    pending[1],
  ]);
  await db.exec("select sync_nfl_games()");
  const rows = Object.fromEntries((await db.query("select game_id, kickoff from nfl_games where season = 2030")).rows.map((r) => [r.game_id, r.kickoff]));
  assert.equal(rows.early.toISOString(), flexed);
  assert.ok(rows.late < new Date());
  assert.ok(rows.new);
  // A postseason answer (ESPN restarts at week 1) is ignored.
  const [next] = (await db.query("select request_id from nfl_sync_requests order by 1")).rows;
  await db.query("insert into net._http_response values ($1, 200, $2)", [next.request_id, answer(3, [{ id: "playoff", date: at(5) }])]);
  await db.exec("select sync_nfl_games()");
  assert.equal((await db.query("select * from nfl_games where game_id = 'playoff'")).rows.length, 0);
});

// Matchup Pick'Em: weeks lock at their first NFL kickoff. Week 1 has started
// ('late' kicked off), week 2 is open, week 3 isn't on file yet.
async function matchupLeague() {
  const db = await league();
  await db.exec(`insert into nfl_games (game_id, season, week, kickoff) values
    ('wk2-first', 2030, 2, now() + interval '1 hour'),
    ('wk2-last', 2030, 2, now() + interval '3 days')`);
  return db;
}
const submitMatchup = (db, uid, { week, id = `2030-${week}-1-7`, team = 1, lock = FAR_FUTURE, season = 2030, member = uid }) =>
  as(db, uid, async () =>
    (
      await db.query(
        `insert into matchup_picks (member_id, season, week, matchup_id, pick_team_id, lock_at) values ($1, $2, $3, $4, $5, $6)
         on conflict (member_id, season, week, matchup_id) do update set pick_team_id = excluded.pick_team_id, lock_at = excluded.lock_at
         returning pick_team_id, lock_at`,
        [member, season, week, id, team, lock],
      )
    ).rows[0],
  );

test("matchups, the hole: before this migration a made-up lock beat the lock", async () => {
  const db = await start("2026-12-24-server-pick-lock");
  assert.equal((await submitMatchup(db, ME, { season: 2026, week: 15, id: "2026-15-10-8" })).pick_team_id, 1);
});

test("matchups: early picks save, can be changed, and store the week's first kickoff", async () => {
  const db = await matchupLeague();
  await submitMatchup(db, ME, { week: 2 });
  const row = await submitMatchup(db, ME, { week: 2, team: 7, lock: null });
  assert.equal(row.pick_team_id, 7);
  const real = (await db.query("select kickoff from nfl_games where game_id = 'wk2-first'")).rows[0].kickoff;
  assert.deepEqual(row.lock_at, real);
});

test("matchups: late picks are refused, with or without a spoofed lock", async () => {
  const db = await matchupLeague();
  await assert.rejects(submitMatchup(db, ME, { week: 1 }), POLICY);
  await assert.rejects(submitMatchup(db, ME, { week: 1, lock: "2020-01-01T00:00Z" }), POLICY);
});

test("matchups: a saved pick can't be changed, moved or deleted after the week locks", async () => {
  const db = await matchupLeague();
  await submitMatchup(db, ME, { week: 2 });
  await db.exec("update nfl_games set kickoff = now() - interval '1 minute' where game_id = 'wk2-first'");
  await assert.rejects(submitMatchup(db, ME, { week: 2, team: 7 }), POLICY);
  const update = await as(db, ME, () => db.query(`update matchup_picks set pick_team_id = 7, lock_at = '${FAR_FUTURE}'`));
  assert.equal(update.affectedRows, 0);
  const del = await as(db, ME, () => db.query("delete from matchup_picks"));
  assert.equal(del.affectedRows, 0);
  assert.equal((await db.query("select pick_team_id from matchup_picks")).rows[0].pick_team_id, 1);
});

test("matchups: a finished week's matchup can't be filed under an open week", async () => {
  const db = await matchupLeague();
  await assert.rejects(submitMatchup(db, ME, { week: 2, id: "2030-1-1-7" }), /no lock time on file/);
  await submitMatchup(db, ME, { week: 2 });
  await assert.rejects(as(db, ME, () => db.query("update matchup_picks set matchup_id = '2030-1-1-7'")), /no lock time on file/);
  await assert.rejects(as(db, ME, () => db.query("update matchup_picks set week = 1, matchup_id = '2030-1-1-7'")), POLICY);
});

test("matchups: a week with no kickoffs on file is refused", async () => {
  const db = await matchupLeague();
  await assert.rejects(submitMatchup(db, ME, { week: 3 }), /no lock time on file/);
});

test("matchups: members can't pick for each other or grant themselves an extension", async () => {
  const db = await matchupLeague();
  await assert.rejects(submitMatchup(db, ME, { week: 2, member: RIVAL }), POLICY);
  await submitMatchup(db, ME, { week: 2 });
  const { affectedRows } = await as(db, RIVAL, () => db.query("update matchup_picks set pick_team_id = 7"));
  assert.equal(affectedRows, 0);
  await assert.rejects(as(db, ME, () => db.query(`insert into matchup_lock_overrides values (2030, 1, '${FAR_FUTURE}')`)), /permission denied/);
});

test("matchups: a commissioner extension reopens a locked week", async () => {
  const db = await matchupLeague();
  await db.exec("insert into matchup_lock_overrides values (2030, 1, now() + interval '1 hour')");
  assert.equal((await submitMatchup(db, ME, { week: 1 })).pick_team_id, 1);
});

test("matchups: the migration keeps saved picks as they are and can run twice", async () => {
  const db = await start("2026-12-24-server-pick-lock");
  // Saved under the old rules, one with a lock that isn't the real one.
  await db.exec(`insert into matchup_picks (member_id, season, week, matchup_id, pick_team_id, lock_at) values
    ('${ME}', 2026, 8, '2026-8-10-9', 10, '2026-10-30T00:15Z'), ('${ME}', 2026, 9, '2026-9-10-4', 4, '2026-11-06T02:00Z')`);
  const saved = async () => (await db.query("select * from matchup_picks order by id")).rows;
  const before = await saved();
  await db.exec(migration("2026-12-24-weekly-matchup-lock"));
  await db.exec(migration("2026-12-24-weekly-matchup-lock"));
  assert.deepEqual(await saved(), before);
  const lock = async (week) => (await db.query(`select matchup_pick_lock(2026, ${week}, '2026-${week}-1-7') as at`)).rows[0].at.toISOString();
  assert.equal(await lock(8), "2026-10-30T01:00:00.000Z"); // NFL extension
  assert.equal(await lock(9), "2026-11-06T02:00:00.000Z"); // matchup extension
  assert.equal(await lock(16), "2026-12-25T01:15:00.000Z");
});
