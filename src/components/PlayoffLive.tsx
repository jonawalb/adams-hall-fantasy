"use client";

import { useEffect, useState } from "react";
import TeamLogo from "@/components/TeamLogo";

const URL =
  "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{season}/segments/0/leagues/833808174?view=mLiveScoring&view=mMatchupScore&view=mStatus";

export interface LiveTeam {
  id: number;
  name: string;
  owner: string;
  logo: string | null;
}

interface Side {
  teamId: number;
  points: number;
  projected: number;
  winPct: number | null;
}
interface LiveGame {
  id: number;
  tier: string;
  decided: boolean;
  winnerId: number | null;
  sides: [Side, Side];
}

/** This week's playoff games with live points and ESPN's projections, refreshed every minute. */
export default function PlayoffLive({ season, regSeasonWeeks, teams, winnersOnly = false }: { season: number; regSeasonWeeks: number; teams: LiveTeam[]; winnersOnly?: boolean }) {
  const [state, setState] = useState<{ week: number; games: LiveGame[] } | null>(null);

  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(URL.replace("{season}", String(season)))
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          if (stop || !raw?.schedule) return;
          const week: number = raw.status?.currentMatchupPeriod ?? 0;
          /* eslint-disable @typescript-eslint/no-explicit-any */
          const side = (s: any, decided: boolean): Side => ({
            teamId: s.teamId,
            points: decided ? s.totalPoints ?? 0 : s.totalPointsLive ?? s.totalPoints ?? 0,
            projected: s.totalProjectedPointsLive ?? s.totalProjectedPoints ?? 0,
            winPct: typeof s.winProbability === "number" ? s.winProbability : null,
          });
          const games: LiveGame[] = raw.schedule
            .filter((g: any) => g.matchupPeriodId === week && (!winnersOnly || g.playoffTierType === "WINNERS_BRACKET") && g.home?.teamId != null && g.away?.teamId != null)
            .map((g: any) => {
              const decided = Boolean(g.winner) && g.winner !== "UNDECIDED";
              return {
                id: g.id,
                tier: g.playoffTierType ?? "NONE",
                decided,
                winnerId: g.winner === "HOME" ? g.home.teamId : g.winner === "AWAY" ? g.away.teamId : null,
                sides: [side(g.away, decided), side(g.home, decided)],
              };
            })
            .sort((a: LiveGame, b: LiveGame) => Number(b.tier === "WINNERS_BRACKET") - Number(a.tier === "WINNERS_BRACKET"));
          /* eslint-enable @typescript-eslint/no-explicit-any */
          setState({ week, games });
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [season, winnersOnly]);

  if (!state || state.week <= regSeasonWeeks || !state.games.length) return null;
  const byId = new Map(teams.map((t) => [t.id, t]));
  const round = state.week - regSeasonWeeks;
  const title = round === 1 ? "Wildcard week" : round === 2 ? "Semifinal week" : "Championship week";
  const started = state.games.some((g) => g.sides.some((s) => s.points > 0));

  return (
    <section className="panel space-y-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl text-gold-bright sm:text-2xl">{title.toUpperCase()}</h2>
        <p className="text-xs text-cream-dim">
          Week {state.week} · {started ? "live scores, nothing is final until Monday night ends" : "ESPN projections until kickoff"}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {state.games.map((g) => {
          const real = g.tier === "WINNERS_BRACKET";
          return (
            <div key={g.id} className={`rounded-sm border bg-felt-deep/50 p-3 ${real ? "border-gold" : "border-line"}`}>
              <p className="text-[0.65rem] uppercase tracking-widest text-cream-dim">
                {real ? (round >= 3 ? "Championship" : "Winners bracket") : "Consolation"} · {g.decided ? "Final" : started ? "Live" : "Upcoming"}
              </p>
              {g.sides.map((s) => {
                const t = byId.get(s.teamId);
                const ahead = g.decided ? g.winnerId === s.teamId : (s.winPct ?? 0) > 0.5;
                return (
                  <div key={s.teamId} className="mt-2 flex items-center gap-2">
                    <TeamLogo src={t?.logo ?? null} owner={t?.owner ?? "?"} className="h-7 w-7" />
                    <span className="min-w-0 flex-1">
                      <span className="font-head block truncate text-sm font-semibold leading-tight">{t?.owner ?? "?"}</span>
                      <span className="block truncate text-[11px] leading-tight text-cream-dim">{t?.name}</span>
                    </span>
                    <span className="text-right">
                      <span className={`font-mono-num block text-base leading-tight ${ahead ? "text-gold-bright" : ""}`}>{s.points.toFixed(1)}</span>
                      {!g.decided && (
                        <span className="font-mono-num block text-[11px] leading-tight text-cream-dim">
                          proj {s.projected.toFixed(0)}
                          {s.winPct != null && ` · ${Math.round(s.winPct * 100)}%`}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
