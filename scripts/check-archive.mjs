// Fails when a finished week in data/espn/boxscores disagrees with ESPN's
// official team totals (e.g. Monday night never made it in).
// Usage: node scripts/check-archive.mjs [year]
import fs from "fs";
import path from "path";

const year = Number(process.argv[2]) || 2026;
const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${year}/segments/0/leagues/833808174?view=mMatchupScore`;
const res = await fetch(url);
if (!res.ok) throw new Error(`ESPN HTTP ${res.status}`);
const { schedule } = await res.json();
const BENCH = new Set(["BE", "IR"]);
let checked = 0;
const bad = [];
const weeks = [...new Set(schedule.filter((g) => g.winner && g.winner !== "UNDECIDED").map((g) => g.matchupPeriodId))];
for (const week of weeks) {
  const file = path.join("data", "espn", "boxscores", `${year}-wk${String(week).padStart(2, "0")}.json`);
  const box = JSON.parse(fs.readFileSync(file, "utf8"));
  const sides = new Map([...box.matchups.flatMap((m) => [m.home, m.away]), ...(box.byes ?? [])].map((s) => [s.teamId, s]));
  for (const g of schedule.filter((x) => x.matchupPeriodId === week)) {
    for (const s of [g.home, g.away]) {
      if (s?.teamId == null) continue;
      checked++;
      const a = sides.get(s.teamId);
      const starters = a?.lineup.filter((e) => !BENCH.has(e.slot)).reduce((t, e) => t + e.points, 0);
      if (!a || Math.abs(starters - s.totalPoints) > 0.05 || Math.abs(a.points - s.totalPoints) > 0.05)
        bad.push(`week ${week} team ${s.teamId}: starters ${starters?.toFixed(2)}, saved ${a?.points}, ESPN ${s.totalPoints}`);
    }
  }
}
console.log(`${checked} team-weeks checked, ${bad.length} wrong`);
if (bad.length) {
  console.log(bad.slice(0, 20).join("\n"));
  process.exit(1);
}
