import { maxHr, median, type Day } from "./metrics";
import { shiftDay, type DayKey, type Profile } from "./model";

/**
 * Körperalter und Alterungsfaktor, aufgebaut wie bei Whoop: Gewohnheiten der letzten sechs Monate ergeben Jahre über oder unter dem
 * echten Alter, die letzten 30 Tage zeigen die Richtung. Whoops Formel ist nicht öffentlich. Die Kurven unten sind eine eigene,
 * vorsichtige Schätzung nach dem, was große Beobachtungsstudien an Zusammenhängen zeigen. Kein medizinischer Wert.
 */
export const AGE_NIGHTS = 21;
const average = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const LONG = 180, SHORT = 30, LEAST = 7;

export type AgeId = "sleep" | "rhythm" | "steps" | "easy" | "hard" | "strength" | "rhr" | "vo2max";
/** Stützpunkte aus Wert und Jahren, dazwischen linear, außerhalb gleichbleibend. Weniger Jahre sind besser. */
const CURVES: Record<Exclude<AgeId, "vo2max">, [number, number][]> = {
  sleep: [[300, 2], [360, 1], [420, 0], [450, -0.7], [480, -0.7], [540, 0.3], [600, 1]],
  rhythm: [[20, -1], [45, 0], [90, 1.2], [150, 2]],
  steps: [[2000, 2.5], [5000, 0.8], [7000, 0], [10000, -1.2], [13000, -1.6]],
  easy: [[0, 1], [150, 0], [300, -0.8], [600, -1.2]],
  hard: [[0, 0.4], [30, 0], [75, -0.9], [150, -1.2]],
  strength: [[0, 0.4], [30, 0], [60, -0.7], [120, -0.9]],
  rhr: [[40, -1.8], [50, -1], [60, 0], [70, 1.2], [85, 3]],
};
/** Mittlere VO₂max je Lebensjahrzehnt, Laufband, FRIEND-Register. */
const VO2: Record<"m" | "w", [number, number][]> = {
  m: [[25, 48], [35, 42.4], [45, 37.8], [55, 32.6], [65, 28.2], [75, 24.4]],
  w: [[25, 37.6], [35, 30.9], [45, 27.9], [55, 24.2], [65, 20.7], [75, 18.3]],
};
const VO2_YEARS = 3;

function curve(points: [number, number][], v: number) {
  if (v <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    if (v <= x1) return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
  }
  return points.at(-1)![1];
}
/** Günstigster und ungünstigster Einfluss in Jahren, für die Anzeige. */
export function limits(id: AgeId): [best: number, worst: number] {
  if (id === "vo2max") return [-VO2_YEARS, VO2_YEARS];
  const y = CURVES[id].map((p) => p[1]);
  return [Math.min(...y), Math.max(...y)];
}
/** Ab hier (bei der Schlafdauer: in diesem Bereich) ist ein Wert so günstig, wie er sein sollte. */
export function goal(id: AgeId, p: Profile): readonly [number, number?] {
  if (id === "vo2max") return [curve(VO2[p.sex!], p.age!) + 3.5];
  return ({ sleep: [440, 495], rhythm: [30], steps: [10000], easy: [300], hard: [75], strength: [60], rhr: [50] } as const)[id];
}
export function yearsOf(id: AgeId, v: number, p: Profile) {
  if (id !== "vo2max") return curve(CURVES[id], v);
  // Eine Stufe (3,5 ml/kg/min) über dem Üblichen für Alter und Geschlecht zählt 0,7 Jahre.
  return Math.max(-VO2_YEARS, Math.min(VO2_YEARS, ((curve(VO2[p.sex!], p.age!) - v) / 3.5) * 0.7));
}

const spread = (v: number[]) => { const m = average(v); return Math.sqrt(average(v.map((x) => (x - m) ** 2))); };
/** Minuten seit Mittag, damit Zeiten um Mitternacht nebeneinander liegen. */
const sinceNoon = (t: number) => { const d = new Date(t * 1000); return (d.getHours() * 60 + d.getMinutes() + 720) % 1440; };

/** Der jüngste Wert, den der Strap zu einer Aktivität nennt. */
const strapVo2 = (list: Day[]) => list.flatMap((d) => d.workouts).filter((w) => w.workout.vo2max).sort((a, b) => b.workout.start - a.workout.start)[0]?.workout.vo2max;
export const vo2Source = (days: Map<DayKey, Day>, day: DayKey, p: Profile) => (p.vo2max ? "profil" : strapVo2([...days.values()].filter((d) => d.key <= day && d.key >= shiftDay(day, 1 - LONG))) ? "strap" : "puls");

function measure(list: Day[], p: Profile): Partial<Record<AgeId, number>> {
  const out: Partial<Record<AgeId, number>> = {}, nights = list.flatMap((d) => d.sleep ?? []);
  if (nights.length >= LEAST) {
    out.sleep = average(nights.map((n) => n.asleep));
    out.rhythm = (spread(nights.map((n) => sinceNoon(n.night.start))) + spread(nights.map((n) => sinceNoon(n.night.end)))) / 2;
  }
  // Nur Tage, an denen der Strap überwiegend getragen und abgerufen wurde. Sonst sähe eine Lücke wie Stillstand aus.
  const worn = list.filter((d) => d.seen >= 600), week = (f: (d: Day) => number) => average(worn.map(f)) * 7;
  if (worn.length >= LEAST) {
    out.steps = average(worn.map((d) => d.steps ?? 0));
    out.easy = week((d) => d.zones[1] + d.zones[2] + d.zones[3]);
    out.hard = week((d) => d.zones[4] + d.zones[5]);
  }
  if (list.length >= 14) out.strength = (list.reduce((n, d) => n + d.workouts.reduce((m, w) => m + (w.workout.sport === "strength" ? w.stats.active / 60 : 0), 0), 0) / list.length) * 7;
  const rhr = nights.flatMap((n) => n.rhr ?? []);
  if (rhr.length >= LEAST) {
    out.rhr = median(rhr);
    // Verhältnis von Höchst- zu Ruhepuls (Uth 2004). Mit einem geschätzten Höchstpuls sagte das nichts Neues.
    if (p.maxHr && p.sex && p.age) out.vo2max = (15.3 * maxHr(p)) / (out.rhr + 3);
  }
  // Zepp rechnet mit Tempo und Puls beim Laufen draußen. Das ist genauer als das Verhältnis zweier Pulswerte.
  const own = p.vo2max ?? strapVo2(list);
  if (own && p.sex && p.age) out.vo2max = own;
  return out;
}

export type AgeFactor = { id: AgeId; long: number | null; short: number | null; years: number | null; recent: number | null };
export type BodyAge = { nights: number; age: number | null; delta: number | null; /** −1 bis 3, bei 1 altert man im Takt der Zeit. */ pace: number | null; factors: AgeFactor[] };

export function bodyAge(days: Map<DayKey, Day>, day: DayKey, p: Profile): BodyAge {
  const since = (n: number) => { const from = shiftDay(day, 1 - n); return [...days.values()].filter((d) => d.key >= from && d.key <= day); };
  const list = since(LONG), recent = since(SHORT), a = measure(list, p), b = measure(recent, p);
  const nights = since(31).filter((d) => d.sleep).length, all = list.filter((d) => d.sleep).length;
  const factors = (["sleep", "rhythm", "steps", "easy", "hard", "strength", "rhr", "vo2max"] as const).map((id): AgeFactor => {
    const long = a[id] ?? null, short = b[id] ?? null;
    return { id, long, short, years: long === null ? null : yearsOf(id, long, p), recent: short === null ? null : yearsOf(id, short, p) };
  });
  const ready = p.age !== null && nights >= AGE_NIGHTS;
  const delta = ready ? factors.reduce((n, f) => n + (f.years ?? 0), 0) : null;
  // Hielten die letzten 30 Tage fünf Monate an, bestünde das ganze halbe Jahr daraus. Der Faktor sagt, wie schnell das Körperalter bis dahin liefe.
  const both = factors.filter((f) => f.years !== null && f.recent !== null), drift = both.reduce((n, f) => n + f.recent! - f.years!, 0);
  return { nights, age: delta === null ? null : Math.max(10, p.age! + delta), delta, pace: ready && all - recent.filter((d) => d.sleep).length >= 14 ? Math.max(-1, Math.min(3, 1 + drift / (5 / 12))) : null, factors };
}
