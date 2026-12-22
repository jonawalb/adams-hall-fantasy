"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { fetchAll } from "@/lib/fetchAll";
import { useLiveSlate } from "@/lib/nflLive";
import { matchupAwards, nflAwards, type MatchupVote } from "@/lib/awards";
import { weekFinal, type Member, type PickRow, type Slate } from "@/lib/pickem";

export default function PickemAwards({ slate: base, winners }: { slate: Slate; winners: Record<string, number> }) {
  const slate = useLiveSlate(base);
  const supabase = getSupabase();
  const [data, setData] = useState<{ members: Member[]; picks: PickRow[]; votes: MatchupVote[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    Promise.all([
      supabase.from("members").select("id, display_name").order("display_name"),
      fetchAll<PickRow>((a, b) => supabase.from("picks").select("member_id, season, week, game_id, pick").eq("season", base.season).order("id").range(a, b)),
      fetchAll<MatchupVote>((a, b) => supabase.from("matchup_picks").select("member_id, matchup_id, pick_team_id").eq("season", base.season).order("id").range(a, b)),
    ]).then(([m, p, v]) => {
      if (!alive) return;
      const err = m.error ?? p.error ?? v.error;
      if (err) setError(err.message);
      else setData({ members: m.data as Member[], picks: p.data, votes: v.data });
    });
    return () => {
      alive = false;
    };
  }, [supabase, base.season]);

  const awards = useMemo(
    () => (data ? [...nflAwards(slate, data.picks, data.members), ...matchupAwards(winners, data.votes, data.members)] : []),
    [data, slate, winners],
  );
  const done = Object.values(slate.weeks).filter(weekFinal).length;

  if (error) return <p className="rounded-sm border border-blood/60 bg-blood/10 px-3 py-2 text-sm">Couldn&rsquo;t load picks: {error}</p>;
  if (!data) return <p className="kicker live-dot">{supabase ? "Counting picks…" : "Sign-in needed to count picks."}</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-cream-dim">{done >= 18 ? "Final. All 18 weeks counted." : `Through ${done} finished weeks. Engraved after Week 18.`}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {awards.map((a) => (
          <div key={a.title} className={`panel p-5 ${a.shame ? "border-blood/50" : "panel-gold"}`}>
            <p className={`kicker ${a.shame ? "text-blood" : ""}`}>{a.title}</p>
            <p className="font-head mt-2 text-xl font-semibold leading-tight">{a.names.join(", ")}</p>
            <p className="font-mono-num mt-1 text-sm text-cream-dim">{a.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
