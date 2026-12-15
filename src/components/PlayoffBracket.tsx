"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import type { Member } from "@/lib/pickem";
import GambleYouWuss, { Owner } from "@/components/StillToPick";
import {
  BracketData, BracketGame, BracketTeam, MAX_POINTS, Picks, POINTS, Slot, applyResults, moneyline, prune, scoreBracket, sidesFor, winProb,
} from "@/lib/bracket";
import type { Game } from "@/lib/espn";

const ESPN_LEAGUE = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{season}/segments/0/leagues/833808174?view=mMatchupScore";

/** Pull playoff results live from ESPN (CORS is open to the site), so scoring needs no redeploy. */
function useLiveResults(base: BracketData): BracketData {
  const [live, setLive] = useState<BracketData | null>(null);
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(ESPN_LEAGUE.replace("{season}", String(base.season)))
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          if (stop || !raw?.schedule) return;
          /* eslint-disable @typescript-eslint/no-explicit-any */
          const games: Game[] = raw.schedule
            .filter((g: any) => g.home?.teamId != null && g.away?.teamId != null)
            .map((g: any) => ({
              week: g.matchupPeriodId,
              tier: g.playoffTierType ?? "NONE",
              homeId: g.home.teamId,
              awayId: g.away.teamId,
              homePts: g.home.totalPoints ?? 0,
              awayPts: g.away.totalPoints ?? 0,
              winner: g.winner ?? "UNDECIDED",
            }));
          /* eslint-enable @typescript-eslint/no-explicit-any */
          setLive(applyResults(base, games));
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [base]);
  return live ?? base;
}

interface Row {
  member_id: string;
  picks: Picks;
  tiebreak: number | null;
}

interface Props {
  data: BracketData;
  owners: Owner[];
}

const PREVIEW_ID = "preview";
const noopSubscribe = () => () => {};
const SLOTS: Slot[] = ["q1", "q2", "s1", "s2", "champ"];
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

export default function PlayoffBracket({ data: baked, owners }: Props) {
  const data = useLiveResults(baked);
  const supabase = getSupabase();
  const user = useUser();
  const myId = supabase ? user?.id ?? null : PREVIEW_ID;

  const [members, setMembers] = useState<Member[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [entrants, setEntrants] = useState<string[]>([]);
  const [draft, setDraft] = useState<Picks | null>(null);
  const [tiebreak, setTiebreak] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [version, setVersion] = useState(0);

  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const locked = hydrated && new Date(data.lockAt) <= clock;

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from("members").select("id, display_name, espn_owner_id").order("display_name"),
      supabase.from("brackets").select("member_id, picks, tiebreak").eq("season", data.season),
      supabase.rpc("bracket_entrants", { p_season: data.season }),
    ]).then(([m, b, e]) => {
      setMembers((m.data as Member[]) ?? []);
      if (b.error) {
        if (/does not exist|schema cache|PGRST205|42P01/i.test(b.error.message + (b.error.code ?? ""))) setMissing(true);
        else setError(b.error.message);
        return;
      }
      setRows((b.data as Row[]) ?? []);
      setEntrants(((e.data as string[] | null) ?? []).map(String));
    });
  }, [supabase, data.season, version]);

  const teamById = useMemo(() => new Map(data.teams.map((t) => [t.id, t])), [data.teams]);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.display_name ?? "?";
  const mine = rows.find((r) => r.member_id === myId);
  const myPicks: Picks = draft ?? mine?.picks ?? {};
  const myTiebreak = tiebreak ?? (mine?.tiebreak != null ? String(mine.tiebreak) : "");
  const complete = SLOTS.every((s) => myPicks[s] != null);
  const editable = !locked && !missing && Boolean(myId);
  const dirty = draft !== null || tiebreak !== null;

  const shown = viewing && viewing !== myId ? rows.find((r) => r.member_id === viewing) : null;
  const boardPicks = shown ? shown.picks : myPicks;

  function pick(slot: Slot, teamId: number) {
    if (!editable) return;
    setSaved(false);
    setDraft(prune(data.games, { ...myPicks, [slot]: teamId }));
  }

  async function submit() {
    if (!complete || !myId) return;
    const tb = myTiebreak.trim() === "" ? null : Math.max(0, Math.min(500, Math.round(Number(myTiebreak))));
    if (!supabase) {
      setRows((all) => [...all.filter((r) => r.member_id !== myId), { member_id: myId, picks: myPicks, tiebreak: tb }]);
      setDraft(null);
      setTiebreak(null);
      setSaved(true);
      return;
    }
    setSaving(true);
    const { error: err } = await supabase
      .from("brackets")
      .upsert({ season: data.season, member_id: myId, picks: myPicks, tiebreak: tb }, { onConflict: "season,member_id" });
    setSaving(false);
    if (err) {
      setError(err.message.includes("policy") ? "Brackets are locked. Should've picked faster." : err.message);
      return;
    }
    setError(null);
    setDraft(null);
    setTiebreak(null);
    setSaved(true);
    setVersion((v) => v + 1);
  }

  const counts = useMemo(() => new Map(entrants.map((id) => [id, 1])), [entrants]);

  const board = useMemo(() => {
    return rows
      .map((r) => ({ ...r, score: scoreBracket(data, r.picks) }))
      .sort((a, b) => {
        if (b.score.points !== a.score.points) return b.score.points - a.score.points;
        if (data.finalTotal != null) {
          const d = (r: Row) => (r.tiebreak == null ? 1e9 : Math.abs(r.tiebreak - data.finalTotal!));
          if (d(a) !== d(b)) return d(a) - d(b);
        }
        return b.score.possible - a.score.possible;
      });
  }, [rows, data]);

  const champCounts = useMemo(() => {
    const c = new Map<number, number>();
    for (const r of rows) if (r.picks.champ != null) c.set(r.picks.champ, (c.get(r.picks.champ) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const rounds: { title: string; slots: Slot[] }[] = [
    { title: `Week ${data.games[0].week} · Wildcard`, slots: ["q1", "q2"] },
    { title: `Week ${data.games[2].week} · Semifinals`, slots: ["s1", "s2"] },
    { title: `Week ${data.games[4].week} · Championship`, slots: ["champ"] },
  ];

  return (
    <section id="bracket" className="panel panel-gold space-y-5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="kicker">{data.season} Playoffs · Bracket Challenge</p>
          <h2 className="font-display text-2xl text-gold-bright sm:text-3xl">FILL OUT YOUR BRACKET</h2>
        </div>
        <span className="text-xs text-cream-dim">
          {locked ? "Locked. Brackets are public." : `Locks ${fmt(data.lockAt)} ET`}
        </span>
      </div>
      <p className="max-w-3xl text-sm text-cream-dim">
        Six teams, three weeks, one idiot holding the trophy. Pick every game before the first kickoff of
        Week {data.games[0].week}. Wildcard picks are worth {POINTS.q1}, semis {POINTS.s1}, the title {POINTS.champ}{" "}
        ({MAX_POINTS} max). Tiebreaker: combined points in the championship. Everyone fills one out.
        Brackets stay hidden until lock, then the whole league sees how stupid yours was.
      </p>

      {missing && <p className="text-sm text-cream-dim">The bracket opens once the site admin runs tonight&rsquo;s setup.</p>}
      {error && <p className="rounded-sm border border-blood/60 bg-blood/10 px-3 py-2 text-sm">{error}</p>}

      {!missing && !locked && <GambleYouWuss owners={owners} members={members} counts={counts} locked={locked} />}

      {shown && (
        <p className="text-sm">
          Viewing <span className="font-head font-semibold">{nameOf(shown.member_id)}</span>&rsquo;s bracket.{" "}
          <button type="button" className="text-gold underline" onClick={() => setViewing(null)}>
            Back to mine
          </button>
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-[1fr_1fr_1fr_auto] md:items-center">
        {rounds.map((round) => (
          <div key={round.title} className="space-y-3">
            <p className="kicker text-center">{round.title}</p>
            {round.title.includes("Semi") ? (
              round.slots.map((s) => (
                <GameCard key={s} game={gameOf(data, s)} picks={boardPicks} teams={teamById} editable={editable && !shown} onPick={pick} />
              ))
            ) : round.title.includes("Wildcard") ? (
              <>
                <Bye team={data.teams[0]} />
                <GameCard game={gameOf(data, "q1")} picks={boardPicks} teams={teamById} editable={editable && !shown} onPick={pick} />
                <Bye team={data.teams[1]} />
                <GameCard game={gameOf(data, "q2")} picks={boardPicks} teams={teamById} editable={editable && !shown} onPick={pick} />
              </>
            ) : (
              <GameCard game={gameOf(data, "champ")} picks={boardPicks} teams={teamById} editable={editable && !shown} onPick={pick} />
            )}
          </div>
        ))}
        <Champion team={boardPicks.champ != null ? teamById.get(boardPicks.champ) ?? null : null} actual={gameOf(data, "champ").winner} />
      </div>

      <ScoutingReport teams={data.teams} />

      {editable && !shown && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-cream-dim">Tiebreaker: final combined points</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={500}
              value={myTiebreak}
              onChange={(e) => {
                setSaved(false);
                setTiebreak(e.target.value);
              }}
              placeholder="e.g. 255"
              className="font-mono-num w-24 rounded-sm border border-line bg-felt-deep px-2 py-1.5 text-sm"
            />
          </label>
          <button
            type="button"
            disabled={!complete || saving || (!dirty && Boolean(mine))}
            onClick={submit}
            className="font-head rounded-sm bg-gold px-5 py-2 text-sm font-bold uppercase tracking-widest text-felt-deep disabled:opacity-30"
          >
            {saving ? "Submitting…" : mine ? "Update bracket" : "Lock it in"}
          </button>
          <span className="text-xs text-cream-dim">
            {!complete
              ? `${SLOTS.filter((s) => myPicks[s] != null).length}/5 picked. Tap a team to advance it.`
              : saved || (mine && !dirty)
                ? "✓ Bracket in. You can change it until lock."
                : "Unsaved changes."}
          </span>
        </div>
      )}
      {!myId && supabase && !locked && <p className="text-sm text-cream-dim">Sign in to fill out a bracket.</p>}

      {locked && !missing && (
        <div className="grid gap-4 border-t border-line pt-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <p className="kicker">Leaderboard</p>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-cream-dim">
                <tr>
                  <th className="py-1 pr-2">#</th>
                  <th className="py-1 pr-2">Member</th>
                  <th className="py-1 pr-2">Champion</th>
                  <th className="py-1 pr-2 text-right">Pts</th>
                  <th className="py-1 pr-2 text-right">Max</th>
                  <th className="py-1 text-right">TB</th>
                </tr>
              </thead>
              <tbody>
                {board.map((r, i) => {
                  const champ = r.picks.champ != null ? teamById.get(r.picks.champ) : null;
                  return (
                    <tr
                      key={r.member_id}
                      onClick={() => setViewing(r.member_id)}
                      className={`cursor-pointer border-t border-line hover:bg-gold/5 ${viewing === r.member_id ? "bg-gold/10" : ""}`}
                    >
                      <td className="font-mono-num py-1.5 pr-2 text-cream-dim">{i + 1}</td>
                      <td className="font-head py-1.5 pr-2 font-semibold">
                        {nameOf(r.member_id)}
                        {r.member_id === myId && <span className="text-cream-dim"> (you)</span>}
                      </td>
                      <td className={`py-1.5 pr-2 ${r.score.champAlive ? "" : "text-blood line-through"}`}>{champ?.owner ?? "—"}</td>
                      <td className="font-mono-num py-1.5 pr-2 text-right text-gold-bright">{r.score.points}</td>
                      <td className="font-mono-num py-1.5 pr-2 text-right text-cream-dim">{r.score.possible}</td>
                      <td className="font-mono-num py-1.5 text-right text-cream-dim">{r.tiebreak ?? "—"}</td>
                    </tr>
                  );
                })}
                {board.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-2 text-cream-dim">
                      Nobody filled one out. Entire league of cowards.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-cream-dim">Tap a row to see that bracket. Max = points still reachable.</p>
          </div>
          <div className="space-y-4">
            <div>
              <p className="kicker">Who the league picked to win it all</p>
              <ul className="mt-2 space-y-1 text-sm">
                {champCounts.map(([id, n]) => (
                  <li key={id} className="flex justify-between border-t border-line pt-1">
                    <span className="font-head font-semibold">
                      ({teamById.get(id)?.seed}) {teamById.get(id)?.owner}
                    </span>
                    <span className="font-mono-num text-cream-dim">{n}</span>
                  </li>
                ))}
                {champCounts.length === 0 && <li className="text-cream-dim">—</li>}
              </ul>
            </div>
            <GambleYouWuss owners={owners} members={members} counts={new Map(rows.map((r) => [r.member_id, 1]))} locked />
          </div>
        </div>
      )}
    </section>
  );
}

function gameOf(data: BracketData, slot: Slot): BracketGame {
  return data.games.find((g) => g.slot === slot)!;
}

function Logo({ team }: { team: BracketTeam }) {
  const [broken, setBroken] = useState(false);
  return team.logo && !broken ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={team.logo} alt="" className="h-7 w-7 shrink-0 rounded-sm object-cover" onError={() => setBroken(true)}
      ref={(el) => {
        // The error can fire before hydration attaches onError.
        if (el?.complete && el.naturalWidth === 0) setBroken(true);
      }}
    />
  ) : (
    <span className="font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-gold-deep bg-felt-deep text-xs text-gold">
      {team.owner.charAt(0)}
    </span>
  );
}

function TeamLine({ team, sub }: { team: BracketTeam; sub?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="font-mono-num w-4 shrink-0 text-xs text-cream-dim">{team.seed}</span>
      <Logo team={team} />
      <span className="min-w-0 text-left">
        <span className="font-head block truncate text-sm font-semibold leading-tight">{team.owner}</span>
        <span className="block truncate text-[11px] leading-tight text-cream-dim">{sub ?? `${team.name} · ${team.record}`}</span>
      </span>
    </span>
  );
}

function Bye({ team }: { team: BracketTeam }) {
  return (
    <div className="rounded-sm border border-dashed border-line px-3 py-2 opacity-80">
      <TeamLine team={team} sub={`${team.record} · first-round bye`} />
    </div>
  );
}

function GameCard({
  game, picks, teams, editable, onPick,
}: {
  game: BracketGame;
  picks: Picks;
  teams: Map<number, BracketTeam>;
  editable: boolean;
  onPick: (slot: Slot, teamId: number) => void;
}) {
  const sides = sidesFor(game, picks);
  const pick = picks[game.slot];
  const [ta, tb] = sides.map((id) => (id != null ? teams.get(id) : undefined));
  const pa = game.winner == null ? winProb(ta?.scout, tb?.scout) : null;
  return (
    <div className="rounded-sm border border-line bg-felt-deep/60">
      <p className="border-b border-line px-3 py-1 text-[10px] uppercase tracking-widest text-cream-dim">
        {game.label} · Wk {game.week}
      </p>
      {sides.map((id, i) => {
        const team = id != null ? teams.get(id) : null;
        if (!team)
          return (
            <div key={i} className="px-3 py-2.5 text-xs italic text-cream-dim/70">
              Pick the earlier game
            </div>
          );
        const chosen = pick === id;
        const won = game.winner === id;
        const lost = game.winner != null && game.winner !== id;
        const mark = chosen && game.winner != null ? (won ? "✓" : "✗") : null;
        const score = game.score ? game.score[i] : null;
        return (
          <button
            key={i}
            type="button"
            disabled={!editable}
            onClick={() => onPick(game.slot, id!)}
            className={`flex w-full items-center justify-between gap-2 px-3 py-2 transition ${
              i === 0 ? "border-b border-line/60" : ""
            } ${chosen ? "bg-gold/20 ring-1 ring-inset ring-gold" : editable ? "hover:bg-gold/10" : ""} ${lost ? "opacity-50" : ""}`}
          >
            <TeamLine team={team} />
            <span className="flex shrink-0 items-center gap-1.5">
              {score != null && <span className={`font-mono-num text-xs ${won ? "text-gold-bright" : "text-cream-dim"}`}>{score.toFixed(1)}</span>}
              {pa != null && (
                <span className="font-mono-num text-right text-[11px] leading-tight text-cream-dim" title="Implied by each team's 2026 scoring">
                  {Math.round((i === 0 ? pa : 1 - pa) * 100)}%
                  <span className="block text-[10px] opacity-70">{moneyline(i === 0 ? pa : 1 - pa)}</span>
                </span>
              )}
              {mark && <span className={mark === "✓" ? "text-gold-bright" : "text-blood"}>{mark}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Champion({ team, actual }: { team: BracketTeam | null; actual: number | null }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-sm border border-gold/50 bg-gold/5 px-4 py-5 text-center md:w-40">
      <span className="text-3xl" aria-hidden>
        🏆
      </span>
      <p className="kicker">Champion</p>
      {team ? (
        <>
          <Logo team={team} />
          <p className="font-display text-lg leading-tight text-gold-bright">{team.owner}</p>
          <p className="text-[11px] text-cream-dim">{team.name}</p>
          {actual != null && <p className={`text-xs ${actual === team.id ? "text-gold-bright" : "text-blood"}`}>{actual === team.id ? "Called it." : "Wrong."}</p>}
        </>
      ) : (
        <p className="text-xs italic text-cream-dim">Your pick goes here</p>
      )}
    </div>
  );
}

function ScoutingReport({ teams }: { teams: BracketTeam[] }) {
  if (!teams.some((t) => t.scout)) return null;
  const byOdds = [...teams].sort((a, b) => (b.scout?.titlePct ?? 0) - (a.scout?.titlePct ?? 0));
  return (
    <div className="space-y-2 border-t border-line pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="kicker">Scouting report · implied odds</p>
        <p className="text-[11px] text-cream-dim">
          20,000 simulated playoffs from each team&rsquo;s 2026 weekly scoring (season blended with the last five weeks).
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {byOdds.map((t) => (
          <div key={t.id} className="rounded-sm border border-line bg-felt-deep/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <TeamLine team={t} />
              <div className="shrink-0 text-right">
                <p className="font-display text-xl leading-none text-gold-bright">{Math.round((t.scout?.titlePct ?? 0) * 100)}%</p>
                <p className="text-[10px] uppercase tracking-widest text-cream-dim">title</p>
              </div>
            </div>
            {t.scout && (
              <>
                <p className="font-mono-num mt-2 text-[11px] text-cream-dim">
                  {t.scout.mean.toFixed(1)} pts/wk ± {t.scout.sd.toFixed(1)} · {Math.round(t.scout.finalPct * 100)}% to make the final ·{" "}
                  {moneyline(t.scout.titlePct)}
                </p>
                <p className="mt-1 text-xs">
                  <span className="text-cream-dim">Playoff history: </span>
                  {t.scout.resume}
                </p>
                {t.scout.fact && <p className="mt-1 text-xs italic text-cream">{t.scout.fact}</p>}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
