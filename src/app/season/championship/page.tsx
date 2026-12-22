import FinalsProps from "@/components/FinalsProps";
import PlayoffLive from "@/components/PlayoffLive";
import TeamLogo from "@/components/TeamLogo";
import { BRACKET, buildBracket } from "@/lib/bracket";
import { scoutBracket } from "@/lib/bracketScouting";
import { propResults, tapes, type Tape, type TapeSide } from "@/lib/championship";
import { availableSeasons, loadSeason } from "@/lib/espn";

const f1 = (n: number) => n.toFixed(1);

function TapeCard({ tape }: { tape: Tape }) {
  const [a, b] = tape.sides;
  const { h2h } = tape;
  const rows: { label: string; show: (s: TapeSide) => string; score?: (s: TapeSide) => number }[] = [
    { label: "Record", show: (s) => s.team.record },
    { label: "Points per week", show: (s) => f1(s.avg), score: (s) => s.avg },
    { label: "Last five", show: (s) => f1(s.last5), score: (s) => s.last5 },
    { label: "Best week", show: (s) => `${f1(s.best.pts)} (Wk ${s.best.week})`, score: (s) => s.best.pts },
    { label: "Worst week", show: (s) => `${f1(s.worst.pts)} (Wk ${s.worst.week})`, score: (s) => s.worst.pts },
    { label: "Left on the bench", show: (s) => f1(s.benched), score: (s) => -s.benched },
    { label: "All-time meetings won", show: (s) => String(s === a ? h2h.aWins : h2h.bWins), score: (s) => (s === a ? h2h.aWins : h2h.bWins) },
    { label: "Chance to win", show: (s) => (s.winPct == null ? "–" : `${Math.round(s.winPct * 100)}%`), score: (s) => s.winPct ?? 0 },
  ];
  const last = h2h.meetings[h2h.meetings.length - 1];
  return (
    <section className="panel panel-gold p-5">
      <p className="kicker text-center">{tape.label} · Week {tape.week}</p>
      <div className="mt-4 grid grid-cols-2 gap-4">
        {tape.sides.map((s) => (
          <div key={s.team.id} className="flex flex-col items-center gap-2 text-center">
            <TeamLogo src={s.team.logo} owner={s.team.owner} className="h-16 w-16" />
            <p className="font-display text-xl leading-tight text-gold-bright sm:text-2xl">{s.team.owner}</p>
            <p className="text-xs text-cream-dim">({s.team.seed}) {s.team.name}</p>
          </div>
        ))}
      </div>
      <table className="mt-5 w-full text-sm">
        <tbody>
          {rows.map((r) => {
            const edge = r.score ? r.score(a) - r.score(b) : 0;
            return (
              <tr key={r.label} className="border-t border-line">
                <td className={`font-mono-num w-1/3 py-2 text-left ${edge > 0 ? "text-gold-bright" : ""}`}>{r.show(a)}</td>
                <th scope="row" className="py-2 text-center text-xs font-normal uppercase tracking-wider text-cream-dim">{r.label}</th>
                <td className={`font-mono-num w-1/3 py-2 text-right ${edge < 0 ? "text-gold-bright" : ""}`}>{r.show(b)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {last && (
        <p className="mt-3 border-t border-line pt-3 text-xs text-cream-dim">
          Last met Week {last.week}, {last.year}: {last.winner === "a" ? h2h.a.first : last.winner === "b" ? h2h.b.first : "nobody"} won {f1(Math.max(last.aPts, last.bPts))}–{f1(Math.min(last.aPts, last.bPts))}.
          {h2h.closest && ` Closest ever: ${f1(h2h.closest.margin)} points in ${h2h.closest.year}.`}
        </p>
      )}
    </section>
  );
}

export default function ChampionshipPage() {
  const seasons = availableSeasons().map((y) => loadSeason(y)!);
  const season = seasons.find((s) => s.year === BRACKET.season)!;
  const built = buildBracket(season);
  const data = built ? scoutBracket(built, seasons) : null;
  const cards = data ? tapes(data, season, seasons) : [];
  const isFinal = cards.length === 1 && cards[0].label === "Championship";
  return (
    <div className="space-y-8">
      <header className="rise">
        <p className="kicker">{season.year} Playoffs · Week {season.regSeasonWeeks + 3}</p>
        <h1 className="font-display mt-2 text-3xl text-gold-bright sm:text-4xl">THE CHAMPIONSHIP</h1>
        <p className="mt-2 max-w-2xl text-sm text-cream-dim">
          {isFinal ? "Two teams, one week, one trophy." : "Two semifinals decide who plays for it. The finalists land here once Week 16's Monday night game is over."}
        </p>
      </header>
      <PlayoffLive
        season={season.year}
        regSeasonWeeks={season.regSeasonWeeks}
        teams={season.teams.map((t) => ({ id: t.id, name: t.name, owner: t.ownerFirst, logo: t.logo }))}
        winnersOnly
      />
      <div className={`grid gap-6 ${cards.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {cards.map((t) => (
          <TapeCard key={t.label + t.sides[0].team.id} tape={t} />
        ))}
      </div>
      <FinalsProps season={season.year} results={data ? propResults(data, season) : null} />
    </div>
  );
}
