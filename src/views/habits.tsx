import { hours, num } from "../lib/format";
import { useMemo } from "react";
import { allEffects, effects, HABIT_DAYS, type Effect } from "../lib/habits";
import type { Day } from "../lib/metrics";
import type { Data, DayKey, Journal } from "../lib/model";
import { Card, Empty, secondary, Section } from "../ui/parts";
import { Back } from "./activities";

const sign = (v: number, f = (x: number) => num(x)) => { const text = f(Math.abs(v)); return /[1-9]/.test(text) ? `${v < 0 ? "−" : "+"}${text}` : text; };
function Bar({ e }: { e: Effect }) {
  const v = e.diff!.recovery!, width = Math.min(50, Math.abs(v) * 2);
  return <span className="relative mt-2 block h-5 rounded-md hatch" aria-hidden><span className="absolute inset-y-0" style={{ left: v < 0 ? `${50 - width}%` : "50%", width: `${width}%`, background: !e.clear ? "var(--color-field)" : v < 0 ? "var(--color-warm)" : "var(--color-gut)" }} /><span className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-ink" /></span>;
}
export const EffectRow = ({ e, more }: { e: Effect; more: boolean }) => (
  <li><p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-medium">{e.name}</span><span className="figure shrink-0 text-xl">{sign(e.diff!.recovery!)}<span className="ml-1 text-sm text-soft">Punkte</span></span></p><Bar e={e} />
    {more && <p className="mt-2 text-sm text-soft">{e.clear ? "" : "Nicht eindeutig. "}Erholung im Schnitt {num(e.mean![0])} % statt {num(e.mean![1])} %. {[e.diff!.hrv !== null && `HRV ${sign(e.diff!.hrv)} ms`, e.diff!.rhr !== null && `Ruhepuls ${sign(e.diff!.rhr, (x) => num(x, 1))}`, e.diff!.asleep !== null && `Schlaf ${sign(e.diff!.asleep, hours)} h`].filter(Boolean).join(", ")}. {e.yes} Tage mit, {e.no} ohne.</p>}</li>
);

/** Unter dem Tagebuch: jede Gewohnheit mit ihrem Zusammenhang zur Erholung am nächsten Morgen. */
export function HabitEffects({ days, journal, until }: { days: Map<DayKey, Day>; journal: Journal; until: DayKey }) {
  const list = effects(days, journal, until), ready = list.filter((e) => e.diff), waiting = list.filter((e) => !e.diff);
  return (
    <Section title="Wirkung auf deine Erholung">
      {ready.length ? <><p className="mb-3 text-soft">So viel höher oder niedriger war deine Erholung am Morgen danach, verglichen mit Tagen ohne.</p><ul className="space-y-6 rounded-2xl bg-panel p-4">{ready.map((e) => <EffectRow key={e.id} e={e} more />)}</ul></> : <Empty>Sobald eine Gewohnheit an {HABIT_DAYS} Tagen zutraf und an {HABIT_DAYS} nicht, siehst du hier, wie sie mit deiner Erholung zusammenhängt.</Empty>}
      {waiting.length > 0 && <p className="mt-3 text-sm text-soft">Noch zu wenige Tage: {waiting.map((e) => `${e.name} (${e.yes} mit, ${e.no} ohne)`).join(", ")}. Tippe auch „Nichts davon“ an, sonst fehlt der Vergleich.</p>}
      <p className="mt-3 text-sm text-soft">Verglichen werden die letzten 90 Tage. Ein Zusammenhang ist kein Beweis: Oft kommen mehrere Gewohnheiten zusammen.</p>
    </Section>
  );
}
/** Kurzfassung bei der Erholung, nur mit eindeutigen Unterschieden. */
export function InfluenceCard({ days, data, until, go }: { days: Map<DayKey, Day>; data: Data; until: DayKey; go: (to: string) => void }) {
  const list = useMemo(() => allEffects(days, data, until).filter((e) => e.clear), [days, data, until]);
  return <Card className="mt-3" title="Was deine Erholung bewegt" onClick={() => go("einfluss")}>{list.length ? <><ul className="space-y-5">{list.slice(0, 3).map((e) => <EffectRow key={e.id} e={e} more={false} />)}</ul><p className="mt-4 text-sm text-soft">Unterschied am Morgen danach, verglichen mit Tagen ohne.</p></> : <p className="text-soft">Noch kein eindeutiger Zusammenhang. Sieh dir an, was Pulswerk schon vergleicht.</p>}</Card>;
}

/** Was allgemein als günstig oder ungünstig für die Nacht gilt, solange eigene Vergleiche fehlen. */
const COMMON: Record<string, 1 | -1> = { alkohol: -1, koffein: -1, essen: -1, bildschirm: -1, krank: -1, stress: -1, kurz: -1, bett: -1, spaet: -1, hart: -1, belastung: -1, ruhetag: 1, gedehnt: 1, lesen: 1 };
/** Was gestern zutraf und in welche Richtung es wirkt. Eine Zahl gibt es nur, wo der Einfluss bei dieser Person deutlich ist. */
export function YesterdayCard({ days, data, until, go }: { days: Map<DayKey, Day>; data: Data; until: DayKey; go: (to: string) => void }) {
  const list = useMemo(() => allEffects(days, data, until).filter((e) => e.applied).slice(0, 6), [days, data, until]);
  return (
    <Card className="mt-3" title="Einblicke in dein Verhalten" onClick={() => go("einfluss")}>
      <p className="text-soft text-pretty">{!list.length ? "Vom Tag davor ist noch nichts bekannt. Ein Eintrag im Tagebuch hilft." : `Das kann deine Erholung heute beeinflusst haben.${list.some((e) => e.clear) ? " Mit Zahl ist es bei dir klar gemessen." : ""}`}</p>
      {list.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{list.map((e) => { const own = e.diff?.recovery ?? null, way = own === null ? COMMON[e.id] ?? 0 : Math.abs(own) >= 1 ? Math.sign(own) : 0; return (
        <li key={e.id} className={`flex min-h-9 items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-medium ${way > 0 ? "bg-gut/20 text-gut" : way < 0 ? "bg-warm/20 text-warm" : "bg-raised"}`}>{way ? <><span className="text-[0.7em]" aria-hidden>{way > 0 ? "▲" : "▼"}</span><span className="sr-only">{way > 0 ? "eher günstig:" : "eher ungünstig:"}</span></> : <span className="size-2 shrink-0 rounded-full bg-ink" aria-hidden />}{e.name.replace(/ \(.*\)$/, "")}{e.clear && <span className="tabular-nums">{way > 0 ? "+" : "−"}{Math.abs(Math.round(e.diff!.recovery!))}</span>}</li>
      ); })}</ul>}
    </Card>
  );
}

/** Alles, was mit einer höheren oder niedrigeren Erholung am Morgen danach zusammenhängt. */
export function InfluenceView({ days, data, until, back, go }: { days: Map<DayKey, Day>; data: Data; until: DayKey; back: () => void; go: (to: string) => void }) {
  const all = useMemo(() => allEffects(days, data, until), [days, data, until]), ready = all.filter((e) => e.diff), waiting = all.filter((e) => !e.diff);
  const groups: [string, Effect[]][] = [["Verbessert sie", ready.filter((e) => e.clear && e.diff!.recovery! > 0)], ["Verschlechtert sie", ready.filter((e) => e.clear && e.diff!.recovery! < 0)], ["Nicht eindeutig", ready.filter((e) => !e.clear)]];
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Was deine Erholung bewegt</h1>
      <p className="mt-1 text-soft">So viel höher oder niedriger war sie am Morgen danach, verglichen mit Tagen, an denen das nicht zutraf. Ein Punkt ist ein Prozent auf dem Erholungsring.</p>
      {!ready.length && <div className="mt-5"><Empty>Dafür braucht es von jeder Sache {HABIT_DAYS} Tage mit und {HABIT_DAYS} ohne, jeweils mit einer Erholung am nächsten Morgen.</Empty></div>}
      {groups.map(([title, list]) => list.length > 0 && <Section key={title} title={title}><ul className="space-y-6 rounded-2xl bg-panel p-4">{list.map((e) => <EffectRow key={e.id} e={e} more />)}</ul></Section>)}
      {waiting.length > 0 && <Section title="Noch zu wenige Tage"><ul className="divide-y divide-line rounded-2xl bg-panel px-4">{waiting.map((e) => <li key={e.id} className="flex min-h-12 items-center justify-between gap-3 py-2"><span>{e.name}</span><span className="shrink-0 text-sm text-soft tabular-nums">{e.yes} mit, {e.no} ohne</span></li>)}</ul></Section>}
      <button type="button" className={`${secondary} mt-6 w-full`} onClick={() => go("tagebuch")}>Tagebuch ausfüllen</button>
      <p className="mt-4 text-sm text-soft">Verglichen werden die letzten 90 Tage. Ein Zusammenhang ist kein Beweis: Oft kommt an einem Tag vieles zusammen. Schlafdauer und Belastung fließen außerdem selbst ein wenig in die Erholung ein.</p>
    </>
  );
}
