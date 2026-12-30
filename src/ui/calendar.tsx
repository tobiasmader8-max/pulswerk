import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { bandOf, type Day } from "../lib/metrics";
import { dayStart, shiftDay, type DayKey } from "../lib/model";
import { BAND_COLOR, primary } from "./parts";

const long = (key: DayKey, o: Intl.DateTimeFormatOptions) => new Date(dayStart(key) * 1000).toLocaleDateString("de-DE", o);
/** Sprung zu einem Tag. Der Punkt unter der Zahl zeigt die Erholung in ihrer Farbe. */
export function Calendar({ day, first, today, days, pick }: { day: DayKey; first: DayKey; today: DayKey; days: Map<DayKey, Day>; pick: (d: DayKey) => void }) {
  const [month, setMonth] = useState(`${day.slice(0, 7)}-01`), before = shiftDay(month, -1), after = shiftDay(month, 32).slice(0, 7) + "-01";
  const blank = (new Date(dayStart(month) * 1000).getDay() + 6) % 7, count = Number(shiftDay(after, -1).slice(8)), arrow = "grid size-11 place-items-center disabled:opacity-30";
  return (
    <>
      <div className="flex items-center justify-between">
        <button type="button" className={arrow} aria-label="Voriger Monat" disabled={before < first} onClick={() => setMonth(`${before.slice(0, 7)}-01`)}><ChevronLeft className="size-5" strokeWidth={3} /></button>
        <h2 className="font-medium" aria-live="polite">{long(month, { month: "long", year: "numeric" })}</h2>
        <button type="button" className={arrow} aria-label="Nächster Monat" disabled={after > today} onClick={() => setMonth(after)}><ChevronRight className="size-5" strokeWidth={3} /></button>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center text-sm text-soft" aria-hidden>{["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="mt-1 grid min-h-72 auto-rows-min grid-cols-7 gap-y-1">
        {Array.from({ length: count }, (_, i) => {
          const key = shiftDay(month, i), score = days.get(key)?.recovery?.score ?? null, on = key === day;
          return (
            <button key={key} type="button" disabled={key < first || key > today} aria-current={on ? "date" : undefined} aria-label={`${long(key, { weekday: "long", day: "numeric", month: "long" })}${score === null ? "" : `, Erholung ${score} Prozent`}`} onClick={() => pick(key)}
              className={`figure flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl text-base leading-none disabled:opacity-30 ${on ? "bg-ink text-ground" : key === today ? "bg-raised" : ""}`} style={i ? undefined : { gridColumnStart: blank + 1 }}>
              {i + 1}<span className="size-1.5 rounded-full" style={{ background: score === null ? "transparent" : on ? "currentColor" : BAND_COLOR[bandOf(score)] }} />
            </button>
          );
        })}
      </div>
      <button type="button" className={`${primary} mt-4 w-full`} disabled={day === today} onClick={() => pick(today)}>Zu heute</button>
    </>
  );
}
