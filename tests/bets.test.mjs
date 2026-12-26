// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { gradeLegs, parseGames } from "../supabase/functions/resolve-bets/grade.ts";
import { parseBetInput } from "../src/lib/parlayParser.ts";

// ESPN scoreboard shape, with real Week 15 2026 finals plus the Week 16 Monday night game.
const event = (id, date, [away, awayName, awayScore], [home, homeName, homeScore], completed = true) => ({
  id,
  date,
  competitions: [{
    status: { type: { completed } },
    competitors: [
      { homeAway: "home", winner: completed && homeScore > awayScore, score: String(homeScore), team: { abbreviation: home, displayName: homeName } },
      { homeAway: "away", winner: completed && awayScore > homeScore, score: String(awayScore), team: { abbreviation: away, displayName: awayName } },
    ],
  }],
});
const KC = "Kansas City Chiefs", NE = "New England Patriots";
const chiBuf = event("401873126", "2026-12-20T01:20Z", ["CHI", "Chicago Bears", 28], ["BUF", "Buffalo Bills", 34]);
const balPit = event("401873128", "2026-12-20T18:00Z", ["BAL", "Baltimore Ravens", 13], ["PIT", "Pittsburgh Steelers", 13]);
const mnf = event("401873139", "2026-12-22T01:15Z", ["NE", NE, 23], ["KC", KC, 20]);
const mnfLive = event("401873139", "2026-12-22T01:15Z", ["NE", NE, 23], ["KC", KC, 20], false);
const nextMnf = event("401873155", "2026-12-29T01:15Z", ["NYG", "New York Giants", 0], ["DET", "Detroit Lions", 0], false);
const week = parseGames({ events: [chiBuf, balPit, mnf] });

// What the bet book saves for one typed line.
const saved = (text, created_at = "2026-12-17T18:00:00Z") => {
  const [leg] = parseBetInput(text).legs;
  return { id: 1, description: leg.description, market_type: leg.marketType, team_abbr: leg.teamAbbr, line: null, odds: leg.odds, bets: { created_at } };
};
/** "won", "lost", "push", "ask" (needs a manual grade), "unmatched" (no game after a week) or "wait". */
const grade = (leg, games = week, now = Date.parse("2026-12-22T06:00:00Z")) => {
  const { graded, needsVerification, unmatched } = gradeLegs([leg], games, now);
  return graded[0]?.result ?? (needsVerification.length ? "ask" : unmatched.length ? "unmatched" : "wait");
};
const check = (cases) => {
  for (const [text, want] of cases) assert.equal(grade(saved(text)), want, text);
};

test("moneylines grade on the winner", () => {
  check([["BUF ML -150", "won"], ["CHI ML +130", "lost"], ["BUF -150", "won"], ["CHI", "lost"]]);
});

test("a tied game pushes the moneyline", () => {
  check([["BAL ML -120", "push"], ["PIT ML +100", "push"]]);
});

test("spreads use the typed line", () => {
  // Bills won by 6.
  check([
    ["BUF -3 -110", "won"], ["BUF -6.5 -110", "lost"], ["BUF -6 -110", "push"], ["BUF -10", "lost"], ["BUF -10.5", "lost"],
    ["CHI +7 -110", "won"], ["CHI +3.5 -110", "lost"], ["CHI +6 -110", "push"], ["Bills BUF -6.5 spread -110", "lost"],
  ]);
});

test("a tied game still settles spreads", () => {
  check([["BAL -1.5 -110", "lost"], ["PIT +1.5 -110", "won"]]);
});

test("totals use the typed line and side", () => {
  // 62 points.
  check([
    ["Over 47.5 BUF -110", "won"], ["Over 65.5 BUF -110", "lost"], ["Under 65.5 BUF -110", "won"], ["Under 47.5 BUF -110", "lost"],
    ["Over 62 BUF", "push"], ["Under 62 BUF", "push"], ["BUF o47.5", "won"], ["o47.5 BUF", "won"], ["u47.5 BUF", "lost"],
  ]);
});

test("a stored line wins over the description", () => {
  assert.equal(grade({ ...saved("BUF -3 -110"), line: -7 }), "lost");
});

test("legs the final score cannot settle go to the crew", () => {
  check([
    ["BUF Allen over 1.5 passing TDs", "ask"], ["BUF over 27.5", "ask"], ["BUF ML 1H", "ask"], ["BUF -3 1st half", "ask"],
    ["CHI @ BUF -3", "ask"], ["CHI @ BUF ML", "ask"], ["BUF Allen anytime TD", "ask"],
  ]);
  assert.equal(grade({ ...saved("BUF spread"), line: null }), "ask");
  assert.equal(grade({ ...saved("BUF Allen anytime TD"), verify_notified_at: "2026-12-21T00:00:00Z" }), "wait");
});

test("an unfinished game stays pending, whatever the score", () => {
  const live = parseGames({ events: [mnfLive, nextMnf] });
  for (const text of ["NE ML", "KC -3 -110", "Over 40.5 KC", "DET ML", "KC Kelce anytime TD"]) {
    assert.equal(grade(saved(text), live), "wait", text);
  }
});

test("the Monday night game grades once it ends, after midnight UTC", () => {
  check([["NE ML +120", "won"], ["KC ML -140", "lost"], ["KC +3 -110", "push"], ["Under 43.5 NE -110", "won"]]);
});

test("a parlay waits on its Monday leg and grades the rest", () => {
  const legs = [saved("BUF ML"), saved("NE ML")];
  const { graded, needsVerification } = gradeLegs(legs, parseGames({ events: [chiBuf, mnfLive] }));
  assert.deepEqual(graded.map((g) => [g.leg.team_abbr, g.result]), [["BUF", "won"]]);
  assert.equal(needsVerification.length, 0);
});

test("last week's final never grades a new bet", () => {
  assert.equal(grade(saved("NE ML", "2026-12-22T17:00:00Z")), "wait");
  // Placed during the game: still that game.
  assert.equal(grade(saved("NE ML", "2026-12-22T03:00:00Z")), "won");
});

test("a team not on the scoreboard waits", () => {
  assert.equal(grade(saved("DAL ML")), "wait");
});

test("team names work without an abbreviation", () => {
  check([
    ["Bills -3 -110", "won"], ["Bills -6.5 -110", "lost"], ["Bears +6 -110", "push"], ["Buffalo Bills ML -150", "won"],
    ["Bills -150", "won"], ["Bears +130", "lost"], ["Pats ML +120", "won"], ["Bills -3 vs Bears", "won"],
    ["New England Patriots +3", "won"], ["Ravens ML", "push"],
  ]);
});

test("totals work with a slashed matchup or team names", () => {
  check([
    ["Over 47.5 CHI/BUF -110", "won"], ["Under 47.5 buf/chi", "lost"], ["Over 47.5 Bears/Bills", "won"],
    ["Over 43.5 NE @ KC", "lost"], ["o47.5 Bills", "won"],
  ]);
});

test("ambiguous names are never guessed", () => {
  check([
    ["CHI/BUF -3 -110", "ask"], ["Bears @ Bills -3", "ask"], ["Bills Bears", "ask"], ["Bills team total over 30.5", "ask"],
    ["Boise State Bears -3", "ask"],
    // Two different games, a city that may be a college, or lowercase words.
    ["Bills/Chiefs ML", "wait"], ["Buffalo -3 -110", "wait"], ["no touchdown in the first min", "wait"],
  ]);
});

test("rival teams that share a city need the nickname", () => {
  const la = parseGames({ events: [event("1", "2026-12-20T21:25Z", ["LAC", "Los Angeles Chargers", 17], ["LAR", "Los Angeles Rams", 24])] });
  assert.equal(grade(saved("Rams -3 -110"), la), "won");
  assert.equal(grade(saved("Chargers ML"), la), "lost");
  assert.equal(grade(saved("Los Angeles Rams -3 -110"), la), "won");
  assert.equal(grade({ ...saved("Los Angeles -3 -110"), event_id: "1" }, la), "ask");
});

test("a leg that matches no game is raised with the crew once, after a week", () => {
  const leg = saved("Buffalo -3 -110", "2026-12-17T18:00:00Z");
  assert.equal(grade(leg, week, Date.parse("2026-12-24T17:00:00Z")), "wait");
  assert.equal(grade(leg, week, Date.parse("2026-12-24T19:00:00Z")), "unmatched");
  assert.equal(grade({ ...leg, verify_notified_at: "2026-12-24T19:00:00Z" }, week, Date.parse("2026-12-25T19:00:00Z")), "wait");
  // A matched game that hasn't finished is not "unmatched", however old the bet.
  const live = parseGames({ events: [mnfLive] });
  assert.equal(grade(saved("Chiefs ML", "2026-12-01T18:00:00Z"), live), "wait");
});
