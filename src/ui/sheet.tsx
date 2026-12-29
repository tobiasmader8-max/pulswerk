import { Info } from "lucide-react";
import { useState, type ReactNode } from "react";
import { dayName } from "../lib/format";
import type { Day } from "../lib/metrics";
import { Arrow } from "./parts";
import { average } from "./trend";

/** Bausteine der drei Tagesseiten Schlaf, Erholung und Belastung: eine große Karte, in sich gleich aufgebaut. */
export const Head = ({ title, day, today }: { title: string; day: Day; today: boolean }) => (
  <div className="mt-6"><h1 className="text-2xl font-medium">{title}</h1><p className="text-soft"><span className="text-ink">{today ? "Heute" : dayName(day.key)}</span> und die 30 Tage davor</p></div>
);

export function Sheet({ title, value, usual, format, good, least, info, children }: { title: string; value: number | null; usual: number | null; format: (v: number) => string; good: 1 | -1 | 0; least: number; info: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-4 rounded-2xl bg-panel p-4">
      <div className="flex items-center justify-between"><h2 className="text-sm caps">{title}</h2><button type="button" className="-m-2.5 grid size-11 place-items-center text-soft" aria-label="Erklärung" aria-expanded={open} onClick={() => setOpen(!open)}><Info className="size-6" /></button></div>
      <p className="figure mt-1 flex items-center gap-3 text-5xl leading-none">{value === null ? "–" : format(value)}{value !== null && usual !== null && <Arrow value={value} usual={usual} good={good} least={least} />}</p>
      {usual !== null && <p className="figure mt-1 text-soft"><span className="sr-only">üblich </span>{format(usual)}</p>}
      {open && <p className="mt-3 text-soft">{info}</p>}
      {children}
    </section>
  );
}

/** Mittlere Hälfte der letzten Tage, ab sieben Werten. */
export function typical(values: (number | null)[]) {
  const s = values.filter((v) => v !== null).sort((a, b) => a - b), at = (p: number) => s[Math.round(p * (s.length - 1))];
  return s.length < 7 ? null : ([at(0.25), at(0.75)] as const);
}

export const Lanes = ({ aside, children }: { aside?: ReactNode; children: ReactNode }) => (
  <>
    <div className="mt-5 flex items-center justify-between border-t border-line pt-5 text-sm text-soft caps"><RangeKey /><span className="flex items-baseline gap-2">{aside}</span></div>
    <ul className="mt-3 space-y-3">{children}</ul>
  </>
);

/** Der Balken der ganzen App: gestreifte Bahn, farbige Füllung, gestrichelt der Bereich, in dem der Wert liegen sollte. Alles von 0 bis 1. */
export function Track({ share, range = null, color, mark = null, className = "" }: { share: number | null; range?: readonly [number, number] | null; color: string; /** Zweiter Wert als weißer Strich. */ mark?: number | null; className?: string }) {
  const at = (v: number) => Math.max(0, Math.min(1, v)) * 100;
  return (
    <span className={`relative block h-7 ${className}`} aria-hidden>
      <span className="absolute inset-x-0 inset-y-1 rounded-md hatch" />
      {share !== null && <span className="absolute inset-y-1 left-0 rounded-md" style={{ width: `${at(share)}%`, background: color }} />}
      {range && <span className="absolute inset-y-0 border-x-2 border-dashed border-ink/80 bg-ink/20" style={{ left: `min(${at(range[0])}%, 100% - 8px)`, width: `max(8px, ${at(range[1]) - at(range[0])}%)` }} />}
      {mark !== null && <span className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-ink ring-2 ring-ground" style={{ left: `clamp(2px, ${at(mark)}%, 100% - 2px)` }} />}
    </span>
  );
}
export const RangeKey = ({ children = "Üblicher Bereich" }: { children?: ReactNode }) => <span className="flex items-center gap-2.5"><span className="h-5 w-5 shrink-0 border-x-2 border-dashed border-ink/60 bg-ink/15" aria-hidden />{children}</span>;

/** Antippbare Zeile mit Balken. `share` und `range` gehen von 0 bis 1. */
export function Lane({ name, note, color, share, range, value, on, onClick }: { name: string; note?: string; color: string; share: number | null; range: readonly [number, number] | null; value: ReactNode; on: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" aria-pressed={on} className="block w-full text-left" onClick={onClick}>
        <span className="flex min-h-11 items-center gap-2.5 text-sm caps max-[350px]:gap-1.5"><span className="mr-1 grid size-8 shrink-0 place-items-center rounded-full border-[2.5px] border-ink">{on && <span className="size-4.5 rounded-full" style={{ background: color }} />}</span>{name}{note && <span className="font-normal tracking-normal text-soft tabular-nums">{note}</span>}{share !== null && <span className="figure text-base" style={{ color }}>{Math.round(share * 100)}%</span>}<span className="figure ml-auto text-xl whitespace-nowrap normal-case">{value}</span></span>
        <Track className="mt-1" share={share} range={range} color={color} />
        {range && <span className="sr-only">üblich {Math.round(range[0] * 100)} bis {Math.round(range[1] * 100)} Prozent</span>}
      </button>
    </li>
  );
}

export const Lines = ({ children }: { children: ReactNode }) => <ul className="mt-5 border-t border-line pt-2">{children}</ul>;

/** Wert des Tages, darunter der Schnitt der Tage davor. */
export function Line({ name, mark, day, past, pick, format, good, least }: { name: string; mark: string; day: Day; past: Day[]; pick: (d: Day) => number | null; format: (v: number) => string; good: 1 | -1 | 0; least: number }) {
  const v = pick(day), usual = average(past.map(pick));
  return (
    <li className="flex min-h-18 items-center gap-3">
      <span className="size-4 shrink-0 rounded-xs" style={{ background: mark }} aria-hidden /><span className="flex-1 text-sm caps">{name}</span>
      {v !== null && usual !== null && <Arrow value={v} usual={usual} good={good} least={least} />}
      <span className="figure text-right"><span className="block text-2xl leading-tight">{v === null ? "–" : format(v)}</span>{usual !== null && <span className="block text-sm text-soft"><span className="sr-only">üblich </span>{format(usual)}</span>}</span>
    </li>
  );
}
