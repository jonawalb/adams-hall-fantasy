// Supabase Edge Function: auto-resolve pending bet legs using ESPN NFL scores.
// Called every 15 minutes by pg_cron via pg_net.
// For legs it can't resolve (props, no game matched within a week), sends targeted push
// notifications to the verification crew (everyone except the bettor).

import { createClient } from "npm:@supabase/supabase-js@2";
import { gradeLegs, parseGames, type EspnGame } from "./grade.ts";

const ESPN_SCOREBOARD =
  "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

async function fetchScoreboard(): Promise<EspnGame[]> {
  const res = await fetch(ESPN_SCOREBOARD, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
  });
  if (!res.ok) {
    console.error(`ESPN scoreboard HTTP ${res.status}`);
    return [];
  }
  const data = await res.json();
  return parseGames(data);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceRoleKey);

  // Load pending legs with their parent bet info.
  const { data: pendingLegs } = await admin
    .from("bet_legs")
    .select("*, bets!inner(id, posted_by, bettor_tag, created_at, result)")
    .or("result.is.null,result.eq.pending")
    // Bets settled by hand stay as they were graded.
    .or("result.is.null,result.eq.pending", { referencedTable: "bets" });

  if (!pendingLegs || pendingLegs.length === 0) {
    return Response.json({ message: "no pending legs", resolved: 0 });
  }

  const games = await fetchScoreboard();
  if (games.length === 0) {
    return Response.json({ message: "no games on scoreboard", resolved: 0 });
  }

  const { graded, needsVerification, unmatched } = gradeLegs(pendingLegs, games);
  for (const { leg, result } of graded) {
    await admin
      .from("bet_legs")
      .update({ result, resolved_at: new Date().toISOString() })
      .eq("id", leg.id);
  }

  // Send targeted notifications for legs needing manual verification.
  const toAsk = [...needsVerification, ...unmatched];
  if (toAsk.length > 0) {
    const { data: allMembers } = await admin
      .from("members")
      .select("id, display_name");

    for (const leg of toAsk) {
      const bet = leg.bets;
      const bettorId = bet.posted_by;
      const verifiers = (allMembers ?? [])
        .filter((m: any) => m.id !== bettorId)
        .map((m: any) => m.id);

      const bettorName = (allMembers ?? []).find(
        (m: any) => m.id === bettorId,
      )?.display_name ?? "Someone";
      const tag = bet.bettor_tag ?? "jorge";

      const pushed = await fetch(`${supabaseUrl}/functions/v1/send-notification`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          title: "Verify Bet",
          body: `${bettorName}: ${leg.description} — ${unmatched.includes(leg) ? "no game matched" : "game over"}, needs W/L`,
          url: `/betting/${tag}s-book/`,
          member_ids: verifiers,
        }),
      });
      if (!pushed.ok) continue; // try again next run
      // Ask once per leg, not every 15 minutes.
      await admin
        .from("bet_legs")
        .update({ verify_notified_at: new Date().toISOString() })
        .eq("id", leg.id);
    }
  }

  return Response.json({ resolved: graded.length, needsVerification: toAsk.length });
});
