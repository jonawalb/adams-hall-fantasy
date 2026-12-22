// Server-only: tale of the tape for the title game (or the semifinals that feed it).
import type { BracketData, BracketTeam } from "./bracket";
import { winProb } from "./bracket";
import { seasonBlunders, weekLines } from "./blunders";
import type { Season } from "./espn";
import { gradeProps, type PropResults } from "./props";
import { currentOwners, series, type Series } from "./rivalry";

export interface TapeSide {
  team: BracketTeam;
  avg: number;
  last5: number;
  best: { week: number; pts: number };
  worst: { week: number; pts: number };
  benched: number;
  winPct: number | null;
}
export interface Tape {
  label: string;
  week: number;
  sides: [TapeSide, TapeSide];
  h2h: Series;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

export function tapes(data: BracketData, season: Season, seasons: Season[]): Tape[] {
  const won = (slot: string) => data.games.find((g) => g.slot === slot)?.winner ?? null;
  const owners = currentOwners(seasons);
  const blunders = seasonBlunders(season);
  const side = (id: number, oppId: number): TapeSide => {
    const team = data.teams.find((t) => t.id === id)!;
    const opp = data.teams.find((t) => t.id === oppId)!;
    const scores = season.games
      .filter((g) => g.winner !== "UNDECIDED" && (g.homeId === id || g.awayId === id))
      .map((g) => ({ week: g.week, pts: g.homeId === id ? g.homePts : g.awayPts }))
      .sort((a, b) => a.week - b.week);
    return {
      team,
      avg: mean(scores.map((s) => s.pts)),
      last5: mean(scores.slice(-5).map((s) => s.pts)),
      best: scores.reduce((a, b) => (b.pts > a.pts ? b : a)),
      worst: scores.reduce((a, b) => (b.pts < a.pts ? b : a)),
      benched: blunders.reduce((t, w) => t + (w.bench.find((x) => x.teamId === id)?.left ?? 0), 0),
      winPct: winProb(team.scout, opp.scout),
    };
  };
  const tape = (slot: string, a: number | null, b: number | null): Tape | null => {
    if (a == null || b == null) return null;
    const g = data.games.find((x) => x.slot === slot)!;
    const owner = (id: number) => owners.find((o) => o.id === data.teams.find((t) => t.id === id)!.ownerId)!;
    return { label: g.label, week: g.week, sides: [side(a, b), side(b, a)], h2h: series(seasons, owner(a), owner(b)) };
  };
  const seed = (n: number) => data.teams.find((t) => t.seed === n)!.id;
  const final = tape("champ", won("s1"), won("s2"));
  if (final) return [final];
  return [tape("s1", seed(1), won("q1")), tape("s2", seed(2), won("q2"))].filter((t): t is Tape => t != null);
}

/** Prop results, once Week 17 is final (Monday night included). */
export function propResults(data: BracketData, season: Season): PropResults | null {
  const champ = data.games.find((g) => g.slot === "champ")!;
  if (champ.winner == null) return null;
  const ids = data.games.filter((g) => g.slot === "s1" || g.slot === "s2").map((g) => g.winner!);
  const lines = weekLines(season, champ.week);
  const line = (id: number) => {
    const l = lines.get(id);
    return l ? { ...l, seed: data.teams.find((t) => t.id === id)!.seed } : null;
  };
  const [a, b] = ids.map(line);
  return a && b ? gradeProps(a, b) : null;
}
