// Playoff Bracket Challenge: the fixed 6-team AHFL bracket (no reseeding),
// built from ESPN seeds, plus scoring helpers shared with the client.
import type { Game, Season } from "./espn";

export const BRACKET = {
  season: 2026,
  /** Server lock lives in bracket_lock() (migration 2026-12-15); keep in step. */
  lockAt: "2026-12-18T01:15Z", // SF @ LAC, Thu Dec 17 8:15 PM ET
};

export type Slot = "q1" | "q2" | "s1" | "s2" | "champ";
export type Picks = Partial<Record<Slot, number>>;

/** Points per correct pick: doubles each round, March Madness style. */
export const POINTS: Record<Slot, number> = { q1: 1, q2: 1, s1: 2, s2: 2, champ: 4 };
export const MAX_POINTS = 10;

export interface Scout {
  /** Projected weekly points (season blended with last five) and spread. */
  mean: number;
  sd: number;
  finalPct: number;
  titlePct: number;
  resume: string;
  fact: string;
}

export interface BracketTeam {
  id: number;
  seed: number;
  name: string;
  owner: string;
  ownerId: string;
  record: string;
  logo: string | null;
  scout?: Scout;
}

export interface BracketGame {
  slot: Slot;
  week: number;
  label: string;
  /** Fixed sides; null where the side comes from an earlier pick. */
  top: number | null;
  bottom: number | null;
  feeds: [Slot | null, Slot | null];
  /** Actual result once ESPN has it. */
  winner: number | null;
  score: [number, number] | null;
}

export interface BracketData {
  season: number;
  lockAt: string;
  teams: BracketTeam[];
  games: BracketGame[];
  /** Combined points scored in the final, for the tiebreaker. */
  finalTotal: number | null;
}

export function buildBracket(season: Season): BracketData | null {
  const seeded = season.teams
    .filter((t) => t.playoffSeed >= 1 && t.playoffSeed <= 6)
    .sort((a, b) => a.playoffSeed - b.playoffSeed);
  if (seeded.length < 6) return null;
  const bySeed = (n: number) => seeded[n - 1].id;
  const teams: BracketTeam[] = seeded.map((t) => ({
    id: t.id,
    seed: t.playoffSeed,
    name: t.name,
    owner: t.ownerFirst,
    ownerId: t.ownerId,
    record: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}`,
    logo: t.logo,
  }));

  const w1 = season.regSeasonWeeks + 1;
  const games: BracketGame[] = [
    { slot: "q1", week: w1, label: "Wildcard · 4 vs 5", top: bySeed(4), bottom: bySeed(5), feeds: [null, null], winner: null, score: null },
    { slot: "q2", week: w1, label: "Wildcard · 3 vs 6", top: bySeed(3), bottom: bySeed(6), feeds: [null, null], winner: null, score: null },
    { slot: "s1", week: w1 + 1, label: "Semifinal", top: bySeed(1), bottom: null, feeds: [null, "q1"], winner: null, score: null },
    { slot: "s2", week: w1 + 1, label: "Semifinal", top: bySeed(2), bottom: null, feeds: [null, "q2"], winner: null, score: null },
    { slot: "champ", week: w1 + 2, label: "Championship", top: null, bottom: null, feeds: ["s1", "s2"], winner: null, score: null },
  ];

  return applyResults({ season: season.year, lockAt: BRACKET.lockAt, teams, games, finalTotal: null }, season.games);
}

/** Fill winners and scores from ESPN games, round by round. Pure: returns a new copy. */
export function applyResults(base: BracketData, results: Game[]): BracketData {
  const games: BracketGame[] = base.games.map((g) => ({ ...g, winner: null, score: null }));
  const season = { games: results };
  // Fill results from ESPN winners-bracket games, round by round.
  const winners = new Map<Slot, number>();
  let finalTotal: number | null = null;
  for (const g of games) {
    const a = g.top ?? (g.feeds[0] ? winners.get(g.feeds[0]) : undefined);
    const b = g.bottom ?? (g.feeds[1] ? winners.get(g.feeds[1]) : undefined);
    if (a == null || b == null) continue;
    const espn = season.games.find(
      (x) => x.week === g.week && x.tier === "WINNERS_BRACKET" && [x.homeId, x.awayId].includes(a) && [x.homeId, x.awayId].includes(b),
    );
    if (!espn || espn.winner === "UNDECIDED" || espn.winner === "TIE") continue;
    const w = espn.winner === "HOME" ? espn.homeId : espn.awayId;
    winners.set(g.slot, w);
    g.winner = w;
    const pts = (id: number) => (espn.homeId === id ? espn.homePts : espn.awayPts);
    g.score = [pts(a), pts(b)];
    if (g.slot === "champ") finalTotal = Math.round(espn.homePts + espn.awayPts);
  }

  return { ...base, games, finalTotal };
}

/** The two teams a bracket has playing in a slot (from its own earlier picks). */
export function sidesFor(game: BracketGame, picks: Picks): [number | null, number | null] {
  const a = game.top ?? (game.feeds[0] ? picks[game.feeds[0]] ?? null : null);
  const b = game.bottom ?? (game.feeds[1] ? picks[game.feeds[1]] ?? null : null);
  return [a, b];
}

/** Drop later picks that no longer follow from earlier ones. */
export function prune(games: BracketGame[], picks: Picks): Picks {
  const out: Picks = { ...picks };
  for (const g of games) {
    const pick = out[g.slot];
    if (pick == null) continue;
    if (!sidesFor(g, out).includes(pick)) delete out[g.slot];
  }
  return out;
}

export interface Score {
  points: number;
  /** Most points still reachable given who has been knocked out. */
  possible: number;
  correct: number;
  decided: number;
  champAlive: boolean;
}

/** Teams that have lost a playoff game. */
export function knockedOut(data: BracketData): Set<number> {
  const eliminated = new Set<number>();
  for (const g of data.games) {
    if (g.winner == null) continue;
    const [a, b] = sidesActual(data, g);
    if (a != null && a !== g.winner) eliminated.add(a);
    if (b != null && b !== g.winner) eliminated.add(b);
  }
  return eliminated;
}

export function scoreBracket(data: BracketData, picks: Picks): Score {
  const eliminated = knockedOut(data);
  let points = 0, possible = 0, correct = 0, decided = 0;
  for (const g of data.games) {
    const pick = picks[g.slot];
    if (g.winner != null) {
      decided++;
      if (pick === g.winner) {
        points += POINTS[g.slot];
        correct++;
      }
    } else if (pick != null && !eliminated.has(pick)) {
      possible += POINTS[g.slot];
    }
  }
  const champ = picks.champ;
  return { points, possible: points + possible, correct, decided, champAlive: champ != null && !eliminated.has(champ) };
}

function sidesActual(data: BracketData, g: BracketGame): [number | null, number | null] {
  const won = (s: Slot | null) => (s ? data.games.find((x) => x.slot === s)?.winner ?? null : null);
  return [g.top ?? won(g.feeds[0]), g.bottom ?? won(g.feeds[1])];
}

/** Chance team a outscores team b in one week, from the scouting model. */
export function winProb(a?: Scout, b?: Scout): number | null {
  if (!a || !b) return null;
  const z = (a.mean - b.mean) / Math.sqrt(a.sd ** 2 + b.sd ** 2 || 1);
  // Normal CDF via the Abramowitz–Stegun erf approximation.
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** American moneyline for a win probability, e.g. 0.62 → "-163". */
export function moneyline(p: number): string {
  const q = Math.min(0.99, Math.max(0.01, p));
  return q >= 0.5 ? `-${Math.round((q / (1 - q)) * 100)}` : `+${Math.round(((1 - q) / q) * 100)}`;
}
