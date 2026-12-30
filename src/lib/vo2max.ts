import { meters, pausedSeconds } from "./geo";
import { maxHr, median, type Day } from "./metrics";
import type { Profile, Workout } from "./model";

/**
 * VO₂max aus Leistung und Puls einer Einheit, wie Sportuhren sie schätzen.
 *
 * 1. Wie viel Sauerstoff ein Tempo oder eine Tretleistung braucht, sagen die Gleichungen des ACSM: Laufen 0,2 × m/min + 0,9 × m/min × Steigung + 3,5,
 *    Radfahren 10,8 × Watt/kg + 7.
 * 2. Welcher Teil der eigenen Reserve das war, sagt der Puls: Pulsreserve = 0,972 × Sauerstoffreserve + 0,0886 (Ferri Marini 2021, 737 Erwachsene).
 * 3. Beides zusammen ergibt die volle Reserve.
 *
 * Das gilt nur bei gleichmäßiger Belastung. Darum zählen allein ruhige Abschnitte von zwei Minuten, und davon der Median.
 * Einzelne Menschen weichen deutlich vom Mittel ab, darum gehen Werte vom Strap vor.
 */
const WARM = 180, SPAN = 120, STEP = 30, LEAST = 5, SPREAD = 5;
const RUNS = new Set(["run"]), RIDES = new Set(["spin", "bike"]);

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map((x) => (x - m) ** 2))); };
const inside = <T extends readonly [number, ...unknown[]]>(list: T[], from: number, to: number) => list.filter((x) => x[0] >= from && x[0] < to);

/** Sauerstoffbedarf in ml/kg/min je Abschnitt von 120 Sekunden, null wenn er nicht gleichmäßig war. */
function running(w: Workout): (from: number) => number | null {
  const total = [0], t = w.track;
  for (let i = 1; i < t.length; i++) total.push(total[i - 1] + meters(t[i - 1], t[i]));
  /** Strecke und Höhe zu einer Zeit. Über Lücken hinweg wird nicht geraten. */
  const at = (time: number): [number, number | null] | null => {
    let lo = 0, hi = t.length - 1;
    if (hi < 1 || time < t[0][0] || time > t[hi][0]) return null;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid][0] <= time) lo = mid; else hi = mid; }
    const a = t[lo], b = t[hi], dt = b[0] - a[0], k = dt ? (time - a[0]) / dt : 0;
    return dt > 20 ? null : [total[lo] + (total[hi] - total[lo]) * k, a[3] === null || b[3] === null ? null : a[3] + (b[3] - a[3]) * k];
  };
  return (from) => {
    const marks = Array.from({ length: SPAN / 30 + 1 }, (_, i) => at(from + i * 30));
    if (marks.some((m) => !m)) return null;
    const far = marks as [number, number | null][], pace = far.slice(1).map((m, i) => (m[0] - far[i][0]) / 30), long = far.at(-1)![0] - far[0][0], speed = long / SPAN;
    // Unter 2,2 m/s (etwa 7:30 min/km) wird meist gegangen, dafür gilt die Laufgleichung nicht.
    if (speed < 2.2 || speed > 7 || sd(pace) > 0.3) return null;
    const low = far[0][1], high = far.at(-1)![1], grade = low === null || high === null ? 0 : (high - low) / long;
    return Math.abs(grade) > 0.02 ? null : 3.5 + (0.2 + 0.9 * grade) * speed * 60;
  };
}
function riding(w: Workout, kg: number): (from: number) => number | null {
  const ride = (w.ride ?? []).filter((s) => s[1] !== null);
  return (from) => {
    const parts = Array.from({ length: SPAN / 30 }, (_, i) => inside(ride, from + i * 30, from + (i + 1) * 30).map((s) => s[1]!));
    if (parts.some((p) => p.length < 10)) return null;
    const watts = parts.map(mean), all = mean(watts);
    return all < 50 || sd(watts) > Math.max(10, all * 0.08) ? null : 7 + (10.8 * all) / kg;
  };
}

/** Gleichmäßige Abschnitte von zwei Minuten: Puls und dazu der Sauerstoffbedarf. */
function steady(w: Workout, need: (from: number) => number | null, fits: (pulse: number) => boolean): { pulse: number; vo2: number }[] {
  const pauses = w.fit ? [...w.pauses, ...w.fit.pauses] : w.pauses, found: { pulse: number; vo2: number }[] = [];
  for (let from = w.start + WARM; from + SPAN <= w.end; from += STEP) {
    if (pausedSeconds(from - 60, from + SPAN, pauses) > 0) continue;
    // Der Puls hinkt nach, darum zählt er erst ab der zweiten Minute.
    const pulse = inside(w.hr, from + 60, from + SPAN).map((x) => x[1]);
    if (pulse.length < 6 || sd(pulse) > 4 || !fits(mean(pulse))) continue;
    const vo2 = need(from);
    if (vo2 !== null) found.push({ pulse: mean(pulse), vo2 });
  }
  return found;
}
/** Schätzung aus einer Einheit. Null, wenn sie nicht genug gleichmäßige Abschnitte hat. */
export function vo2OfWorkout(w: Workout, rest: number, max: number, kg: number | null): number | null {
  const need = RUNS.has(w.sport) && w.track.length > 20 ? running(w) : RIDES.has(w.sport) && w.ride?.length && kg ? riding(w, kg) : null;
  if (!need || max - rest < 60) return null;
  const share = (pulse: number) => (pulse - rest) / (max - rest);
  const found = steady(w, need, (p) => share(p) >= 0.5 && share(p) <= 0.95).map((x) => 3.5 + (x.vo2 - 3.5) / ((share(x.pulse) - 0.0886) / 0.972));
  if (found.length < LEAST) return null;
  found.sort((a, b) => a - b);
  const q = (p: number) => found[Math.round((found.length - 1) * p)], value = median(found);
  return q(0.75) - q(0.25) > SPREAD || value < 20 || value > 90 ? null : value;
}
const parts = new WeakMap<Workout, { pulse: number; output: number }[]>();
/** Puls und Leistung der gleichmäßigen Abschnitte: beim Laufen Meter je Sekunde, umgerechnet auf die Ebene, auf dem Rad Watt. */
export function steadyParts(w: Workout): { pulse: number; output: number }[] {
  const old = parts.get(w);
  if (old) return old;
  const run = RUNS.has(w.sport) && w.track.length > 20, ride = RIDES.has(w.sport) && !!w.ride?.length;
  const list = run ? steady(w, running(w), () => true).map((x) => ({ pulse: x.pulse, output: (x.vo2 - 3.5) / 12 })) : ride ? steady(w, riding(w, 1), () => true).map((x) => ({ pulse: x.pulse, output: (x.vo2 - 7) / 10.8 })) : [];
  parts.set(w, list);
  return list;
}

export type Vo2Source = "profil" | "strap" | "lauf" | "rad" | "puls";
export type Vo2 = { source: Vo2Source; value: number; /** Einheiten hinter einer eigenen Rechnung. */ count: number };

const cache = new WeakMap<Workout, { key: string; value: number | null }>();
function cached(w: Workout, rest: number, max: number, kg: number | null) {
  const key = `${rest}|${max}|${kg}`, old = cache.get(w);
  if (old?.key === key) return old.value;
  const value = vo2OfWorkout(w, rest, max, kg);
  cache.set(w, { key, value });
  return value;
}

/** Alles, was über die VO₂max bekannt ist, das Verlässlichste zuerst. Läufe gehen vor Radfahren, weil die Werte in Tabellen und Uhren fürs Laufen gelten. */
export function vo2Of(list: Day[], p: Profile): Vo2[] {
  const out: Vo2[] = [], days = [...list].sort((a, b) => (a.key < b.key ? 1 : -1));
  if (p.vo2max) out.push({ source: "profil", value: p.vo2max, count: 0 });
  const strap = days.flatMap((d) => d.vo2max ?? [])[0] ?? days.flatMap((d) => d.workouts.map((w) => w.workout)).filter((w) => w.vo2max).sort((a, b) => b.start - a.start)[0]?.vo2max;
  if (strap) out.push({ source: "strap", value: strap, count: 0 });
  const pulse = days.flatMap((d) => d.sleep?.rhr ?? []).slice(0, 30);
  if (pulse.length < 7) return out;
  // Wach liegt der Ruhepuls etwas höher als in der ruhigsten halben Stunde der Nacht.
  const rest = median(pulse) + 3, max = maxHr(p);
  for (const [source, sports] of [["lauf", RUNS], ["rad", RIDES]] as const) {
    const found: number[] = [];
    for (const d of days.slice(0, 90)) for (const { workout: w } of d.workouts) if (found.length < 5 && sports.has(w.sport)) { const v = cached(w, rest, max, p.weight); if (v !== null) found.push(v); }
    if (found.length) out.push({ source, value: median(found), count: found.length });
  }
  // Verhältnis von Höchst- zu Ruhepuls (Uth 2004). Mit einem geschätzten Höchstpuls sagte das nichts Neues.
  if (p.maxHr) out.push({ source: "puls", value: (15.3 * max) / rest, count: 0 });
  return out;
}

const MANY: Partial<Record<Vo2Source, [string, string]>> = { lauf: ["einem Lauf", "Läufen"], rad: ["einer Radfahrt", "Radfahrten"] };
export function vo2From({ source, count }: Vo2): string {
  const many = MANY[source];
  return many ? `aus ${count === 1 ? many[0] : `${count} ${many[1]}`}` : { profil: "aus deinem Profil", strap: "vom Strap", puls: "grob aus Höchst- und Ruhepuls", lauf: "", rad: "" }[source];
}
