import { Activity, Bike, Check, ChevronLeft, ChevronRight, CircleDot, Dumbbell, Flower2, Footprints, Moon, Mountain, MountainSnow, PersonStanding, Shapes, Ship, Timer, Waves, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clock, dayName, shortDay, span } from "../lib/format";
import { bandOf, NIGHTS_NEEDED, type Band, type StressBand, type Day } from "../lib/metrics";
import { dayKey, shiftDay, type DayKey } from "../lib/model";
import { feel } from "../lib/haptics";
import { nameOf } from "../lib/sports";

export const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm caps active:opacity-80";
export const primary = `${button} bg-ink text-ground`;
export const secondary = `${button} bg-raised text-ink`;
export const quiet = "min-h-11 text-soft underline underline-offset-4";

const ICONS: Record<string, LucideIcon> = { run: Footprints, walk: PersonStanding, bike: Bike, spin: Bike, hike: Mountain, climb: MountainSnow, strength: Dumbbell, hiit: Timer, treadmill: Activity, row: Ship, yoga: Flower2, ball: CircleDot, swim: Waves };
export function SportIcon({ sport, className = "size-5" }: { sport: string; className?: string }) {
  const Icon = ICONS[sport] ?? Shapes;
  return <Icon className={className} aria-hidden />;
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-9">
      <div className="mb-3 flex min-h-6 items-center justify-between gap-3"><h2 className="text-xl font-medium">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

/** Nach dem Löschen gibt es den Knopf nicht mehr. Dann führt der Fokus zur Überschrift der Seite. */
export const focusTitle = () => { const h = document.querySelector<HTMLElement>("main h1"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } };

/** Karte, die überall aufgeht. Kurven zum Antippen und eigene Knöpfe darin behalten ihren Tipp. */
export function OpenCard({ title, open, className = "", children }: { title: string; open: () => void; className?: string; children: ReactNode }) {
  return (
    <section className={`cursor-pointer rounded-2xl bg-panel p-4 pt-2.5 has-[[data-open]:active]:opacity-80 ${className}`} onClick={(e) => { if (!(e.target as Element).closest("[data-pick], button:not([data-open]), a, summary")) open(); }}>
      <h3><button type="button" data-open className="mb-1 flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm caps">{title}<ChevronRight className="size-5 text-soft" aria-hidden /></button></h3>
      {children}
    </section>
  );
}

/** Kreis unter einem Tag: ausgefüllt, teils aus Tagwaage oder offen. */
export function DayMark({ done, part, size = "size-7", check = "size-4" }: { done: boolean; part: boolean; size?: string; check?: string }) {
  return <><span className={`grid place-items-center rounded-full ${size} ${done ? "bg-gut text-ground" : part ? "border-2 border-gut bg-linear-to-r from-gut from-50% to-transparent to-50%" : "border-2 border-field"}`} aria-hidden>{done && <Check className={check} strokeWidth={4} />}</span><span className="sr-only">{done ? "ausgefüllt" : part ? "teils aus Tagwaage" : "offen"}</span></>;
}

/** Was sich nicht zurückholen lässt, fragt an Ort und Stelle nach. Ja und Nein liegen woanders als der erste Knopf, damit ein Doppeltipp nichts löscht. */
export function Confirm({ label, question, yes, no = "Behalten", run, className = quiet }: { label: ReactNode; question: string; yes: string; no?: string; run: () => void; className?: string }) {
  const [asking, setAsking] = useState(false), first = useRef<HTMLButtonElement>(null), kept = useRef(false);
  useEffect(() => { if (!asking && kept.current) { kept.current = false; first.current?.focus({ preventScroll: true }); } }, [asking]);
  if (!asking) return <button ref={first} type="button" className={className} onClick={() => { feel("warnung"); setAsking(true); }}>{label}</button>;
  return (
    <div className="basis-full rounded-2xl bg-raised p-4 text-left" role="group" aria-label={question}><p>{question}</p>
      <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" autoFocus className={`${button} bg-ink text-ground`} onClick={() => { kept.current = true; setAsking(false); }}>{no}</button><button type="button" className={`${secondary} text-bad`} onClick={() => { setAsking(false); run(); }}>{yes}</button></div></div>
  );
}

/** Zeile mit Schalter. */
export function Toggle({ label, note, on, change }: { label: string; note?: string; on: boolean; change: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="flex min-h-15 w-full items-center justify-between gap-4 py-2 text-left" onClick={() => { feel("leicht"); change(!on); }}>
      <span>{label}{note && <span className="block text-sm text-soft">{note}</span>}</span>
      <span className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${on ? "bg-gut" : "bg-field"}`} aria-hidden><span className={`absolute top-1 left-1 size-6 rounded-full transition-transform ${on ? "translate-x-5 bg-ground" : "bg-ink"}`} /></span>
    </button>
  );
}

/** Wert mit kleiner gesetzter Einheit: „7:36 h“, „22 min“. */
export function Value({ text }: { text: string }) {
  const m = /^(.*\S) (\D+)$/.exec(text);
  return m ? <span className="whitespace-nowrap">{m[1]}<span className="ml-[0.3em] text-[0.6em] normal-case font-medium">{m[2]}</span></span> : <span className="whitespace-nowrap">{text}</span>;
}

export function DayNav({ day, first, onChange, pick }: { day: DayKey; first: DayKey; onChange: (d: DayKey) => void; /** Öffnet die Auswahl eines Tages. */ pick: () => void }) {
  const arrow = "grid size-[44px] shrink-0 place-items-center disabled:opacity-30";
  return (
    <div className="glass day-nav flex items-center rounded-full">
      <button type="button" className={arrow} aria-label="Ein Tag zurück" disabled={day <= first} onClick={() => onChange(shiftDay(day, -1))}><ChevronLeft className="size-5" strokeWidth={3} /></button>
      <button type="button" className="grid min-h-11 min-w-0 place-items-center" aria-haspopup="dialog" onClick={pick}><span className="min-w-[96px] rounded-xl bg-raised px-[12px] py-1.5 text-center text-sm caps" aria-live="polite">{dayName(day).replace(/ (\S{3})\S{2,}$/, " $1")}</span><span className="sr-only">, Tag auswählen</span></button>
      <button type="button" className={arrow} aria-label="Ein Tag weiter" disabled={day >= dayKey(Date.now() / 1000)} onClick={() => onChange(shiftDay(day, 1))}><ChevronRight className="size-5" strokeWidth={3} /></button>
    </div>
  );
}

export const STRESS_COLOR: Record<StressBand, string> = { niedrig: "var(--color-curve)", mittel: "var(--color-gut)", hoch: "var(--color-warm)" };
export const BAND_COLOR: Record<Band, string> = { gut: "var(--color-gut)", mittel: "var(--color-mittel)", niedrig: "var(--color-niedrig)" };

/** Voller Ring ab oben. `share` geht von 0 bis 1, `target` markiert einen empfohlenen Bereich, der weiße Strich seine Mitte. */
export function Ring({ share, color, size, width, target, children, label }: { share: number | null; color: string; size: number; width: number; target?: readonly [number, number]; children?: ReactNode; label: string }) {
  const r = (size - width) / 2, around = 2 * Math.PI * r;
  const circle = { cx: size / 2, cy: size / 2, r, fill: "none", strokeWidth: width, transform: `rotate(-90 ${size / 2} ${size / 2})` };
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} aria-hidden>
        <circle {...circle} stroke="var(--color-raised)" />
        {target && <circle {...circle} stroke="var(--color-field)" strokeDasharray={`${around * (target[1] - target[0])} ${around}`} strokeDashoffset={-around * target[0]} />}
        {share !== null && share > 0 && <circle {...circle} className="gauge" stroke={color} strokeDasharray={`${around} ${around}`} strokeDashoffset={around * (1 - Math.min(1, share))} />}
        {target && <line x1={size / 2} x2={size / 2} y1={0} y2={width} stroke="var(--color-ink)" strokeWidth={width > 10 ? 3 : 2.5} transform={`rotate(${180 * (target[0] + target[1])} ${size / 2} ${size / 2})`} />}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center" aria-hidden>{children}</div>
    </div>
  );
}

/** Die drei Kennzahlen eines Tages, wie sie überall gezeigt werden. */
export function scores(day: Day, target: readonly [number, number] | null) {
  const r = day.recovery?.score ?? null;
  return [
    { to: "schlaf", name: "Schlaf", value: day.sleepScore === null ? null : String(day.sleepScore), unit: "%", share: day.sleepScore === null ? null : day.sleepScore / 100, color: "var(--color-sleep)", target: undefined },
    { to: "erholung", name: "Erholung", value: r === null ? null : String(r), unit: "%", share: r === null ? null : r / 100, color: r === null ? "var(--color-field)" : BAND_COLOR[bandOf(r)], target: undefined },
    { to: "belastung", name: "Belastung", value: day.strain === null ? null : day.strain.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }), unit: "", share: day.strain === null ? null : day.strain / 21, color: "var(--color-strain)", target: target ? ([target[0] / 21, target[1] / 21] as const) : undefined },
  ];
}

/** Karte. Mit `onClick` ist die ganze Fläche der Knopf, vorgelesen wird nur die Überschrift. */
export function Card({ title, onClick, children, className = "" }: { title?: string; onClick?: () => void; children?: ReactNode; className?: string }) {
  const head = title && <span className="text-sm caps">{title}</span>;
  return (
    <section className={`relative rounded-2xl bg-panel p-4 ${onClick ? "has-[>button:active]:opacity-80" : ""} ${className}`}>
      {title && (onClick ? <button type="button" className="-m-4 flex w-[calc(100%+2rem)] items-center justify-between gap-2 p-4 text-left after:absolute after:inset-0 after:rounded-2xl active:scale-100!" onClick={onClick}>{head}<ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></button> : <h2 className="flex">{head}</h2>)}
      {children && <div className={title ? "mt-4" : ""}>{children}</div>}
    </section>
  );
}

/** Schlaf und Aktivitäten als Zeilen mit farbigem Wertfeld. */
/** `flat` ohne eigene Fläche, für Zeilen, die schon in einer Karte stehen. */
export function Events({ day, go, sleep = true, workouts = true }: { day: Day; go: (to: string) => void; sleep?: boolean; workouts?: boolean }) {
  const row = (key: string, to: string, color: string, value: ReactNode, name: string, start: number, end: number) => (
    <li key={key}><button type="button" onClick={() => go(to)} className={`flex w-full items-center gap-3 rounded-xl text-left active:opacity-80 bg-raised p-2 pr-3 max-[350px]:gap-2`}>
      <span className="figure flex min-w-24 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xl text-ground max-[350px]:min-w-20 max-[350px]:gap-1.5 max-[350px]:px-2" style={{ background: color }}>{value}</span>
      <span className="min-w-0 flex-1 truncate text-sm caps max-[350px]:text-sm max-[350px]:tracking-normal">{name}</span>
      <span className="border-r-2 pr-2 text-right text-sm leading-relaxed font-medium text-soft tabular-nums" style={{ borderColor: color }}>{dayKey(start) !== day.key && `[${shortDay(dayKey(start))}] `}{clock(start)}<br />{clock(end)}</span>
    </button></li>
  );
  const s = day.sleep;
  return (
    <ul className="space-y-2">
      {sleep && s && row("schlaf", "schlaf", "var(--color-sleep)", <><Moon className="size-5 fill-current" aria-hidden /><Value text={span(s.asleep)} /></>, "Schlaf", s.night.start, s.night.end)}
      {workouts && day.workouts.map(({ workout: w, stats }) => row(w.id, `training/${w.id}`, "var(--color-strain)", <><SportIcon sport={w.sport} className="size-5" />{stats.strain === null ? <Value text={span(stats.active / 60)} /> : stats.strain.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</>, nameOf(w), w.start, w.end))}
    </ul>
  );
}

/** So viele Tage braucht ein Schnitt, bevor ein Pfeil urteilt. Davor ist er grau. */
export const enough = (count: number) => count >= NIGHTS_NEEDED;
/** Wie viele Tage im Schnitt stecken: anfangs die echte Zahl, später der ganze Zeitraum. */
export const spanText = (count: number) => (count >= 21 ? "letzte 30 Tage" : `aus ${count} ${count === 1 ? "Tag" : "Tagen"}`);
/** Ob ein Wert über oder unter dem Schnitt liegt. `good` sagt, welche Richtung günstig ist, `tone` ersetzt die Farbe, `young` heißt, der Schnitt steht noch auf zu wenigen Tagen. */
export function Arrow({ value, usual, good, least, tone, young }: { value: number; usual: number; good: 1 | -1 | 0; least: number; tone?: string; young?: boolean }) {
  const d = value - usual;
  if (Math.abs(d) < least) return null;
  const color = !good || young ? "text-soft" : Math.sign(d) === good ? "text-gut" : "text-warm";
  return <svg viewBox="0 0 12 7" className={`h-[7px] w-3 ${color} ${d > 0 ? "" : "rotate-180"}`} style={{ color: tone }} role="img" aria-label={d > 0 ? "über dem Schnitt" : "unter dem Schnitt"}><path d="M6 0l6 7H0z" fill="currentColor" /></svg>;
}

/** Kennzahl als Karte: Name links, rechts der Wert und darunter das Übliche. */
export function Stat({ icon: Icon, name, value, usual, arrow, trend, onClick }: { icon: LucideIcon; name: string; value: string; usual?: string; arrow?: ReactNode; /** Pfeil am Schnitt statt am Wert. */ trend?: ReactNode; onClick?: () => void }) {
  const inner = <><Icon className="size-5 shrink-0 text-soft" aria-hidden /><span className="min-w-0 flex-1 text-left text-sm caps">{name}</span><span className="text-right"><span className="figure flex items-center justify-end gap-1 text-xl leading-tight"><Value text={value} /><span className="grid w-4 place-items-center">{arrow}</span></span>{usual && <span className="figure mr-5 flex items-center justify-end gap-1.5 text-sm text-soft">{trend}Ø {usual}</span>}</span></>;
  const look = "flex min-h-18 w-full items-center gap-3 rounded-2xl bg-panel px-4 py-2";
  return onClick ? <button type="button" className={`${look} active:opacity-80`} onClick={onClick}>{inner}</button> : <div className={look}>{inner}</div>;
}

/** Das eigene Zeichen, ein Pulsschlag. */
export const Mark = ({ className = "size-5" }: { className?: string }) => <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 13h4l2.5-7 4.5 12 2.5-5H21" /></svg>;
export function Insight({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mt-8"><h2 className="flex items-center gap-2.5 caps"><span className="grid size-8 place-items-center rounded-full border-2"><Mark className="size-4" /></span>{title}</h2><p className="mt-2 text-base leading-snug text-pretty text-soft">{children}</p></div>;
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-2xl bg-panel p-4 text-soft">{children}</p>;
