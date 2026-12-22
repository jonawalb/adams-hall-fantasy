// Server-only scouting for the Bracket Challenge: implied odds from a Monte
// Carlo of each team's 2026 weekly scoring, each owner's playoff résumé, and
// one data-backed fun fact per team.
import type { Season } from "./espn";
import type { BracketData, Scout, Slot } from "./bracket";
import { standings } from "./stats";
import { series, currentOwners } from "./rivalry";

const SIMS = 20000;
const f1 = (n: number) => n.toFixed(1);

/** Deterministic RNG so every build shows the same odds for the same data. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weeklyScores(season: Season, teamId: number): { week: number; pts: number; won: boolean }[] {
  return season.games
    .filter((g) => g.week <= season.regSeasonWeeks && g.winner !== "UNDECIDED" && (g.homeId === teamId || g.awayId === teamId))
    .map((g) => {
      const home = g.homeId === teamId;
      return { week: g.week, pts: home ? g.homePts : g.awayPts, won: g.winner === (home ? "HOME" : "AWAY") };
    })
    .sort((a, b) => a.week - b.week);
}

interface Resume {
  trips: number;
  w: number;
  l: number;
  titles: number[];
  finalsLost: number[];
}

function resume(history: Season[], ownerId: string): Resume {
  const r: Resume = { trips: 0, w: 0, l: 0, titles: [], finalsLost: [] };
  for (const s of history) {
    const t = s.teams.find((x) => x.ownerId === ownerId);
    if (!t || !s.isCompleted) continue;
    if (t.playoffSeed && t.playoffSeed <= s.playoffTeamCount) r.trips++;
    if (t.finalRank === 1) r.titles.push(s.year);
    if (t.finalRank === 2) r.finalsLost.push(s.year);
    for (const g of s.games) {
      if (g.tier !== "WINNERS_BRACKET" || g.winner === "UNDECIDED" || g.winner === "TIE") continue;
      if (g.homeId !== t.id && g.awayId !== t.id) continue;
      if ((g.winner === "HOME") === (g.homeId === t.id)) r.w++;
      else r.l++;
    }
  }
  return r;
}

function resumeLine(r: Resume): string {
  if (r.trips === 0) return "First playoff trip ever";
  const parts = [`${r.trips} trip${r.trips === 1 ? "" : "s"}`, `${r.w}–${r.l} in playoff games`];
  if (r.titles.length) parts.push(`🏆 ${r.titles.join(", ")}`);
  else if (r.finalsLost.length) parts.push(`lost title game ${r.finalsLost.join(", ")}`);
  else parts.push("no titles");
  return parts.join(" · ");
}

export function scoutBracket(data: BracketData, seasons: Season[]): BracketData {
  const season = seasons.find((s) => s.year === data.season)!;
  const history = seasons.filter((s) => s.year < data.season);
  const lines = new Map(standings(season).map((l) => [l.team.id, l]));
  const owners = currentOwners(seasons);
  const ownerOf = (id: string) => owners.find((o) => o.id === id)!;

  // Scoring model: blend season average with the last five weeks; spread = season SD.
  const model = new Map<number, { mean: number; sd: number; scores: ReturnType<typeof weeklyScores> }>();
  for (const t of data.teams) {
    const scores = weeklyScores(season, t.id);
    const all = scores.map((s) => s.pts);
    const avg = all.reduce((a, b) => a + b, 0) / all.length;
    const last = all.slice(-5);
    const recent = last.reduce((a, b) => a + b, 0) / last.length;
    const sd = Math.sqrt(all.reduce((a, b) => a + (b - avg) ** 2, 0) / Math.max(1, all.length - 1));
    model.set(t.id, { mean: 0.5 * avg + 0.5 * recent, sd, scores });
  }

  // Monte Carlo the whole bracket.
  const rand = mulberry32(20261215);
  const normal = () => {
    const u = 1 - rand();
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const won = new Map(data.games.map((g) => [g.slot, g.winner]));
  const play = (slot: Slot, a: number, b: number) => {
    const actual = won.get(slot);
    if (actual != null) return actual; // already played
    const ma = model.get(a)!, mb = model.get(b)!;
    return ma.mean + ma.sd * normal() >= mb.mean + mb.sd * normal() ? a : b;
  };
  const seed = (n: number) => data.teams.find((t) => t.seed === n)!.id;
  const finals = new Map<number, number>();
  const titles = new Map<number, number>();
  for (let i = 0; i < SIMS; i++) {
    const q1 = play("q1", seed(4), seed(5));
    const q2 = play("q2", seed(3), seed(6));
    const s1 = play("s1", seed(1), q1);
    const s2 = play("s2", seed(2), q2);
    finals.set(s1, (finals.get(s1) ?? 0) + 1);
    finals.set(s2, (finals.get(s2) ?? 0) + 1);
    const c = play("champ", s1, s2);
    titles.set(c, (titles.get(c) ?? 0) + 1);
  }

  // Seed history across past seasons (same 6-team format every year).
  const seedTitles = new Map<number, number>();
  for (const s of history) {
    if (!s.isCompleted) continue;
    const champ = s.teams.find((t) => t.finalRank === 1);
    if (champ) seedTitles.set(champ.playoffSeed, (seedTitles.get(champ.playoffSeed) ?? 0) + 1);
  }
  const pastYears = history.filter((s) => s.isCompleted).length;

  const playoffMeans = [...model.values()].map((m) => m.mean);
  const highs = data.teams.map((t) => ({ id: t.id, ...model.get(t.id)!.scores.reduce((a, b) => (b.pts > a.pts ? b : a)) }));
  const topWeek = highs.reduce((a, b) => (b.pts > a.pts ? b : a));
  const pfRank = [...season.teams].sort((a, b) => b.pointsFor - a.pointsFor).map((t) => t.id);

  // Candidate facts per team, scored by how striking they are; greedy pick avoids repeats.
  type Fact = { kind: string; score: number; text: string };
  const candidates = new Map<number, Fact[]>();
  for (const t of data.teams) {
    const m = model.get(t.id)!;
    const line = lines.get(t.id)!;
    const team = season.teams.find((x) => x.id === t.id)!;
    const r = resume(history, t.ownerId);
    const facts: Fact[] = [];
    const ap = `${line.allPlayWins}–${line.allPlayLosses}`;
    if (line.luck > 0.08) facts.push({ kind: "luck", score: line.luck * 10, text: `Record says ${t.record}. All-play says ${ap}. Living on borrowed luck.` });
    if (line.luck < -0.08) facts.push({ kind: "luck", score: -line.luck * 10, text: `All-play record ${ap}: better than ${t.record} looks. The schedule got robbed.` });
    let streak = 0;
    const last = m.scores[m.scores.length - 1];
    for (let i = m.scores.length - 1; i >= 0 && m.scores[i].won === last.won; i--) streak++;
    if (streak >= 3) facts.push({ kind: "streak", score: streak * 0.4, text: `${last.won ? "Won" : "Lost"} ${streak} straight to close the regular season.` });
    if (topWeek.id === t.id) facts.push({ kind: "high", score: 1.8, text: `Dropped ${f1(topWeek.pts)} in Week ${topWeek.week}, the best week by any playoff team.` });
    const rank = pfRank.indexOf(t.id) + 1;
    if (rank === 1) facts.push({ kind: "pf", score: 2, text: `Most points in the league (${f1(team.pointsFor)}) and still only the ${t.seed} seed.` });
    if (m.mean === Math.min(...playoffMeans)) facts.push({ kind: "pf", score: 1.2, text: `Weakest scoring form in the field (${f1(m.mean)}/wk lately). Got here anyway.` });
    const recent = m.scores.slice(-5).reduce((a, b) => a + b.pts, 0) / Math.min(5, m.scores.length);
    const season_avg = m.scores.reduce((a, b) => a + b.pts, 0) / m.scores.length;
    if (recent - season_avg > 10) facts.push({ kind: "form", score: (recent - season_avg) / 8, text: `Heating up: ${f1(recent)}/wk over the last five vs ${f1(season_avg)} on the season.` });
    if (season_avg - recent > 10) facts.push({ kind: "form", score: (season_avg - recent) / 8, text: `Fading: ${f1(recent)}/wk over the last five vs ${f1(season_avg)} on the season.` });
    if (r.titles.includes(data.season - 1)) facts.push({ kind: "title", score: 3, text: `Defending champion. Won it all in ${data.season - 1}.` });
    else if (r.trips >= 2 && r.titles.length === 0) facts.push({ kind: "title", score: 1 + r.trips * 0.3, text: `${r.trips} playoff trips, zero rings.` });
    if (r.trips === 0) facts.push({ kind: "title", score: 1.4, text: `Never made the playoffs before this year.` });
    const st = seedTitles.get(t.seed) ?? 0;
    if (pastYears) facts.push({ kind: "seed", score: st === 0 ? 1.1 : 0.6, text: st === 0 ? `No ${t.seed} seed has won the title in ${pastYears} years of this league.` : `The ${t.seed} seed has won ${st} of ${pastYears} titles.` });
    // First-round opponent series (wildcard teams only).
    const opp = t.seed === 3 ? 6 : t.seed === 6 ? 3 : t.seed === 4 ? 5 : t.seed === 5 ? 4 : null;
    if (opp) {
      const o = data.teams.find((x) => x.seed === opp)!;
      const sr = series(seasons, ownerOf(t.ownerId), ownerOf(o.ownerId));
      if (sr.meetings.length >= 2) {
        const lead = sr.aWins - sr.bWins;
        facts.push({ kind: "h2h", score: 0.8 + Math.abs(lead) * 0.3, text: `${sr.aWins}–${sr.bWins}${sr.ties ? `–${sr.ties}` : ""} all-time against ${o.owner}, the wildcard opponent.` });
      }
    }
    candidates.set(t.id, facts.sort((a, b) => b.score - a.score));
  }
  const used = new Map<string, number>();
  const fact = new Map<number, string>();
  // Strongest facts claim their team first, at most two of any kind across the field.
  const ranked = data.teams
    .flatMap((t) => candidates.get(t.id)!.map((f) => ({ id: t.id, f })))
    .sort((a, b) => b.f.score - a.f.score);
  for (const { id, f } of ranked) {
    if (fact.has(id) || (used.get(f.kind) ?? 0) >= 2) continue;
    used.set(f.kind, (used.get(f.kind) ?? 0) + 1);
    fact.set(id, f.text);
  }
  for (const t of data.teams) if (!fact.has(t.id) && candidates.get(t.id)![0]) fact.set(t.id, candidates.get(t.id)![0].text);

  const teams = data.teams.map((t) => {
    const m = model.get(t.id)!;
    const scout: Scout = {
      mean: Math.round(m.mean * 10) / 10,
      sd: Math.round(m.sd * 10) / 10,
      finalPct: (finals.get(t.id) ?? 0) / SIMS,
      titlePct: (titles.get(t.id) ?? 0) / SIMS,
      resume: resumeLine(resume(history, t.ownerId)),
      fact: fact.get(t.id) ?? "",
    };
    return { ...t, scout };
  });
  return { ...data, teams };
}
