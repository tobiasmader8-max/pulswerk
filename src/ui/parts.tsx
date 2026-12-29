import { Activity, Bike, ChevronLeft, ChevronRight, CircleDot, Dumbbell, Flower2, Footprints, Moon, Mountain, PersonStanding, Shapes, Ship, Timer, Waves, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { clock, dayName, hours, shortDay, timer } from "../lib/format";
import { bandOf, strainTarget, type Band, type Day } from "../lib/metrics";
import { dayKey, shiftDay, type DayKey } from "../lib/model";
import { sportOf } from "../lib/sports";

export const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm caps active:opacity-80";
export const primary = `${button} bg-ink text-ground`;
export const secondary = `${button} bg-raised text-ink`;
export const quiet = "min-h-11 text-soft underline underline-offset-4";

const ICONS: Record<string, LucideIcon> = { run: Footprints, walk: PersonStanding, bike: Bike, hike: Mountain, strength: Dumbbell, hiit: Timer, treadmill: Activity, row: Ship, yoga: Flower2, ball: CircleDot, swim: Waves };
export function SportIcon({ sport, className = "size-5" }: { sport: string; className?: string }) {
  const Icon = ICONS[sport] ?? Shapes;
  return <Icon className={className} aria-hidden />;
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-9">
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3"><h2 className="text-2xl font-medium">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

export function DayNav({ day, first, onChange }: { day: DayKey; first: DayKey; onChange: (d: DayKey) => void }) {
  const arrow = "grid size-11 place-items-center disabled:opacity-30";
  return (
    <div className="flex items-center">
      <button type="button" className={arrow} aria-label="Ein Tag zurück" disabled={day <= first} onClick={() => onChange(shiftDay(day, -1))}><ChevronLeft className="size-5" strokeWidth={3} /></button>
      <p className="min-w-24 rounded-xl bg-raised px-3 py-1.5 text-center text-sm whitespace-nowrap caps" aria-live="polite">{dayName(day).replace(/ (\S{3})\S{2,}$/, " $1")}</p>
      <button type="button" className={arrow} aria-label="Ein Tag weiter" disabled={day >= dayKey(Date.now() / 1000)} onClick={() => onChange(shiftDay(day, 1))}><ChevronRight className="size-5" strokeWidth={3} /></button>
    </div>
  );
}

export const BAND_COLOR: Record<Band, string> = { gut: "var(--color-gut)", mittel: "var(--color-mittel)", niedrig: "var(--color-niedrig)" };

/** Voller Ring ab oben. `share` geht von 0 bis 1, `target` markiert einen empfohlenen Bereich. */
export function Ring({ share, color, size, width, target, children, label }: { share: number | null; color: string; size: number; width: number; target?: readonly [number, number]; children?: ReactNode; label: string }) {
  const r = (size - width) / 2, around = 2 * Math.PI * r;
  const circle = { cx: size / 2, cy: size / 2, r, fill: "none", strokeWidth: width, transform: `rotate(-90 ${size / 2} ${size / 2})` };
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} aria-hidden>
        <circle {...circle} stroke="var(--color-raised)" />
        {target && <circle {...circle} stroke="var(--color-field)" strokeDasharray={`${around * (target[1] - target[0])} ${around}`} strokeDashoffset={-around * target[0]} />}
        {share !== null && share > 0 && <circle {...circle} className="gauge" stroke={color} strokeDasharray={`${around} ${around}`} strokeDashoffset={around * (1 - Math.min(1, share))} />}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center" aria-hidden>{children}</div>
    </div>
  );
}

/** Die drei Kennzahlen eines Tages, wie sie überall gezeigt werden. */
export function scores(day: Day) {
  const r = day.recovery?.score ?? null, target = r === null ? undefined : strainTarget(r);
  return [
    { to: "schlaf", name: "Schlaf", value: day.performance === null ? null : String(day.performance), unit: "%", share: day.performance === null ? null : day.performance / 100, color: "var(--color-sleep)", target: undefined },
    { to: "erholung", name: "Erholung", value: r === null ? null : String(r), unit: "%", share: r === null ? null : r / 100, color: r === null ? "var(--color-field)" : BAND_COLOR[bandOf(r)], target: undefined },
    { to: "belastung", name: "Belastung", value: day.strain === null ? null : day.strain.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }), unit: "", share: day.strain === null ? null : day.strain / 21, color: "var(--color-strain)", target: target && ([target[0] / 21, target[1] / 21] as const) },
  ];
}

/** Karte. Mit `onClick` ist die Kopfzeile ein Knopf. */
export function Card({ title, onClick, children, className = "" }: { title?: string; onClick?: () => void; children?: ReactNode; className?: string }) {
  const head = title && <span className="text-sm caps">{title}</span>;
  return (
    <section className={`rounded-2xl bg-panel p-4 ${className}`}>
      {title && (onClick ? <button type="button" className="-m-4 flex w-[calc(100%+2rem)] items-center justify-between gap-2 p-4 text-left" onClick={onClick}>{head}<ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></button> : <h3>{head}</h3>)}
      {children && <div className={title ? "mt-4" : ""}>{children}</div>}
    </section>
  );
}

/** Schlaf und Aktivitäten als Zeilen mit farbigem Wertfeld. */
export function Events({ day, go, sleep = true, workouts = true }: { day: Day; go: (to: string) => void; sleep?: boolean; workouts?: boolean }) {
  const row = (key: string, to: string, color: string, value: ReactNode, name: string, start: number, end: number) => (
    <li key={key}><button type="button" onClick={() => go(to)} className="flex w-full items-center gap-3 rounded-xl bg-raised p-2 pr-3 text-left active:opacity-80">
      <span className="figure flex min-w-24 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xl text-ground" style={{ background: color }}>{value}</span>
      <span className="min-w-0 flex-1 truncate text-sm caps">{name}</span>
      <span className="border-r-2 pr-2 text-right text-xs leading-relaxed font-medium text-soft tabular-nums" style={{ borderColor: color }}>{dayKey(start) !== day.key && `[${shortDay(dayKey(start))}] `}{clock(start)}<br />{clock(end)}</span>
    </button></li>
  );
  const s = day.sleep;
  return (
    <ul className="space-y-2">
      {sleep && s && row("schlaf", "schlaf", "var(--color-sleep)", <><Moon className="size-5 fill-current" aria-hidden />{hours(s.asleep)}</>, "Schlaf", s.night.start, s.night.end)}
      {workouts && day.workouts.map(({ workout: w, stats }) => row(w.id, `training/${w.id}`, "var(--color-strain)", <><SportIcon sport={w.sport} className="size-5" />{stats.strain === null ? timer(stats.active) : stats.strain.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</>, sportOf(w.sport).name, w.start, w.end))}
    </ul>
  );
}

/** Ob ein Wert über oder unter dem Üblichen liegt. `good` sagt, welche Richtung günstig ist. */
export function Arrow({ value, usual, good, least }: { value: number; usual: number; good: 1 | -1 | 0; least: number }) {
  const d = value - usual;
  if (Math.abs(d) < least) return null;
  const color = !good ? "text-soft" : Math.sign(d) === good ? "text-gut" : "text-warm";
  return <svg viewBox="0 0 12 7" className={`h-[7px] w-3 ${color} ${d > 0 ? "" : "rotate-180"}`} role="img" aria-label={d > 0 ? "über dem Üblichen" : "unter dem Üblichen"}><path d="M6 0l6 7H0z" fill="currentColor" /></svg>;
}

/** Kennzahl als Karte: Name links, rechts der Wert und darunter das Übliche. */
export function Stat({ icon: Icon, name, value, usual, arrow, onClick }: { icon: LucideIcon; name: string; value: string; usual?: string; arrow?: ReactNode; onClick?: () => void }) {
  const inner = <><Icon className="size-5 shrink-0 text-soft" aria-hidden /><span className="flex-1 text-left text-sm caps">{name}</span><span className="text-right"><span className="figure flex items-center justify-end gap-1 text-2xl leading-tight">{value}<span className="grid w-4 place-items-center">{arrow}</span></span>{usual && <span className="figure mr-5 block text-sm text-soft"><span className="sr-only">üblich </span>{usual}</span>}</span></>;
  const look = "flex min-h-18 w-full items-center gap-3 rounded-2xl bg-panel px-4 py-2";
  return onClick ? <button type="button" className={`${look} active:opacity-80`} onClick={onClick}>{inner}</button> : <div className={look}>{inner}</div>;
}

/** Das eigene Zeichen, ein Pulsschlag. */
export const Mark = ({ className = "size-5" }: { className?: string }) => <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 13h4l2.5-7 4.5 12 2.5-5H21" /></svg>;
export function Insight({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mt-8"><h2 className="flex items-center gap-2.5 caps"><span className="grid size-8 place-items-center rounded-full border-2"><Mark className="size-4" /></span>{title}</h2><p className="mt-2 text-lg leading-snug text-pretty text-soft">{children}</p></div>;
}

/** Eine Zeile mit Wert und dem, was üblich ist. */
export function Row({ name, value, unit, note, meter, color = "var(--color-ink)" }: { name: string; value: string; unit?: string; note?: string; meter?: number; color?: string }) {
  return (
    <li className="py-3.5">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm caps">{name}</span>
        <span className="figure text-xl whitespace-nowrap">{value}{unit && value !== "–" && <span className="ml-1 text-sm font-normal text-soft">{unit}</span>}</span>
      </div>
      {note && <p className="mt-0.5 text-sm text-soft">{note}</p>}
      {meter !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full" style={{ width: `${meter}%`, background: color }} /></div>
      )}
    </li>
  );
}
export const List = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-line rounded-2xl bg-panel px-4 py-1">{children}</ul>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-2xl bg-panel p-4 text-soft">{children}</p>;
