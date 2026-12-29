import type { Day } from "./metrics";
import { shiftDay, type DayKey, type Journal } from "./model";

/** Kennung und Text im Tagebuch. */
export const HABITS: [string, string][] = [["alkohol", "Alkohol getrunken"], ["koffein", "Koffein nach 16 Uhr"], ["essen", "Spät gegessen"], ["bildschirm", "Bildschirm im Bett"], ["stress", "Stressiger Tag"], ["krank", "Krank gefühlt"], ["gedehnt", "Gedehnt oder meditiert"], ["lesen", "Vor dem Schlafen gelesen"]];
export const habitName = (id: string) => HABITS.find((h) => h[0] === id)?.[1] ?? id;

/** So viele Tage mit und ohne braucht es, bevor ein Unterschied etwas aussagt. */
export const HABIT_DAYS = 5;
const SPAN = 90;
type Pick = (d: Day) => number | null | undefined;
const PICKS = { recovery: (d) => d.recovery?.score, hrv: (d) => d.sleep?.hrv, rhr: (d) => d.sleep?.rhr, asleep: (d) => d.sleep?.asleep } satisfies Record<string, Pick>;
export type Effect = {
  id: string; /** Tage mit und ohne, denen ein Erholungswert folgt. */ yes: number; no: number;
  /** Unterschied am Morgen danach, mit minus ohne. Null, solange es zu wenige Tage sind. */
  diff: Record<keyof typeof PICKS, number | null> | null;
  /** Der Unterschied ist größer als das übliche Auf und Ab. */
  clear: boolean;
};
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const variance = (v: number[]) => { const m = mean(v); return v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1); };

/** Vergleicht die Erholung nach Tagen mit und ohne eine Gewohnheit. Ein Eintrag gilt für die Nacht danach. */
export function effects(days: Map<DayKey, Day>, journal: Journal, until: DayKey): Effect[] {
  const since = shiftDay(until, -SPAN), pairs = Object.entries(journal).flatMap(([k, tags]) => {
    if (k < since || k >= until) return [];
    const next = days.get(shiftDay(k, 1));
    return next?.recovery?.score != null ? [{ tags, next }] : [];
  });
  return HABITS.map(([id]): Effect => {
    const a = pairs.filter((p) => p.tags.includes(id)), b = pairs.filter((p) => !p.tags.includes(id)), out = { id, yes: a.length, no: b.length };
    if (a.length < HABIT_DAYS || b.length < HABIT_DAYS) return { ...out, diff: null, clear: false };
    const values = (list: typeof pairs, f: Pick) => list.flatMap((p) => f(p.next) ?? []);
    const diff = Object.fromEntries(Object.entries(PICKS).map(([k, f]) => { const x = values(a, f), y = values(b, f); return [k, x.length && y.length ? mean(x) - mean(y) : null]; })) as NonNullable<Effect["diff"]>;
    const x = values(a, PICKS.recovery), y = values(b, PICKS.recovery), noise = Math.sqrt(variance(x) / x.length + variance(y) / y.length);
    // Bei acht Gewohnheiten zugleich wäre das übliche Zweifache der Streuung zu oft Zufall.
    return { ...out, diff, clear: Math.abs(diff.recovery!) >= 3 && Math.abs(diff.recovery!) > 2.5 * noise };
  }).sort((p, q) => Number(!!q.diff) - Number(!!p.diff) || Number(q.clear) - Number(p.clear) || Math.abs(q.diff?.recovery ?? 0) - Math.abs(p.diff?.recovery ?? 0) || q.yes - p.yes);
}
