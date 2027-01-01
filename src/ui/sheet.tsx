import type { Card } from "../lib/coach";
import { ArrowRight, ChevronRight, Info } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Day, Vital } from "../lib/metrics";
import { Arrow, enough, Ring, spanText, Value } from "./parts";
import { average } from "./trend";

/** Bausteine der drei Tagesseiten Schlaf, Erholung und Belastung: oben der Ring mit der Kernzahl, darunter Karten. */
export function Hero({ title, name, value, unit, share, color, target, usual }: { title: string; name: string; value: string | null; unit?: string; share: number | null; color: string; target?: readonly [number, number]; usual: string | null }) {
  return (
    <div className="mt-6 mb-6">
      <h1 className="sr-only">{title}</h1>
      <Ring share={share} color={color} size={232} width={15} target={target} label={`${name} ${value === null ? "ohne Wert" : `${value}${unit ?? ""}`}`}>
        <span className="figure block text-6xl leading-none">{value ?? "–"}{value !== null && unit && <span className="text-3xl">{unit}</span>}</span><span className="mt-2 block text-sm caps">{name}</span>{usual !== null && <span className="mt-0.5 block text-sm text-soft">Ø {usual}</span>}
      </Ring>
    </div>
  );
}

export function Sheet({ title, value, usual, count = 30, format, good, least, info, children }: { title: string; /** Fehlt er, steht der Wert schon im Ring darüber. */ value?: number | null; usual: number | null; /** So viele Tage stecken im Schnitt. */ count?: number; format: (v: number) => string; good: 1 | -1 | 0; least: number; info: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-4 rounded-2xl bg-panel p-4">
      <div className="flex items-center justify-between"><h2 className="text-sm caps">{title}</h2><button type="button" className="-m-2.5 grid size-11 place-items-center text-soft" aria-label={`${title} erklärt`} aria-expanded={open} onClick={() => setOpen(!open)}><Info className="size-6" /></button></div>
      {value !== undefined && <p className="figure mt-1 flex items-center gap-3 text-6xl leading-none">{value === null ? "–" : <Value text={format(value)} />}{value !== null && usual !== null && <Arrow value={value} usual={usual} good={good} least={least} young={!enough(count)} />}</p>}
      {value !== undefined && usual !== null && <p className="mt-1.5 text-sm text-soft">Ø {spanText(count)} <span className="figure text-base">{format(usual)}</span></p>}
      {open && <p className="mt-3 text-soft">{info}</p>}
      {children}
    </section>
  );
}

/** Mittlere Hälfte der Werte, ab `least` Werten. */
export function typical(values: (number | null)[], least = 7) {
  const s = values.filter((v) => v !== null).sort((a, b) => a - b), at = (p: number) => s[Math.round(p * (s.length - 1))];
  return s.length < least ? null : ([at(0.25), at(0.75)] as const);
}

/** Wort und Farbe zur Einordnung eines Nachtwerts, auf allen Seiten gleich. */
export function vitalLook(v: Vital): [text: string, color: string] {
  if (v.state === null) return [v.value === null ? "Kein Wert" : "Lernt noch", "var(--color-soft)"];
  return ({ gut: ["Im Bereich", "var(--color-gut)"], rand: ["Am Rand", "var(--color-mittel)"], auffällig: ["Auffällig", "var(--color-warm)"] } as const)[v.state] as [string, string];
}
/** Die normale Spanne liegt immer in der mittleren Hälfte des Balkens. */
export const NORMAL = [0.25, 0.75] as const;
export function vitalShare({ value, range }: Vital) {
  if (value === null || !range) return null;
  const wide = (range[1] - range[0]) / 2;
  return Math.max(0.02, Math.min(0.98, (value - range[0] + wide) / (4 * wide)));
}

export const Lanes = ({ name, aside, children }: { name?: string; aside?: ReactNode; children: ReactNode }) => (
  <>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-3 border-t border-line pt-5 text-sm text-soft caps"><RangeKey>{name}</RangeKey><span className="flex items-baseline gap-2">{aside}</span></div>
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
      {range && <span className="absolute band inset-y-0" style={{ left: `min(${at(range[0])}%, 100% - 8px)`, width: `max(8px, ${at(range[1]) - at(range[0])}%)` }} />}
      {mark !== null && <span className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-ink ring-2 ring-ground" style={{ left: `clamp(2px, ${at(mark)}%, 100% - 2px)` }} />}
    </span>
  );
}
export const RangeKey = ({ children = "Üblicher Bereich" }: { children?: ReactNode }) => <span className="flex items-center gap-2.5"><span className="band size-5 shrink-0" aria-hidden />{children}</span>;

/** Antippbare Zeile mit Balken. `share` und `range` gehen von 0 bis 1. */
export function Lane({ name, note, word, said, color, share, range, value, on, onClick }: { name: string; note?: string; /** Statt der Prozentzahl. */ word?: string; /** Der Bereich zum Vorlesen, wenn er nicht in Prozent zählt. */ said?: string; color: string; share: number | null; range: readonly [number, number] | null; value: ReactNode; on: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" aria-pressed={on} className="block w-full text-left" onClick={onClick}>
        <span className="flex min-h-11 items-center gap-2.5 text-sm caps max-[350px]:gap-1.5"><span className="mr-1 grid size-8 shrink-0 place-items-center rounded-full border-[2.5px] border-ink">{on && <span className="size-4.5 rounded-full" style={{ background: color }} />}</span><span className="flex min-w-0 flex-wrap items-center gap-x-2.5">{name}{note && <span className="font-normal tracking-normal text-soft tabular-nums">{note}</span>}{word ? <span className="text-sm font-medium tracking-normal normal-case" style={{ color }}>{word}</span> : share !== null && <span className="figure text-base text-soft">{Math.round(share * 100)}%</span>}</span><span className="figure ml-auto text-xl whitespace-nowrap normal-case">{typeof value === "string" ? <Value text={value} /> : value}</span></span>
        <Track className="mt-1" share={share} range={range} color={color} />
        {range && <span className="sr-only">{said ?? `üblich ${Math.round(range[0] * 100)} bis ${Math.round(range[1] * 100)} Prozent`}</span>}
      </button>
    </li>
  );
}

export const Lines = ({ count, children }: { /** Tage im Schnitt. */ count: number; children: ReactNode }) => <div className="mt-5 border-t border-line pt-3"><p className="text-right text-sm text-soft">Ø {spanText(count)}</p><ul>{children}</ul></div>;

/** Wert des Tages, darunter der Schnitt der Tage davor. */
export function Line({ name, mark, day, past, pick, format, good, least, onClick }: { onClick?: () => void; name: string; mark: string; day: Day; past: Day[]; pick: (d: Day) => number | null; format: (v: number) => string; good: 1 | -1 | 0; least: number }) {
  const v = pick(day), usual = average(past.map(pick));
  const row = "flex min-h-18 w-full items-center gap-3 text-left", inner = (
    <>
      <span className="size-4 shrink-0 rounded-xs" style={{ background: mark }} aria-hidden /><span className="min-w-0 flex-1 text-sm caps">{name}</span>
      {v !== null && usual !== null && <Arrow value={v} usual={usual} good={good} least={least} young={!enough(past.length)} />}
      <span className="figure text-right"><span className="block text-xl leading-tight">{v === null ? "–" : <Value text={format(v)} />}</span>{usual !== null && <span className="block text-sm text-soft">Ø {format(usual)}</span>}</span>
    </>
  );
  return <li>{onClick ? <button type="button" className={`${row} active:opacity-80`} onClick={onClick}>{inner}<ChevronRight className="-ml-1 size-5 shrink-0 text-soft" aria-hidden /></button> : <div className={row}>{inner}</div>}</li>;
}

/** Einordnung des Coachs: oben, was heute zu tun ist, darunter der Grund. Zahlen in Klammern stehen hervorgehoben. */
export const CoachCard = ({ title, text, ask }: { title: string; text: string; ask: (card: Card) => void }) => (
  <section className="mt-3 rounded-2xl border border-sleep/70 bg-panel p-4" aria-label="Einordnung">
    <p className="text-xl leading-snug font-semibold text-balance">{title}</p>
    <p className="mt-2 text-pretty text-soft">{text.split(/(\([^)]*\))/).map((t, i) => (i % 2 ? <b key={i} className="font-semibold text-ink">{t}</b> : t))}</p>
    <button type="button" className="mt-1 -mb-2 flex min-h-11 items-center gap-2 text-sm caps text-sleep" onClick={() => ask({ title, text })}>Mit dem Coach besprechen<ArrowRight className="size-5" aria-hidden /></button>
  </section>
);
