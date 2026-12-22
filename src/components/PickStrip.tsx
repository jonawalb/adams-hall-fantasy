"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import { PICKS_SAVED } from "@/lib/useDraft";
import { fetchOpenWeek } from "@/lib/nflLive";
import { formatKickoff, hasKickedOff } from "@/lib/pickem";

const HIDE_ON = ["/login", "/welcome"];
interface Owed {
  week: number;
  nfl: number;
  nextKickoff: string;
  matchup: boolean;
}

/**
 * Site-wide nudge: what the signed-in member still owes this week, and when it
 * locks. `matchupWeek` is the newest league week this build knows about, so it
 * never asks for matchups the site can't show yet (or after the season ends).
 */
export default function PickStrip({ matchupWeek }: { matchupWeek: number }) {
  const supabase = getSupabase();
  const user = useUser();
  const pathname = usePathname() ?? "";
  const [owed, setOwed] = useState<Owed | null>(null);
  const [version, setVersion] = useState(0);
  const userId = user?.id;

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(PICKS_SAVED, bump);
    return () => window.removeEventListener(PICKS_SAVED, bump);
  }, []);

  useEffect(() => {
    if (!supabase || !userId) return;
    let alive = true;
    (async () => {
      try {
        const wk = await fetchOpenWeek();
        if (!wk || !alive) return;
        const mine = (table: "picks" | "matchup_picks", col: string) =>
          supabase.from(table).select(col).eq("member_id", userId).eq("season", wk.season).eq("week", wk.week);
        const [p, m] = await Promise.all([mine("picks", "game_id"), mine("matchup_picks", "matchup_id")]);
        if (!alive || p.error || m.error) return;
        const have = new Set((p.data as unknown as { game_id: string }[]).map((r) => r.game_id));
        const open = wk.games.filter((g) => !hasKickedOff(g));
        const missing = open.filter((g) => !have.has(g.id));
        const weekStarted = open.length < wk.games.length;
        const matchup = wk.week === matchupWeek && !weekStarted && (m.data ?? []).length === 0;
        const next = matchup ? wk.games[0]?.date : missing[0]?.date;
        setOwed(next && (missing.length || matchup) ? { week: wk.week, nfl: missing.length, nextKickoff: next, matchup } : null);
      } catch {
        // offline or ESPN hiccup: no nudge
      }
    })();
    return () => {
      alive = false;
    };
  }, [supabase, userId, pathname, matchupWeek, version]);

  if (!userId || !owed || HIDE_ON.some((p) => pathname.startsWith(p))) return null;
  const parts = [owed.nfl ? `${owed.nfl} NFL pick${owed.nfl === 1 ? "" : "s"}` : "", owed.matchup ? "your matchup picks" : ""].filter(Boolean);
  return (
    <Link
      href={owed.nfl ? "/pickem" : "/season/matchup-pickem"}
      className="font-head block border-b border-gold/40 bg-gold/10 px-4 py-2 text-center text-sm font-semibold uppercase tracking-wider text-gold-bright hover:bg-gold/20"
    >
      Week {owed.week}: you owe {parts.join(" and ")} · next lock {formatKickoff(owed.nextKickoff)} ET →
    </Link>
  );
}
