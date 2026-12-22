// Championship prop card. Every prop is graded from the archived Week 17 box
// score, so nobody has to keep score by hand.
export const PROPS_LOCK = "2027-01-01T01:15Z"; // prop_lock() in the database; keep in step

export const PROPS = [
  { id: "seed", text: "The higher seed wins the title" },
  { id: "close", text: "The final is decided by 10 points or fewer" },
  { id: "over", text: "The finalists combine for 250 or more" },
  { id: "both110", text: "Both finalists break 110" },
  { id: "star", text: "Some starter in the final scores 30 or more" },
  { id: "dud", text: "Some starter in the final scores under 2" },
  { id: "bench", text: "The loser left enough points on the bench to have won" },
] as const;

export type PropId = (typeof PROPS)[number]["id"];
export type PropPicks = Partial<Record<PropId, boolean>>;
export type PropResults = Record<PropId, boolean>;

export interface FinalistLine {
  seed: number;
  points: number;
  optimal: number;
  starters: number[];
}

export function gradeProps(a: FinalistLine, b: FinalistLine): PropResults | null {
  if (a.points === b.points) return null;
  const [win, lose] = a.points > b.points ? [a, b] : [b, a];
  const starters = [...a.starters, ...b.starters];
  return {
    seed: win.seed < lose.seed,
    close: win.points - lose.points <= 10,
    over: a.points + b.points >= 250,
    both110: lose.points > 110,
    star: starters.some((p) => p >= 30),
    dud: starters.some((p) => p < 2),
    bench: lose.optimal > win.points,
  };
}

export const scoreProps = (picks: PropPicks, results: PropResults) => PROPS.filter((p) => picks[p.id] === results[p.id]).length;
