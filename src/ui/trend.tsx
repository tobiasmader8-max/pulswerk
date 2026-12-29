import { useState, type ReactNode } from "react";
import { dateShort, dayName, shortDay } from "../lib/format";
import type { Day } from "../lib/metrics";
import { shiftDay, type DayKey } from "../lib/model";
import { Section } from "./parts";

/** Abschnitt mit umschaltbarem Zeitraum bis zum gewählten Tag. */
export function Trend({ title, days, day, children }: { title: string; days: Map<DayKey, Day>; day: DayKey; children: (list: { key: DayKey; tick: string; label: string; day: Day | null }[], span: number) => ReactNode }) {
  const [span, setSpan] = useState(7);
  const list = Array.from({ length: span }, (_, i) => {
    const key = shiftDay(day, i - span + 1);
    return { key, tick: span === 7 ? shortDay(key) : dateShort(key), label: dayName(key), day: days.get(key) ?? null };
  });
  return (
    <Section title={title} aside={
      <div className="flex rounded-lg bg-panel p-0.5 text-sm">
        {[7, 30].map((n) => <button key={n} type="button" aria-pressed={span === n} onClick={() => setSpan(n)} className={`min-h-9 rounded-md px-3 ${span === n ? "bg-raised font-semibold" : "text-soft"}`}>{n} Tage</button>)}
      </div>
    }>{children(list, span)}</Section>
  );
}
export const average = (v: (number | null | undefined)[]) => { const n = v.filter((x): x is number => x != null); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; };
