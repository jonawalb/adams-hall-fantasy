"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase";
import { useUser } from "@/lib/useUser";
import { useDraft } from "@/lib/useDraft";
import { formatKickoff, type Member } from "@/lib/pickem";
import { PROPS, PROPS_LOCK, scoreProps, type PropId, type PropPicks, type PropResults } from "@/lib/props";

interface Row {
  member_id: string;
  picks: PropPicks;
}
const noopSubscribe = () => () => {};

export default function FinalsProps({ season, results }: { season: number; results: PropResults | null }) {
  const supabase = getSupabase();
  const user = useUser();
  const myId = supabase ? user?.id ?? null : "preview";
  const [draft, setDraft] = useDraft<boolean>(`ahfl-props-${season}-${myId ?? "anon"}`);
  const [rows, setRows] = useState<Row[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const locked = hydrated && new Date(PROPS_LOCK) <= clock;

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    Promise.all([
      supabase.from("members").select("id, display_name").order("display_name"),
      supabase.from("prop_picks").select("member_id, picks").eq("season", season),
    ]).then(([m, p]) => {
      if (!alive) return;
      if (m.error || p.error) return setMsg({ ok: false, text: `Couldn't load props: ${(m.error ?? p.error)?.message}` });
      setMembers(m.data as Member[]);
      setRows(p.data as Row[]);
    });
    return () => {
      alive = false;
    };
  }, [supabase, season, version, locked]);

  const saved = rows.find((r) => r.member_id === myId)?.picks ?? {};
  const mine: PropPicks = locked ? saved : { ...saved, ...draft };
  const complete = PROPS.every((p) => mine[p.id] != null);
  const dirty = !locked && Object.keys(draft).length > 0;

  function choose(id: PropId, yes: boolean) {
    if (locked || saving || !myId) return;
    setMsg(null);
    setDraft({ ...draft, [id]: yes });
  }

  async function submit() {
    if (!myId || !complete) return;
    if (supabase) {
      setSaving(true);
      const { data, error } = await supabase
        .from("prop_picks")
        .upsert({ season, member_id: myId, picks: mine }, { onConflict: "season,member_id" })
        .select("member_id");
      setSaving(false);
      if (error || data?.length !== 1) {
        setMsg({ ok: false, text: error?.message.includes("policy") ? "The prop card is locked." : `Not saved: ${error?.message ?? "no confirmation"}. Hit Submit again.` });
        return;
      }
    }
    setRows((all) => [...all.filter((r) => r.member_id !== myId), { member_id: myId, picks: mine }]);
    setDraft({});
    setMsg({ ok: true, text: "✓ Prop card saved. You can change it until lock." });
    setVersion((v) => v + 1);
  }

  const board = rows
    .map((r) => ({ ...r, name: members.find((m) => m.id === r.member_id)?.display_name ?? "?", score: results ? scoreProps(r.picks, results) : null }))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name));

  return (
    <section className="panel space-y-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl text-gold-bright sm:text-2xl">FINALS PROPS</h2>
        <span className="text-xs text-cream-dim">{locked ? "Locked. Cards are public." : `Locks ${formatKickoff(PROPS_LOCK)} ET`}</span>
      </div>
      <p className="text-sm text-cream-dim">{PROPS.length} calls on the championship, one point each. Graded once Monday night is over.</p>
      {msg && <p role="status" className={`rounded-sm border px-3 py-2 text-sm ${msg.ok ? "border-gold/60 bg-gold/10 text-gold-bright" : "border-blood/60 bg-blood/10"}`}>{msg.text}</p>}
      <ul className="divide-y divide-line border-y border-line">
        {PROPS.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="min-w-0 flex-1 text-sm">
              {p.text}
              {results && <span className="ml-2 text-xs text-gold-bright">{results[p.id] ? "Yes" : "No"}</span>}
            </span>
            <span className="flex gap-2">
              {[true, false].map((yes) => (
                <button
                  key={String(yes)}
                  type="button"
                  aria-pressed={mine[p.id] === yes}
                  disabled={locked || saving || !myId}
                  onClick={() => choose(p.id, yes)}
                  className={`font-head min-h-11 min-w-16 rounded-sm border px-3 text-sm font-semibold uppercase tracking-wider disabled:cursor-default ${
                    mine[p.id] === yes ? "border-gold bg-gold/15 text-gold-bright" : "border-line text-cream-dim enabled:hover:border-line-strong"
                  }`}
                >
                  {yes ? "Yes" : "No"}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {!locked && (
        <button
          type="button"
          disabled={!complete || !dirty || saving || !myId}
          onClick={submit}
          className="font-head w-full rounded-sm bg-gold py-3 text-base font-bold uppercase tracking-widest text-felt-deep disabled:cursor-not-allowed disabled:opacity-30"
        >
          {saving ? "Saving…" : !complete ? `${PROPS.filter((p) => mine[p.id] == null).length} still to call` : dirty ? "Submit prop card" : "Prop card submitted"}
        </button>
      )}
      {locked && (
        <table className="w-full text-sm">
          <tbody>
            {board.map((r) => (
              <tr key={r.member_id} className="border-t border-line">
                <td className="font-head py-1.5 font-semibold">{r.name}</td>
                <td className="py-1.5 text-xs text-cream-dim">{PROPS.map((p) => (r.picks[p.id] ? "Y" : "N")).join(" ")}</td>
                <td className="font-mono-num py-1.5 text-right">{r.score ?? "–"}<span className="text-cream-dim"> / {PROPS.length}</span></td>
              </tr>
            ))}
            {!board.length && <tr><td className="py-2 text-cream-dim">Nobody filled one out.</td></tr>}
          </tbody>
        </table>
      )}
    </section>
  );
}
