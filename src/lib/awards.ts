// Pick'em season awards, from finished weeks only.
import { counted, weekFinal, type Member, type PickRow, type Slate } from "./pickem";

export interface Award {
  title: string;
  value: string;
  names: string[];
  shame?: boolean;
}

/** Fewest picks for a win rate to count, so a 9-for-10 cameo can't win it. */
const MIN_PICKS = 100;
const MIN_WEEK = 10;

export function nflAwards(slate: Slate, picks: PickRow[], members: Member[]): Award[] {
  const weeks = Object.values(slate.weeks).filter(weekFinal);
  if (!weeks.length || !picks.length) return [];
  const name = new Map(members.map((m) => [m.id, m.display_name]));
  const byGame = new Map<string, PickRow[]>();
  for (const p of picks) byGame.set(p.game_id, [...(byGame.get(p.game_id) ?? []), p]);

  const line = new Map(members.map((m) => [m.id, { right: 0, made: 0, contrarian: 0, missed: 0 }]));
  const weekly: { id: string; week: number; right: number; made: number }[] = [];
  for (const w of weeks) {
    const wk = new Map(members.map((m) => [m.id, { right: 0, made: 0 }]));
    for (const g of w.games.filter(counted)) {
      const votes = byGame.get(g.id) ?? [];
      for (const v of votes) {
        const row = wk.get(v.member_id);
        const all = line.get(v.member_id);
        if (!row || !all) continue;
        row.made++;
        if (v.pick !== g.winner) continue;
        row.right++;
        if (votes.filter((x) => x.pick === v.pick).length * 2 < votes.length) all.contrarian++;
      }
    }
    for (const [id, r] of wk) {
      const all = line.get(id)!;
      all.right += r.right;
      all.made += r.made;
      if (r.made === 0) all.missed++;
      weekly.push({ id, week: w.week, ...r });
    }
  }

  const out: Award[] = [];
  const give = <T,>(title: string, rows: T[], score: (r: T) => number, label: (r: T) => string, value: (r: T) => string, shame = false) => {
    if (!rows.length) return;
    const top = Math.max(...rows.map(score));
    const winners = rows.filter((r) => score(r) === top);
    out.push({ title, value: value(winners[0]), names: [...new Set(winners.map(label))], shame });
  };
  const lines = [...line].map(([id, l]) => ({ id, ...l }));
  const who = (r: { id: string }) => name.get(r.id) ?? "?";
  const whoWeek = (r: { id: string; week: number }) => `${who(r)} (Wk ${r.week})`;
  const fullWeeks = weekly.filter((w) => w.made >= MIN_WEEK);
  give("Most correct picks", lines, (l) => l.right, who, (l) => `${l.right} right`);
  give("Sharpest", lines.filter((l) => l.made >= MIN_PICKS), (l) => l.right / l.made, who, (l) => `${((100 * l.right) / l.made).toFixed(1)}% on ${l.made} picks`);
  give("Best contrarian", lines.filter((l) => l.contrarian), (l) => l.contrarian, who, (l) => `${l.contrarian} wins against the crowd`);
  give("Best week", fullWeeks, (w) => w.right / w.made, whoWeek, (w) => `${w.right} of ${w.made}`);
  give("Worst week", fullWeeks, (w) => -w.right / w.made, whoWeek, (w) => `${w.right} of ${w.made}`, true);
  give("Biggest wuss", lines.filter((l) => l.missed), (l) => l.missed, who, (l) => `${l.missed} weeks without a pick`, true);
  return out;
}

export interface MatchupVote {
  member_id: string;
  matchup_id: string;
  pick_team_id: number;
}

export function matchupAwards(winners: Record<string, number>, picks: MatchupVote[], members: Member[]): Award[] {
  const rows = members
    .map((m) => {
      const mine = picks.filter((p) => p.member_id === m.id && winners[p.matchup_id] != null);
      return { name: m.display_name, made: mine.length, right: mine.filter((p) => winners[p.matchup_id] === p.pick_team_id).length };
    })
    .filter((r) => r.made);
  if (!rows.length) return [];
  const top = Math.max(...rows.map((r) => r.right));
  return [{ title: "Best matchup picker", value: `${top} right`, names: rows.filter((r) => r.right === top).map((r) => r.name) }];
}
