// Pick'em data shapes (from data/nfl/slate.json) and pure scoring helpers.

export type Side = "home" | "away";

export interface TeamSide {
  abbr: string;
  name: string;
  logo?: string;
  color?: string;
  score: number;
}

export interface GameOdds {
  provider: string | null;
  /** Spread as the book prints it, e.g. "SEA -3". */
  details: string | null;
  overUnder: number | null;
  /** American moneylines with sign, e.g. "-170" / "+142". */
  moneyline: { home: string | null; away: string | null };
}

export interface Game {
  id: string;
  date: string;
  name: string;
  state: "pre" | "in" | "post";
  completed: boolean;
  winner: Side | null;
  detail: string;
  home: TeamSide;
  away: TeamSide;
  odds?: GameOdds;
}

export interface WeekSlate {
  season: number;
  week: number;
  games: Game[];
}

export interface Slate {
  season: number;
  currentWeek: number;
  fetchedAt?: string;
  weeks: Record<string, WeekSlate>;
}

export interface PickRow {
  member_id: string;
  season: number;
  week: number;
  game_id: string;
  pick: Side;
}

export interface Member {
  id: string;
  display_name: string;
  espn_owner_id?: string | null;
}

/** Each NFL team's record (by abbr) from all completed games before `week`. */
export function recordsBefore(slate: Slate, week: number): Map<string, string> {
  const tally = new Map<string, { w: number; l: number; t: number }>();
  const get = (abbr: string) => tally.get(abbr) ?? tally.set(abbr, { w: 0, l: 0, t: 0 }).get(abbr)!;
  for (const [wk, ws] of Object.entries(slate.weeks)) {
    if (Number(wk) >= week) continue;
    for (const g of ws.games) {
      if (!g.completed) continue;
      const home = get(g.home.abbr);
      const away = get(g.away.abbr);
      if (g.winner === "home") {
        home.w++;
        away.l++;
      } else if (g.winner === "away") {
        away.w++;
        home.l++;
      } else {
        home.t++;
        away.t++;
      }
    }
  }
  const out = new Map<string, string>();
  for (const [abbr, r] of tally) out.set(abbr, r.t ? `${r.w}-${r.l}-${r.t}` : `${r.w}-${r.l}`);
  return out;
}

// One-off commissioner extensions: game id -> lock time (overrides kickoff for locking).
// The database enforces the lock, so set nfl_games.lock_override for the game too.
// 2026 Week 8: picks reopened until 9 PM ET Thu Oct 29 for Nishok.
export const LOCK_EXTENSIONS: Record<string, string> = {
  "401873023": "2026-10-30T01:00Z",
};

export function lockTime(game: Game): string {
  return LOCK_EXTENSIONS[game.id] ?? game.date;
}

export function hasKickedOff(game: Game, now: Date = new Date()): boolean {
  return new Date(lockTime(game)).getTime() <= now.getTime();
}

/** A week counts only once its last game (usually Monday night) is over. */
export function weekFinal(ws: WeekSlate | undefined): boolean {
  return Boolean(ws?.games.length) && ws!.games.every((g) => g.completed);
}

/** Ties count for nobody: they come out of every total. */
export function counted(g: Game): boolean {
  return !(g.completed && !g.winner);
}

/** Correct picks for one member across the given games. */
export function scoreMember(games: Game[], picks: PickRow[], memberId: string): number {
  const mine = new Map(picks.filter((p) => p.member_id === memberId).map((p) => [p.game_id, p.pick]));
  let correct = 0;
  for (const g of games) {
    if (!g.completed || !g.winner) continue;
    if (mine.get(g.id) === g.winner) correct++;
  }
  return correct;
}

export interface LeaderRow {
  member: Member;
  correct: number;
  made: number;
}

/** Leaderboard for a set of games, sorted by correct desc then name. */
export function leaderboard(games: Game[], picks: PickRow[], members: Member[]): LeaderRow[] {
  const ids = new Set(games.map((g) => g.id));
  return members
    .map((member) => ({
      member,
      correct: scoreMember(games, picks, member.id),
      made: picks.filter((p) => p.member_id === member.id && ids.has(p.game_id)).length,
    }))
    .sort((a, b) => b.correct - a.correct || a.member.display_name.localeCompare(b.member.display_name));
}

export function formatKickoff(date: string): string {
  return new Date(date).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}
