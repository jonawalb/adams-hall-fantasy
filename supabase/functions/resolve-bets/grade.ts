// Pure grading logic for resolve-bets, kept free of Deno imports so tests/bets.test.mjs can run it.

export interface EspnGame {
  id: string;
  date: string;
  completed: boolean;
  homeAbbr: string;
  awayAbbr: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  homeWinner: boolean;
  awayWinner: boolean;
  total: number;
}

export function parseGames(data: any): EspnGame[] {
  return (data.events ?? []).map((e: any) => {
    const c = e.competitions[0];
    const home = c.competitors.find((x: any) => x.homeAway === "home");
    const away = c.competitors.find((x: any) => x.homeAway === "away");
    return {
      id: e.id,
      date: e.date,
      completed: Boolean(c.status?.type?.completed),
      homeAbbr: home?.team?.abbreviation ?? "",
      awayAbbr: away?.team?.abbreviation ?? "",
      homeName: home?.team?.displayName ?? "",
      awayName: away?.team?.displayName ?? "",
      homeScore: Number(home?.score ?? 0),
      awayScore: Number(away?.score ?? 0),
      homeWinner: Boolean(home?.winner),
      awayWinner: Boolean(away?.winner),
      total: Number(home?.score ?? 0) + Number(away?.score ?? 0),
    };
  });
}

/** The game must end after the bet was placed, or last week's score grades it. */
export function findGame(allGames: EspnGame[], leg: any): EspnGame | null {
  const placed = new Date(leg.bets.created_at).getTime();
  const games = allGames.filter((g) => new Date(g.date).getTime() + 3 * 3600_000 > placed);
  if (leg.event_id) return games.find((g) => g.id === leg.event_id) ?? null;
  if (leg.team_abbr) {
    const abbr = leg.team_abbr.toUpperCase();
    return games.find((g) => g.homeAbbr === abbr || g.awayAbbr === abbr) ?? null;
  }
  return null;
}

const words = (s: string) => s.toLowerCase().split(/[\s/(),@]+/).filter(Boolean);

// Words a full-game bet may contain besides team names. Anything else (a player,
// "1H", "team total") means the final score may not settle it.
const PLAIN = new Set(["ml", "moneyline", "pk", "spread", "over", "under", "o", "u", "total", "points", "pts", "vs", "v", "at", "to", "win"]);
const SIGNED = /^[+-]\d{1,2}(\.\d)?$/; // -3, +7.5
const TOTAL = /^(over|under|o|u)?(\d{1,3}(?:\.\d)?)$/; // 47.5, o47.5
const MIN_GAME_TOTAL = 30; // below this it's a team total or a prop

/** Grade a leg from the final score, or null when the crew has to call it. */
export function resolveLeg(
  leg: any,
  game: EspnGame,
): "won" | "lost" | "push" | null {
  // Sportsbook odds have three or more digits; the rest is the bet itself.
  const text = words(leg.description ?? "").filter((w) => !/^[+-]\d{3,}$/.test(w));
  const home = words(`${game.homeAbbr} ${game.homeName}`);
  const away = words(`${game.awayAbbr} ${game.awayName}`);
  const plain = (w: string) => PLAIN.has(w) || home.includes(w) || away.includes(w);
  const extras = text.filter((w) => !plain(w));
  const stored = leg.line == null ? null : Number(leg.line);

  if (leg.market_type === "over_under") {
    const typed = extras.map((w) => w.match(TOTAL));
    if (typed.length > 1 || typed.some((m) => !m)) return null;
    const line = stored ?? (typed[0] ? Number(typed[0][2]) : NaN);
    const side = typed[0]?.[1] ?? text.find((w) => ["over", "under", "o", "u"].includes(w));
    if (!side || !(line >= MIN_GAME_TOTAL)) return null;
    if (game.total === line) return "push";
    return game.total > line === side.startsWith("o") ? "won" : "lost";
  }

  if (leg.market_type !== "moneyline" && leg.market_type !== "spread") return null;

  const abbr = (leg.team_abbr ?? "").toUpperCase();
  const isHome = game.homeAbbr === abbr;
  if (!isHome && game.awayAbbr !== abbr) return null;
  const teamScore = isHome ? game.homeScore : game.awayScore;
  const oppScore = isHome ? game.awayScore : game.homeScore;

  // "CHI @ BUF -3" is saved under CHI, but the bet is on BUF.
  const mine = isHome ? home : away;
  const theirs = isHome ? away : home;
  const marker = text.findIndex((w) => SIGNED.test(w) || w === "ml" || w === "moneyline");
  if (text.slice(0, marker + 1).some((w) => theirs.includes(w) && !mine.includes(w))) return null;

  if (extras.length > 1 || extras.some((w) => !SIGNED.test(w))) return null;
  const line = stored ?? (extras.length ? Number(extras[0]) : null);

  // A moneyline with a number on it is a spread the parser mislabeled.
  if (line === null) {
    if (leg.market_type === "spread") return null;
    if (isHome ? game.homeWinner : game.awayWinner) return "won";
    if (isHome ? game.awayWinner : game.homeWinner) return "lost";
    return teamScore === oppScore ? "push" : null;
  }
  const adjusted = teamScore + line;
  if (adjusted === oppScore) return "push";
  return adjusted > oppScore ? "won" : "lost";
}

/** Sort pending legs into graded results and legs whose finished game needs a manual W/L. */
export function gradeLegs(legs: any[], games: EspnGame[]) {
  const graded: { leg: any; result: "won" | "lost" | "push" }[] = [];
  const needsVerification: any[] = [];
  for (const leg of legs) {
    const game = findGame(games, leg);
    if (!game || !game.completed) continue;
    const result = resolveLeg(leg, game);
    if (result) graded.push({ leg, result });
    else if (!leg.verify_notified_at) needsVerification.push(leg);
  }
  return { graded, needsVerification };
}
