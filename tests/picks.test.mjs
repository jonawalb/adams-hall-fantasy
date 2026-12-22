// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { fetchAll } from "../src/lib/fetchAll.ts";
import { leaderboard, weekFinal } from "../src/lib/pickem.ts";

// Stands in for Supabase, which silently caps every response at 1,000 rows.
const capped = (rows) => async (from, to) => ({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null });

test("fetchAll reads past the 1,000-row cap", async () => {
  for (const n of [0, 999, 1000, 1001, 1426, 2000, 2500]) {
    const rows = Array.from({ length: n }, (_, id) => ({ id }));
    assert.deepEqual((await fetchAll(capped(rows))).data, rows);
  }
});

test("fetchAll reports an error instead of a short list", async () => {
  const { error } = await fetchAll(async () => ({ data: null, error: { message: "boom" } }));
  assert.equal(error.message, "boom");
});

const game = (id, completed) => ({ id, completed, winner: completed ? "home" : null });

test("a week is final only after its last game", () => {
  assert.equal(weekFinal({ games: [game("sun", true), game("mon", false)] }), false);
  assert.equal(weekFinal({ games: [game("sun", true), game("mon", true)] }), true);
  assert.equal(weekFinal({ games: [] }), false);
  assert.equal(weekFinal(undefined), false);
});

test("leaderboard counts late-season picks", () => {
  const picks = [{ member_id: "a", season: 2026, week: 15, game_id: "mon", pick: "home" }];
  const [row] = leaderboard([game("mon", true)], picks, [{ id: "a", display_name: "A" }]);
  assert.deepEqual([row.correct, row.made], [1, 1]);
});

test("ties come out of the total", async () => {
  const { counted } = await import("../src/lib/pickem.ts");
  assert.equal(counted({ completed: true, winner: null }), false);
  assert.equal(counted({ completed: true, winner: "home" }), true);
  assert.equal(counted({ completed: false, winner: null }), true);
});

test("finals props grade from the box score", async () => {
  const { gradeProps, scoreProps } = await import("../src/lib/props.ts");
  const win = { seed: 4, points: 131, optimal: 150, starters: [31, 12, 1.5] };
  const lose = { seed: 1, points: 121, optimal: 135, starters: [20, 14] };
  const r = gradeProps(lose, win);
  assert.deepEqual(r, { seed: false, close: true, over: true, both110: true, star: true, dud: true, bench: true });
  assert.equal(scoreProps({ seed: false, close: false }, r), 1);
});
