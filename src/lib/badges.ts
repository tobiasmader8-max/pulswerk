import { local } from "./zone";
import type { Item } from "./activities";
import type { Day } from "./metrics";
import { shiftDay, type DayKey, type Journal } from "./model";
import { climbOf } from "./records";

export type TopKind = "erholung" | "schlafwert" | "hrv" | "ruhepuls" | "schritte" | "kalorien";
export type Top = { kind: TopKind; value: number; day: DayKey };
const TOPS: [TopKind, (d: Day) => number | null | undefined, less?: true][] = [
  ["erholung", (d) => d.recovery?.score], ["schlafwert", (d) => d.sleepScore], ["hrv", (d) => d.sleep?.hrv], ["ruhepuls", (d) => d.sleep?.rhr, true], ["schritte", (d) => d.steps], ["kalorien", (d) => d.kcal],
];
/** Der beste Tag je Wert. Bei Gleichstand gilt der jüngste. */
export function topsOf(days: Iterable<Day>): Top[] {
  const all = [...days];
  return TOPS.flatMap(([kind, of, less]) => {
    let top: Top | null = null;
    for (const d of all) { const v = of(d); if (v && (!top || (less ? v <= top.value : v >= top.value))) top = { kind, value: v, day: d.key }; }
    return top ? [top] : [];
  });
}

export type GoalKind = "aktivitaeten" | "strecke" | "aufstieg" | "zeit" | "schritte" | "bedarf" | "serie" | "naechte" | "sportarten" | "frueh" | "tagebuch" | "ziel";
/** `value` ist der Stand. `reached` zählt die geschafften Stufen, `next` ist die nächste, null nach der letzten. */
export type Goal = { kind: GoalKind; value: number; level: number | null; next: number | null; reached: number; steps: number };
const LEVELS: Record<GoalKind, number[]> = {
  aktivitaeten: [1, 10, 25, 50, 100, 250, 500, 1000], strecke: [10, 50, 100, 250, 500, 1000, 2500, 5000, 10_000], aufstieg: [100, 500, 1000, 2500, 5000, 8848, 25_000, 50_000], zeit: [1, 10, 25, 50, 100, 250, 500, 1000],
  schritte: [1, 5, 10, 25, 50, 100, 250, 500], bedarf: [1, 5, 10, 25, 50, 100, 250, 500], serie: [2, 3, 5, 7, 14, 30, 60, 100], naechte: [7, 30, 60, 100, 200, 365, 730, 1000],
  sportarten: [2, 3, 5, 7, 10], frueh: [1, 5, 10, 25, 50, 100], tagebuch: [1, 7, 30, 60, 100, 200, 365], ziel: [1, 5, 10, 25, 50, 100, 250],
};
/** So viele Schritte zählen als voller Tag. */
export const STEP_DAY = 10_000;
/** Die längste Reihe aufeinanderfolgender Tage. */
export function streakOf(keys: Iterable<DayKey>): number {
  const all = new Set(keys);
  let best = 0;
  for (const k of all) { if (all.has(shiftDay(k, -1))) continue; let n = 1; while (all.has(shiftDay(k, n))) n++; best = Math.max(best, n); }
  return best;
}

/** Was sich über alle Tage ansammelt, mit Stufen. */
export function goalsOf(items: Item[], days: Iterable<Day>, journal: Journal): Goal[] {
  const all = [...days], count = (f: (d: Day) => boolean) => all.filter(f).length, sum = (f: (i: Item) => number | null | undefined) => items.reduce((n, i) => n + (f(i) ?? 0), 0);
  const values: Record<GoalKind, number> = {
    aktivitaeten: items.length, strecke: sum((i) => i.workout.distance) / 1000, aufstieg: sum(climbOf), zeit: sum((i) => i.stats.active) / 3600,
    schritte: count((d) => (d.steps ?? 0) >= STEP_DAY), bedarf: count((d) => (d.covered ?? 0) >= 100), serie: streakOf(items.map((i) => i.day)), naechte: count((d) => !!d.sleep),
    sportarten: new Set(items.map((i) => i.workout.sport).filter((s) => s !== "other")).size, frueh: items.filter((i) => { const h = local(i.workout.start).getHours(); return h >= 4 && h < 8; }).length,
    tagebuch: Object.keys(journal).length, ziel: count((d) => (d.recovery?.score ?? 0) >= 80),
  };
  return (Object.keys(LEVELS) as GoalKind[]).map((kind) => { const value = Math.floor(values[kind]), levels = LEVELS[kind], reached = levels.filter((l) => value >= l).length; return { kind, value, level: levels[reached - 1] ?? null, next: levels[reached] ?? null, reached, steps: levels.length }; });
}
