import { median, weekOf, type Day } from "./metrics";
import { shiftDay, type DayKey, type Profile } from "./model";
import { vo2Of } from "./vo2max";

/**
 * Körperalter und Alterungsfaktor, aufgebaut wie bei Whoop: Gewohnheiten der letzten sechs Monate ergeben Jahre über oder unter dem
 * echten Alter, die letzten 30 Tage zeigen die Richtung. Whoops Formel ist nicht öffentlich.
 *
 * Grundlage hier sind Sterberisiken aus großen Studien. Das Risiko zu sterben verdoppelt sich bei Erwachsenen etwa alle acht
 * Lebensjahre (Gompertz). Ein Risiko von 1,09 entspricht damit rund einem Jahr: Jahre = ln(Risiko) / ln(2) × 8. Jeder Wert zählt nur
 * halb, denn die Werte überschneiden sich, und Beobachtungsstudien messen auch Krankheiten mit. Kein medizinischer Wert.
 */
export const AGE_NIGHTS = 21;
const average = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const LONG = 180, SHORT = 30, LEAST = 7, FORTNIGHT = 14;

export type AgeId = "sleep" | "rhythm" | "steps" | "easy" | "hard" | "strength" | "rhr" | "vo2max";
type Curve = [number, number][];
/** Stützpunkte aus Wert und relativem Risiko, dazwischen linear, außerhalb gleichbleibend. Zuerst der Wert, der als üblich gilt und nichts ändert. */
const RISKS: Record<Exclude<AgeId, "vo2max">, { usual: number; risk: Curve }> = {
  // Yin 2017: je Stunde unter 7 Stunden 1,06, je Stunde darüber 1,13. Langer Schlaf ist oft Folge einer Krankheit, darum zählt er erst ab 8 Stunden und halb.
  sleep: { usual: 390, risk: [[300, 1.12], [360, 1.06], [420, 1], [480, 1], [540, 1.065], [600, 1.13]] },
  // Cribb 2023: 1,53 bei den unregelmäßigsten 5 %, 0,90 bei den regelmäßigsten 5 %. Unser Wert liegt höher als dort, weil er nächtliches Wachsein nicht zählt. Übertragen ist darum die Verteilung, nicht die Zahl.
  rhythm: { usual: 80, risk: [[55, 1.53], [80, 1], [92, 0.9]] },
  // Ding 2025: 0,53 bei 7.000 gegenüber 2.000 Schritten. Form dazwischen und darüber nach Paluch 2022, ab etwa 10.000 flach.
  steps: { usual: 6000, risk: [[2000, 1], [3550, 0.81], [5800, 0.58], [7000, 0.53], [8000, 0.5], [10900, 0.46]] },
  // Lee 2022: 150 bis 299 Minuten mäßige Bewegung etwa 20 %, 300 bis 599 Minuten 26 bis 31 % niedriger, darüber kein klarer Gewinn mehr.
  easy: { usual: 150, risk: [[0, 1], [150, 0.82], [300, 0.74], [450, 0.71]] },
  // Ahmadi 2022, mit Sensor am Handgelenk: 0,82 bei 15 und 0,64 bei 54 Minuten in der Woche.
  hard: { usual: 10, risk: [[2, 1], [15, 0.82], [54, 0.64]] },
  // Momma 2022: 0,85, am günstigsten bei 30 bis 60 Minuten. Darüber ist der Nutzen unsicher, darum zählt er nur noch teilweise.
  strength: { usual: 10, risk: [[0, 1], [30, 0.85], [60, 0.85], [140, 0.92]] },
  // Zhang 2016: 1,09 je 10 Schläge. Nachts liegt der Puls tiefer als beim Messen in der Praxis, daher 60 als üblich.
  rhr: { usual: 60, risk: [40, 50, 60, 70, 80, 90].map((v) => [v, 1.09 ** ((v - 60) / 10)]) },
};
const DOUBLING = 8, WEIGHT = 0.5;
export const yearsOfRisk = (risk: number) => (Math.log(risk) / Math.LN2) * DOUBLING * WEIGHT;
const CURVES = Object.fromEntries(Object.entries(RISKS).map(([id, { usual, risk }]) => [id, risk.map(([v, r]) => [v, yearsOfRisk(r / curve(risk, usual))])])) as Record<keyof typeof RISKS, Curve>;
/** Mittlere VO₂max je Lebensjahrzehnt, Laufband, FRIEND-Register. */
const VO2: Record<"m" | "w", [number, number][]> = {
  m: [[25, 48], [35, 42.4], [45, 37.8], [55, 32.6], [65, 28.2], [75, 24.4]],
  w: [[25, 37.6], [35, 30.9], [45, 27.9], [55, 24.2], [65, 20.7], [75, 18.3]],
};
/** Lang 2024, Übersicht über 26 Auswertungen: je Stufe (3,5 ml/kg/min) 11 bis 17 % niedrigeres Risiko. */
const VO2_STEP = -yearsOfRisk(0.86), VO2_YEARS = 3 * VO2_STEP;

function curve(points: Curve, v: number) {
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
  return ({ sleep: [420, 480], rhythm: [90], steps: [8000], easy: [300], hard: [50], strength: [30, 60], rhr: [50] } as const)[id];
}
export function yearsOf(id: AgeId, v: number, p: Profile) {
  if (id !== "vo2max") return curve(CURVES[id], v);
  return Math.max(-VO2_YEARS, Math.min(VO2_YEARS, ((curve(VO2[p.sex!], p.age!) - v) / 3.5) * VO2_STEP));
}

/** Was hinter der VO₂max des letzten halben Jahres steht. */
export const vo2Known = (days: Map<DayKey, Day>, day: DayKey, p: Profile) => vo2Of([...days.values()].filter((d) => d.key <= day && d.key >= shiftDay(day, 1 - LONG)), p);

/** Wie viele Nächte oder Tage schon da sind und wie viele es braucht. */
export type Count = { have: number; need: number };
function measure(list: Day[], p: Profile): { out: Partial<Record<AgeId, number>>; counts: Partial<Record<AgeId, Count>> } {
  const out: Partial<Record<AgeId, number>> = {}, nights = list.flatMap((d) => d.sleep ?? []);
  if (nights.length >= LEAST) {
    out.sleep = average(nights.map((n) => n.asleep));
  }
  // Dieselbe Schlafkonstanz wie auf der Schlafseite.
  const even = list.flatMap((d) => d.rhythm ?? []);
  if (even.length >= LEAST) out.rhythm = average(even);
  // Nur Tage, an denen der Strap überwiegend getragen und abgerufen wurde. Sonst sähe eine Lücke wie Stillstand aus.
  const worn = list.filter((d) => d.seen >= 600), week = (f: (d: Day) => number) => average(worn.map(f)) * 7;
  if (worn.length >= LEAST) {
    out.steps = average(worn.map((d) => d.steps ?? 0));
    out.easy = week((d) => d.zones[1] + d.zones[2] + d.zones[3]);
    out.hard = week((d) => d.zones[4] + d.zones[5]);
  }
  if (list.length >= FORTNIGHT) out.strength = (list.reduce((n, d) => n + d.workouts.reduce((m, w) => m + (w.workout.sport === "strength" ? w.stats.active / 60 : 0), 0), 0) / list.length) * 7;
  const rhr = nights.flatMap((n) => n.rhr ?? []);
  if (rhr.length >= LEAST) out.rhr = median(rhr);
  if (p.sex && p.age) out.vo2max = vo2Of(list, p)[0]?.value;
  const of = (have: number, need = LEAST): Count => ({ have, need }), active = of(worn.length);
  return { out, counts: { sleep: of(nights.length), rhythm: of(even.length), steps: active, easy: active, hard: active, strength: of(list.length, FORTNIGHT), rhr: of(rhr.length) } };
}

export type AgeFactor = { id: AgeId; /** Nur für Werte, die sich nach einer Zahl von Tagen einstellen. */ count: Count | null; long: number | null; short: number | null; years: number | null; recent: number | null };
export type BodyAge = { nights: number; age: number | null; delta: number | null; /** −1 bis 3, bei 1 altert man im Takt der Zeit. */ pace: number | null; factors: AgeFactor[] };

export function bodyAge(days: Map<DayKey, Day>, day: DayKey, p: Profile): BodyAge {
  const since = (n: number) => { const from = shiftDay(day, 1 - n); return [...days.values()].filter((d) => d.key >= from && d.key <= day); };
  const list = since(LONG), recent = since(SHORT), { out: a, counts } = measure(list, p), b = measure(recent, p).out;
  const nights = since(31).filter((d) => d.sleep).length, all = list.filter((d) => d.sleep).length;
  const factors = (["sleep", "rhythm", "steps", "easy", "hard", "strength", "rhr", "vo2max"] as const).map((id): AgeFactor => {
    const long = a[id] ?? null, short = b[id] ?? null;
    return { id, count: counts[id] ?? null, long, short, years: long === null ? null : yearsOf(id, long, p), recent: short === null ? null : yearsOf(id, short, p) };
  });
  const ready = p.age !== null && nights >= AGE_NIGHTS;
  const delta = ready ? factors.reduce((n, f) => n + (f.years ?? 0), 0) : null;
  // Hielten die letzten 30 Tage fünf Monate an, bestünde das ganze halbe Jahr daraus. Der Faktor sagt, wie schnell das Körperalter bis dahin liefe.
  const both = factors.filter((f) => f.years !== null && f.recent !== null), drift = both.reduce((n, f) => n + f.recent! - f.years!, 0);
  return { nights, age: delta === null ? null : Math.max(10, p.age! + delta), delta, pace: ready && all - recent.filter((d) => d.sleep).length >= 14 ? Math.max(-1, Math.min(3, 1 + drift / (5 / 12))) : null, factors };
}

export type WeekAge = BodyAge & { /** Letzter Tag, der mitzählt. */ until: DayKey; /** An diesem Montag kommt der nächste Wert. */ next: DayKey };
/** Was noch keinen Wert hat, zählt bis heute weiter. Sonst stünde dort die ganze Woche der Stand vom Sonntag. */
const untilToday = (factors: AgeFactor[], now: AgeFactor[]) => factors.map((f) => (f.long === null ? { ...f, count: now.find((n) => n.id === f.id)!.count } : f));
/** Der Wert der Woche: Er rechnet bis zum Sonntag davor und bleibt bis zum nächsten Montag. Nur der allererste erscheint, sobald genug Nächte da sind. */
export function weekAge(days: Map<DayKey, Day>, day: DayKey, p: Profile): WeekAge {
  const next = shiftDay(weekOf(day)[0], 7);
  for (let until = shiftDay(next, -8); until < day; until = shiftDay(until, 1)) { const a = bodyAge(days, until, p); if (a.age !== null) return { ...a, factors: untilToday(a.factors, bodyAge(days, day, p).factors), until, next }; }
  return { ...bodyAge(days, day, p), until: day, next };
}
