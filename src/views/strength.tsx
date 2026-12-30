import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { num } from "../lib/format";
import type { Day } from "../lib/metrics";
import { shiftDay, type DayKey, type StrengthSet, type Workout } from "../lib/model";
import { EFFORTS, EXERCISES, exerciseOf, GROUPS, validSet, WEEKLY_SETS, type MuscleLoad } from "../lib/muscles";
import { Confirm, primary, secondary, Section } from "../ui/parts";
import { RangeKey, Track } from "../ui/sheet";

type Row = { exercise: string; weight: string; reps: string };
/** Angefangene Eingaben je Aktivität. Sie überstehen einen Seitenwechsel und auch, dass iOS die Seite schließt. */
const DRAFTS = "pulswerk.saetze";
const drafts = (): Record<string, Row[]> => { try { return JSON.parse(localStorage.getItem(DRAFTS) ?? "{}"); } catch { return {}; } };
const keepDraft = (id: string, rows: Row[] | null) => { try { const all = drafts(); if (rows) all[id] = rows; else delete all[id]; localStorage.setItem(DRAFTS, JSON.stringify(all)); } catch { /* dann gilt der Entwurf nur, solange die Ansicht offen ist */ } };

const sets = (n: number) => num(n, n % 1 ? 1 : 0);
/** Muskelbelastung einer Aktivität mit den Sätzen dahinter. Ohne `change` nur zum Ansehen. */
export function MuscleSection({ workout: w, load, muscle, earlier, change }: { workout: Workout; load: number; muscle: MuscleLoad | null; earlier: Workout[]; change?: (w: Workout) => Promise<void> }) {
  const [editing, setEditing] = useState(() => !!change && !!drafts()[w.id]), last = earlier.filter((x) => x.sets?.length).at(-1);
  if (editing && change) return <Section title="Sätze eintragen"><Editor id={w.id} first={w.sets ?? []} last={last?.sets} close={() => setEditing(false)} save={(list) => change({ ...w, sets: list.length ? list : undefined })} /></Section>;
  const climbing = w.sport === "climb" && !w.sets?.length;
  if (climbing && !muscle) return change ? <Section title="Muskelbelastung"><div className="rounded-2xl bg-panel p-4"><p className="text-soft">Der Puls zeigt beim Klettern nur die halbe Arbeit. Wie anstrengend war es für Arme und Rücken?</p><Effort workout={w} change={change} /></div></Section> : null;
  if (!muscle) return change ? <Section title="Muskelbelastung"><div className="rounded-2xl bg-panel p-4"><p className="text-soft">Der Puls zeigt nur die halbe Arbeit. Trag deine Sätze ein, dann zählt auch, was die Muskeln geleistet haben.</p><button type="button" className={`${secondary} mt-3`} onClick={() => setEditing(true)}>Sätze eintragen</button></div></Section> : null;
  const share = load > 0 ? muscle.load / load : 0, most = Math.max(...GROUPS.map((g) => muscle.groups[g]));
  const byExercise = [...new Set((w.sets ?? []).map((s) => s.exercise))].flatMap((id) => { const e = exerciseOf(id); return e ? [{ e, list: w.sets!.filter((s) => s.exercise === id), best: muscle.best.find((b) => b.exercise === id)?.kg }] : []; });
  return (
    <Section title="Muskelbelastung" aside={change && !climbing && <button type="button" className="min-h-11 px-1 underline underline-offset-4" onClick={() => setEditing(true)}>Bearbeiten</button>}>
      <div className="rounded-2xl bg-panel p-4">
        <p className="flex justify-between text-sm caps"><span>Muskeln <b className="figure text-xl">{Math.round(share * 100)}%</b></span><span className="text-soft">Herz <b className="figure text-xl text-ink">{100 - Math.round(share * 100)}%</b></span></p>
        <Track className="mt-1" share={share} color="var(--color-muskel)" />
        {climbing && change && <div className="mt-4 border-t border-line pt-4"><p className="text-sm caps">Anstrengung</p><Effort workout={w} change={change} /></div>}
        {!climbing && <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4"><div><dt className="text-xs text-soft caps">Bewegt</dt><dd className="figure text-2xl">{num(muscle.volume)}<span className="ml-1 text-sm text-soft">kg</span></dd></div><div><dt className="text-xs text-soft caps">Sätze</dt><dd className="figure text-2xl">{muscle.sets}</dd></div></dl>}
        <ul className="mt-4 space-y-1.5 border-t border-line pt-4">{GROUPS.filter((g) => muscle.groups[g] > 0).sort((a, b) => muscle.groups[b] - muscle.groups[a]).map((g) => <li key={g} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3">{g}<Track share={muscle.groups[g] / most} color="var(--color-muskel)" /><span className="figure text-right">{sets(muscle.groups[g])}</span></li>)}</ul>
        {!climbing && <ul className="mt-4 space-y-3 border-t border-line pt-4">{byExercise.map(({ e, list, best }) => <li key={e.id}><p className="flex justify-between gap-3 font-medium">{e.name}{best !== undefined && !e.body && <span className="shrink-0 text-sm font-normal text-soft">Maximum etwa {num(best)} kg</span>}</p><p className="text-soft tabular-nums">{list.map((s) => `${s.weight || !e.body ? `${num(s.weight, s.weight % 1 ? 1 : 0)} kg × ` : ""}${s.reps}`).join(", ")}</p></li>)}</ul>}
      </div>
      <p className="mt-2 text-sm text-soft">{climbing ? "Aus Dauer und Anstrengung geschätzt: Zehn Minuten Klettern zählen je nach Anstrengung bis zu einem Satz für Arme und Rücken." : "Je näher ein Satz an deinem Maximum lag und je größer der Muskel, desto mehr zählt er. Helfende Muskeln zählen als halber Satz. Eigene Schätzung."}</p>
    </Section>
  );
}

/** Anstrengung beim Klettern. Noch ein Tipp auf dieselbe Stufe nimmt sie zurück. */
function Effort({ workout: w, change }: { workout: Workout; change: (w: Workout) => Promise<void> }) {
  const [failed, setFailed] = useState(false);
  return <><div className="mt-2 grid grid-cols-4 rounded-xl bg-ground p-1" role="group" aria-label="Anstrengung">{EFFORTS.map((name, i) => { const on = w.effort === i + 1; return <button key={name} type="button" aria-pressed={on} className={`min-h-11 rounded-lg px-1 text-sm whitespace-nowrap max-[350px]:text-xs ${on ? "bg-raised font-medium text-ink" : "text-soft"}`} onClick={() => { setFailed(false); change({ ...w, effort: on ? undefined : i + 1 }).catch(() => setFailed(true)); }}>{name}</button>; })}</div>{failed && <p role="alert" className="mt-2 text-bad">Das Speichern hat nicht geklappt. Versuche es gleich noch einmal.</p>}</>;
}

const parse = (r: Row): StrengthSet => ({ exercise: r.exercise, weight: r.weight.trim() ? Number(r.weight.replace(",", ".")) : 0, reps: Number(r.reps) });
function Editor({ id, first, last, save, close }: { id: string; first: StrengthSet[]; last?: StrengthSet[]; save: (s: StrengthSet[]) => Promise<void>; close: () => void }) {
  const rows = (l: StrengthSet[]): Row[] => l.map((s) => ({ exercise: s.exercise, weight: s.weight ? String(s.weight).replace(".", ",") : "", reps: String(s.reps) }));
  const [list, show] = useState(() => drafts()[id] ?? rows(first)), [error, setError] = useState(""), [busy, setBusy] = useState(false), form = useRef<HTMLFormElement>(null);
  // Der Knopf, der hierher führt, ist jetzt weg.
  useEffect(() => form.current?.focus({ preventScroll: true }), []);
  const same = (l: Row[]) => JSON.stringify(l) === JSON.stringify(rows(first)), setList = (l: Row[]) => { show(l); keepDraft(id, same(l) ? null : l); };
  const leave = () => { keepDraft(id, null); close(); };
  const submit = async () => {
    if (list.some((r) => needsWeight(r) || !validSet(parse(r)))) return setError("Fülle in jedem Satz Gewicht und Wiederholungen aus.");
    setBusy(true);
    try { await save(list.map(parse)); leave(); } catch { setError("Das Speichern hat nicht geklappt. Deine Eingaben bleiben hier, versuche es gleich noch einmal."); setBusy(false); }
  };
  const set = (i: number, part: Partial<Row>) => { setList(list.map((r, k) => (k === i ? { ...r, ...part } : r))); setError(""); };
  const needsWeight = (r: Row) => !exerciseOf(r.exercise)?.body && !r.weight.trim(), used = [...new Set(list.map((r) => r.exercise))];
  const add = (r: Row) => { const at = list.findLastIndex((x) => x.exercise === r.exercise); setList(at < 0 ? [...list, r] : [...list.slice(0, at + 1), r, ...list.slice(at + 1)]); };
  const field = "min-h-12 w-full min-w-0 rounded-xl border border-field bg-ground px-3 text-center text-lg";
  return (
    <form ref={form} tabIndex={-1} aria-label="Sätze eintragen" className="outline-none" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {!list.length && last && <button type="button" className={`${secondary} mb-3 w-full`} onClick={() => setList(rows(last))}>Sätze vom letzten Mal übernehmen</button>}
      <ul className="space-y-3">{used.map((id) => { const e = exerciseOf(id); return (
        <li key={id} className="rounded-2xl bg-panel p-4"><h3 className="font-medium">{e?.name ?? id}</h3>
          <div className="mt-2 grid grid-cols-[1.5rem_1fr_1fr_2.75rem] gap-2 text-center text-sm text-soft" aria-hidden><span /><span>{e?.body ? "Zusatz kg" : "kg"}</span><span>Wdh.</span><span /></div>
          {list.map((r, i) => r.exercise === id && (() => { const n = list.slice(0, i + 1).filter((x) => x.exercise === id).length; return <div key={i} className="mt-1 grid grid-cols-[1.5rem_1fr_1fr_2.75rem] items-center gap-2"><span className="figure text-soft">{n}</span><input inputMode="decimal" aria-label={`${e?.name}, Satz ${n}, Kilogramm`} className={field} placeholder={e?.body ? "0" : ""} value={r.weight} onChange={(x) => set(i, { weight: x.target.value })} /><input inputMode="numeric" aria-label={`${e?.name}, Satz ${n}, Wiederholungen`} className={field} value={r.reps} onChange={(x) => set(i, { reps: x.target.value })} /><button type="button" className="grid size-11 place-items-center text-soft" aria-label={`Satz ${n} löschen`} onClick={() => setList(list.filter((_, k) => k !== i))}><X className="size-5" /></button></div>; })())}
          <button type="button" className="mt-2 inline-flex min-h-11 items-center gap-2 text-soft" onClick={() => add({ ...list.findLast((r) => r.exercise === id)! })}><Plus className="size-4" aria-hidden />Satz</button>
        </li>
      ); })}</ul>
      <select aria-label="Übung hinzufügen" className="mt-3 min-h-14 w-full appearance-none rounded-2xl border border-field bg-ground px-4 text-lg" value="" onChange={(e) => add({ exercise: e.target.value, weight: "", reps: "" })}><option value="" disabled>Übung hinzufügen</option>{GROUPS.map((g) => <optgroup key={g} label={g}>{EXERCISES.filter((e) => GROUPS.find((x) => e.works[x] === Math.max(...Object.values(e.works))) === g && !used.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>)}</select>
      {error && <p role="alert" className="mt-3 text-bad">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-3 [&>button]:flex-1">{same(list) ? <button type="button" className={secondary} onClick={leave}>Abbrechen</button> : <Confirm className={secondary} label="Abbrechen" question="Deine Eingaben verwerfen?" yes="Verwerfen" no="Weiter eintragen" run={leave} />}<button type="submit" className={primary} disabled={busy}>Speichern</button></div>
    </form>
  );
}

/** Sätze je Muskelgruppe in den sieben Tagen bis `day`. */
export function MuscleWeek({ days, day }: { days: Map<DayKey, Day>; day: DayKey }) {
  const list = [...days.values()].filter((d) => d.key > shiftDay(day, -7) && d.key <= day).flatMap((d) => d.workouts.flatMap((w) => w.stats.muscle ?? []));
  if (!list.length) return null;
  const [lo, hi] = WEEKLY_SETS, of = (g: (typeof GROUPS)[number]) => list.reduce((n, m) => n + m.groups[g], 0), top = Math.max(hi * 1.2, ...GROUPS.map(of));
  return (
    <Section title="Muskeln in 7 Tagen">
      <div className="rounded-2xl bg-panel p-4"><p className="text-sm text-soft"><RangeKey>Guter Reiz: {lo} bis {hi} Sätze pro Woche</RangeKey></p>
        <ul className="mt-3 space-y-1.5">{GROUPS.map((g) => <li key={g} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3">{g}<Track share={of(g) / top} range={[lo / top, hi / top]} color="var(--color-muskel)" /><span className="figure text-right">{sets(of(g))}</span></li>)}</ul></div>
    </Section>
  );
}
