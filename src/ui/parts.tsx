import { Activity, Bike, ChevronLeft, ChevronRight, CircleDot, Dumbbell, Flower2, Footprints, Mountain, PersonStanding, Shapes, Ship, Timer, Waves, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { dayName } from "../lib/format";
import type { Band } from "../lib/metrics";
import { dayKey, shiftDay, type DayKey } from "../lib/model";

export const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 font-semibold active:opacity-80";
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
      <div className="mb-3 flex min-h-6 items-baseline justify-between gap-3"><h2 className="text-lg font-semibold">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

export function DayNav({ day, first, onChange }: { day: DayKey; first: DayKey; onChange: (d: DayKey) => void }) {
  const arrow = "grid size-11 place-items-center rounded-lg text-soft disabled:opacity-25";
  return (
    <div className="flex items-center justify-between">
      <button type="button" className={arrow} aria-label="Ein Tag zurück" disabled={day <= first} onClick={() => onChange(shiftDay(day, -1))}><ChevronLeft /></button>
      <p className="font-semibold" aria-live="polite">{dayName(day)}</p>
      <button type="button" className={arrow} aria-label="Ein Tag weiter" disabled={day >= dayKey(Date.now() / 1000)} onClick={() => onChange(shiftDay(day, 1))}><ChevronRight /></button>
    </div>
  );
}

export const BAND_COLOR: Record<Band, string> = { gut: "var(--color-gut)", mittel: "var(--color-mittel)", niedrig: "var(--color-niedrig)" };
export const BAND_TEXT: Record<Band, string> = { gut: "Gut erholt", mittel: "Teilweise erholt", niedrig: "Wenig erholt" };

/** Offener Bogen. `share` geht von 0 bis 1, `target` markiert einen empfohlenen Bereich. */
export function Ring({ share, color, size, width, target, children, label }: { share: number | null; color: string; size: number; width: number; target?: readonly [number, number]; children: ReactNode; label: string }) {
  const r = (size - width) / 2, around = 2 * Math.PI * r, open = 0.8, arc = around * open;
  const circle = { cx: size / 2, cy: size / 2, r, fill: "none", strokeWidth: width, strokeLinecap: "round" as const, transform: `rotate(126 ${size / 2} ${size / 2})` };
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} aria-hidden>
        <circle {...circle} stroke={color} strokeOpacity={0.16} strokeDasharray={`${arc} ${around}`} />
        {target && <circle {...circle} strokeLinecap="butt" stroke={color} strokeOpacity={0.45} strokeDasharray={`${arc * (target[1] - target[0])} ${around}`} strokeDashoffset={-arc * target[0]} />}
        {share !== null && share > 0 && <circle {...circle} className="gauge" stroke={color} strokeDasharray={`${arc} ${around + arc}`} strokeDashoffset={arc * (1 - Math.min(1, share))} />}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center" aria-hidden>{children}</div>
    </div>
  );
}

/** Eine Zeile mit Wert und dem, was üblich ist. */
export function Row({ name, value, unit, note, meter, color = "var(--color-ink)" }: { name: string; value: string; unit?: string; note?: string; meter?: number; color?: string }) {
  return (
    <li className="py-3.5">
      <div className="flex items-baseline justify-between gap-4">
        <span>{name}</span>
        <span className="figure text-xl whitespace-nowrap">{value}{unit && value !== "–" && <span className="ml-1 text-sm font-normal text-soft">{unit}</span>}</span>
      </div>
      {note && <p className="mt-0.5 text-sm text-soft">{note}</p>}
      {meter !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full" style={{ width: `${meter}%`, background: color }} /></div>
      )}
    </li>
  );
}
export const List = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-line border-y border-line">{children}</ul>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-panel p-4 text-soft">{children}</p>;
