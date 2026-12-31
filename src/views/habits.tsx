import { ChevronDown } from "lucide-react";
import { hours, num } from "../lib/format";
import { useMemo } from "react";
import { allEffects, HABIT_DAYS, TARGETS, type Effect } from "../lib/habits";
import type { Day } from "../lib/metrics";
import type { Data, DayKey } from "../lib/model";
import { Card, Empty, secondary, Section } from "../ui/parts";

const sign = (v: number, f = (x: number) => num(x)) => { const text = f(Math.abs(v)); return /[1-9]/.test(text) ? `${v < 0 ? "−" : "+"}${text}` : text; };
function Bar({ e }: { e: Effect }) {
  const v = e.diff!.recovery!, width = Math.min(50, Math.abs(v) * 2);
  return <span className="relative mt-2 block h-5 rounded-md hatch" aria-hidden><span className="absolute inset-y-0" style={{ left: v < 0 ? `${50 - width}%` : "50%", width: `${width}%`, background: !e.clear ? "var(--color-field)" : v < 0 ? "var(--color-warm)" : "var(--color-gut)" }} /><span className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-ink" /></span>;
}
export const EffectRow = ({ e, more }: { e: Effect; more: boolean }) => (
  <li><p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-medium">{e.name}</span><span className="figure shrink-0 text-xl">{sign(e.diff!.recovery!)}<span className="ml-1 text-sm text-soft">Punkte</span></span></p><Bar e={e} />
    {more && <Shifts e={e} />}
    {more && <p className="mt-2 text-sm text-soft">{e.clear ? "" : "Nicht eindeutig. "}Erholung im Schnitt {num(e.mean![0])} % statt {num(e.mean![1])} %. {[e.diff!.hrv !== null && `HRV ${sign(e.diff!.hrv)} ms`, e.diff!.rhr !== null && `Ruhepuls ${sign(e.diff!.rhr, (x) => num(x, 1))}`, e.diff!.asleep !== null && `Schlaf ${sign(e.diff!.asleep, hours)} h`].filter(Boolean).join(", ")}. {e.yes} Tage mit, {e.no} ohne.</p>}</li>
);

/** Wirkung auf Erholung, Schlaf und Belastung, eindeutige farbig. Mehr Belastung ist weder gut noch schlecht. */
export function Shifts({ e }: { e: Effect }) {
  return <ul className="mt-3 grid grid-cols-3 gap-2">{TARGETS.map(([k, name]) => { const v = e.diff![k], sure = e.sure[k]; return (
    <li key={k} className="rounded-xl bg-raised px-2.5 py-2 max-[350px]:px-1.5"><span className="block truncate text-sm text-soft caps max-[350px]:tracking-normal">{name}</span><span className="figure text-base" style={{ color: !sure || v === null ? "var(--color-soft)" : k === "strain" ? "color-mix(in oklab, var(--color-strain) 65%, white)" : v > 0 ? "var(--color-gut)" : "var(--color-warm)" }}>{v === null ? "–" : sign(v, (x) => num(x, k === "strain" ? 1 : 0))}</span>{v !== null && !sure && <span className="sr-only">nicht eindeutig</span>}</li>
  ); })}</ul>;
}
/** Kurzfassung bei der Erholung, nur mit eindeutigen Unterschieden. */
export function InfluenceCard({ days, data, until, go }: { days: Map<DayKey, Day>; data: Data; until: DayKey; go: (to: string) => void }) {
  const list = useMemo(() => allEffects(days, data, until).filter((e) => e.clear), [days, data, until]);
  return <Card className="mt-3" title="Was deine Erholung bewegt" onClick={() => go("einfluss")}>{list.length ? <><ul className="space-y-5">{list.slice(0, 3).map((e) => <EffectRow key={e.id} e={e} more={false} />)}</ul><p className="mt-4 text-sm text-soft">Unterschied am Morgen danach, verglichen mit Tagen ohne.</p></> : <p className="text-soft">Noch kein eindeutiger Zusammenhang. Sieh dir an, was Pulswerk schon vergleicht.</p>}</Card>;
}

/** Was gestern zutraf und in welche Richtung es wirkt. Farbe und Zahl gibt es nur, wo der Einfluss bei dieser Person eindeutig ist. */
export function YesterdayCard({ days, data, until, go }: { days: Map<DayKey, Day>; data: Data; until: DayKey; go: (to: string) => void }) {
  const list = useMemo(() => allEffects(days, data, until).filter((e) => e.applied).slice(0, 6), [days, data, until]);
  return (
    <Card className="mt-3" title="Einblicke in dein Verhalten" onClick={() => go("einfluss")}>
      <p className="text-soft text-pretty">{!list.length ? "Vom Tag davor ist noch nichts bekannt. Ein Eintrag im Tagebuch hilft." : `Das kann deine Erholung heute beeinflusst haben.${list.some((e) => e.clear) ? " Farbig ist, was bei dir eindeutig gemessen ist." : ""}`}</p>
      {list.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{list.map((e) => { const way = e.clear ? Math.sign(e.diff!.recovery!) : 0; return (
        <li key={e.id} className={`flex min-h-9 items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium ${way > 0 ? "bg-gut/20 text-gut" : way < 0 ? "bg-warm/20 text-warm" : "bg-raised"}`}>{way ? <><span className="text-[0.7em]" aria-hidden>{way > 0 ? "▲" : "▼"}</span><span className="sr-only">{way > 0 ? "günstig:" : "ungünstig:"}</span></> : <span className="size-2 shrink-0 rounded-full bg-ink" aria-hidden />}{e.name.replace(/ \(.*\)$/, "")}{e.clear && <span className="tabular-nums">{way > 0 ? "+" : "−"}{Math.abs(Math.round(e.diff!.recovery!))}</span>}</li>
      ); })}</ul>}
    </Card>
  );
}

/** Alles, was mit einer höheren oder niedrigeren Erholung am Morgen danach zusammenhängt. */
export function InfluenceView({ days, data, until, go }: { days: Map<DayKey, Day>; data: Data; until: DayKey; go: (to: string) => void }) {
  const all = useMemo(() => allEffects(days, data, until), [days, data, until]), ready = all.filter((e) => e.diff), waiting = all.filter((e) => !e.diff);
  const groups: [string, Effect[]][] = [["Verbessert die Erholung", ready.filter((e) => e.clear && e.diff!.recovery! > 0)], ["Verschlechtert die Erholung", ready.filter((e) => e.clear && e.diff!.recovery! < 0)], ["Bewegt Schlaf oder Belastung", ready.filter((e) => !e.clear && (e.sure.sleep || e.sure.strain))]], open = ready.filter((e) => !e.clear && !e.sure.sleep && !e.sure.strain);
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">Einblicke ins Verhalten</h1>
      <p className="mt-1 text-soft">Verglichen werden Tage mit und ohne: Erholung und Schlaf am Morgen danach, Belastung am Tag selbst. Ob sich deine Erholung wirklich bewegt, entscheiden HRV und Ruhepuls. Farbige Zahlen sind eindeutig.</p>
      {!ready.length && <div className="mt-5"><Empty>Dafür braucht es von jeder Sache {HABIT_DAYS} Tage mit und {HABIT_DAYS} ohne, jeweils mit einer Erholung am nächsten Morgen.</Empty></div>}
      {groups.map(([title, list]) => list.length > 0 && <Section key={title} title={title}><ul className="space-y-6 rounded-2xl bg-panel p-4">{list.map((e) => <EffectRow key={e.id} e={e} more />)}</ul></Section>)}
      {open.length > 0 && <>{open.length === ready.length && <p className="mt-6 rounded-2xl bg-panel p-4 text-soft">Noch hebt sich nichts deutlich vom üblichen Auf und Ab ab.</p>}
        <details className="group mt-6"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl bg-panel px-4 font-medium group-open:rounded-b-none [&::-webkit-details-marker]:hidden">Nicht eindeutig ({open.length})<ChevronDown className="size-5 text-soft transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden /></summary>
          <ul className="space-y-6 rounded-b-2xl bg-panel p-4">{open.map((e) => <EffectRow key={e.id} e={e} more />)}</ul></details></>}
      {waiting.length > 0 && <Section title="Noch zu wenige Tage"><ul className="divide-y divide-line rounded-2xl bg-panel px-4">{waiting.map((e) => <li key={e.id} className="flex min-h-12 items-center justify-between gap-3 py-2"><span>{e.name}</span><span className="shrink-0 text-sm text-soft tabular-nums">{e.yes} mit, {e.no} ohne</span></li>)}</ul></Section>}
      <button type="button" className={`${secondary} mt-6 w-full`} onClick={() => go("tagebuch")}>Tagebuch ausfüllen</button>
      <p className="mt-4 text-sm text-soft">Verglichen werden die letzten 90 Tage. Ein Zusammenhang ist kein Beweis: Oft kommt an einem Tag vieles zusammen. Je mehr Dinge verglichen werden, desto deutlicher muss ein Unterschied sein, damit er als eindeutig gilt.</p>
    </>
  );
}
