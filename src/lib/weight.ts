import { shiftDay, type DayKey, type Weights } from "./model";

export const validKg = (v: unknown): v is number => typeof v === "number" && v >= 30 && v <= 250;
export const validWeights = (w: unknown): w is Weights => !!w && typeof w === "object" && !Array.isArray(w) && Object.entries(w).every(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && validKg(v));
/** Älteste zuerst. */
export const weightList = (w: Weights) => Object.entries(w).map(([key, kg]) => ({ key, kg })).sort((a, b) => a.key.localeCompare(b.key));
export const latestWeight = (w: Weights) => weightList(w).at(-1) ?? null;

const SPAN = 28, LEAST = 3, WIDE = 7;
/** Unter 100 g je Woche ist das übliche Auf und Ab, keine Richtung. */
export const STEADY = 0.1;
const dayNumber = (key: DayKey) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8))) / 86_400_000;
/** Kilogramm je Woche, als Gerade durch alle Messungen der letzten vier Wochen. So kippt ein einzelner schwerer Tag die Richtung nicht. */
export function weightTrend(w: Weights, until: DayKey): number | null {
  const list = weightList(w).filter((x) => x.key > shiftDay(until, -SPAN) && x.key <= until).map((x) => [dayNumber(x.key), x.kg] as const);
  if (list.length < LEAST || list.at(-1)![0] - list[0][0] < WIDE) return null;
  const mx = list.reduce((n, p) => n + p[0], 0) / list.length, my = list.reduce((n, p) => n + p[1], 0) / list.length;
  return (list.reduce((n, [x, y]) => n + (x - mx) * (y - my), 0) / list.reduce((n, [x]) => n + (x - mx) ** 2, 0)) * 7;
}
export const wayOf = (perWeek: number) => (Math.abs(perWeek) < STEADY ? "stabil" : perWeek > 0 ? "aufwärts" : "abwärts");
