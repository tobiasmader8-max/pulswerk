import { hours, num } from "../lib/format";
import { effects, HABIT_DAYS, habitName, type Effect } from "../lib/habits";
import type { Day } from "../lib/metrics";
import type { DayKey, Journal } from "../lib/model";
import { Card, Empty, Section } from "../ui/parts";

const sign = (v: number, f = (x: number) => num(x)) => { const text = f(Math.abs(v)); return /[1-9]/.test(text) ? `${v < 0 ? "−" : "+"}${text}` : text; };
function Bar({ e }: { e: Effect }) {
  const v = e.diff!.recovery!, width = Math.min(50, Math.abs(v) * 2);
  return <span className="relative mt-2 block h-5 rounded-md hatch" aria-hidden><span className="absolute inset-y-0" style={{ left: v < 0 ? `${50 - width}%` : "50%", width: `${width}%`, background: !e.clear ? "var(--color-field)" : v < 0 ? "var(--color-warm)" : "var(--color-gut)" }} /><span className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-ink" /></span>;
}
const Row = ({ e, more }: { e: Effect; more: boolean }) => (
  <li><p className="flex items-baseline justify-between gap-3"><span className="font-medium">{habitName(e.id)}</span><span className="figure shrink-0 text-xl">{sign(e.diff!.recovery!)}<span className="ml-1 text-sm text-soft">Punkte</span></span></p><Bar e={e} />
    {more && <p className="mt-2 text-sm text-soft">{e.clear ? "" : "Nicht eindeutig. "}{[e.diff!.hrv !== null && `HRV ${sign(e.diff!.hrv)} ms`, e.diff!.rhr !== null && `Ruhepuls ${sign(e.diff!.rhr, (x) => num(x, 1))}`, e.diff!.asleep !== null && `Schlaf ${sign(e.diff!.asleep, hours)} h`].filter(Boolean).join(", ")}. {e.yes} Tage mit, {e.no} ohne.</p>}</li>
);

/** Unter dem Tagebuch: jede Gewohnheit mit ihrem Zusammenhang zur Erholung am nächsten Morgen. */
export function HabitEffects({ days, journal, until }: { days: Map<DayKey, Day>; journal: Journal; until: DayKey }) {
  const list = effects(days, journal, until), ready = list.filter((e) => e.diff), waiting = list.filter((e) => !e.diff);
  return (
    <Section title="Wirkung auf deine Erholung">
      {ready.length ? <><p className="mb-3 text-soft">So viel höher oder niedriger war deine Erholung am Morgen danach, verglichen mit Tagen ohne.</p><ul className="space-y-6 rounded-2xl bg-panel p-4">{ready.map((e) => <Row key={e.id} e={e} more />)}</ul></> : <Empty>Sobald eine Gewohnheit an {HABIT_DAYS} Tagen zutraf und an {HABIT_DAYS} nicht, siehst du hier, wie sie mit deiner Erholung zusammenhängt.</Empty>}
      {waiting.length > 0 && <p className="mt-3 text-sm text-soft">Noch zu wenige Tage: {waiting.map((e) => `${habitName(e.id)} (${e.yes} mit, ${e.no} ohne)`).join(", ")}. Tippe auch „Nichts davon“ an, sonst fehlt der Vergleich.</p>}
      <p className="mt-3 text-sm text-soft">Verglichen werden die letzten 90 Tage. Ein Zusammenhang ist kein Beweis: Oft kommen mehrere Gewohnheiten zusammen.</p>
    </Section>
  );
}
/** Kurzfassung bei der Erholung, nur mit eindeutigen Unterschieden. */
export function HabitCard({ days, journal, until, go }: { days: Map<DayKey, Day>; journal: Journal; until: DayKey; go: (to: string) => void }) {
  const list = effects(days, journal, until).filter((e) => e.clear).slice(0, 3);
  return <Card className="mt-3" title="Was mit deiner Erholung zusammenhängt" onClick={() => go("tagebuch")}>{list.length ? <ul className="space-y-5">{list.map((e) => <Row key={e.id} e={e} more={false} />)}</ul> : <p className="text-soft">Dein Tagebuch zeigt noch keinen eindeutigen Zusammenhang. Je öfter du es ausfüllst, desto eher.</p>}</Card>;
}
