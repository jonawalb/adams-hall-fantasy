import slateData from "../../../../data/nfl/slate.json";
import PickemAwards from "@/components/PickemAwards";
import { availableSeasons, loadSeason } from "@/lib/espn";
import { pickemWeeks } from "@/lib/matchups";
import type { Slate } from "@/lib/pickem";

export default function AwardsPage() {
  const slate = slateData as unknown as Slate;
  const years = availableSeasons();
  const season = loadSeason(years[years.length - 1])!;
  const winners = Object.fromEntries(
    pickemWeeks(season, null).flatMap((w) => w.matchups).flatMap((m) => (m.winnerTeamId ? [[m.id, m.winnerTeamId]] : [])),
  );
  return (
    <div className="space-y-8">
      <header className="rise">
        <p className="kicker">{season.year} · Both pick&rsquo;ems</p>
        <h1 className="font-display mt-2 text-3xl text-gold-bright sm:text-4xl">PICK&rsquo;EM AWARDS</h1>
      </header>
      <PickemAwards slate={slate} winners={winners} />
    </div>
  );
}
