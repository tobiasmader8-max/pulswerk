import { clock, num, span } from "./format";
import { median, stressOf, type Day } from "./metrics";
import { shiftDay, type Data, type DayKey, type Journal } from "./model";
import { sportOf } from "./sports";

/** Kennung und Text im Tagebuch. */
export const HABITS: [string, string][] = [["alkohol", "Alkohol getrunken"], ["koffein", "Koffein nach 16 Uhr"], ["essen", "Spät gegessen"], ["bildschirm", "Bildschirm im Bett"], ["stress", "Stressiger Tag"], ["krank", "Krank gefühlt"], ["gedehnt", "Gedehnt oder meditiert"], ["lesen", "Vor dem Schlafen gelesen"]];
export const habitName = (id: string) => HABITS.find((h) => h[0] === id)?.[1] ?? id;

/** So viele Tage mit und ohne braucht es, bevor ein Unterschied etwas aussagt. */
export const HABIT_DAYS = 5;
const SPAN = 90;
type Pick = (d: Day) => number | null | undefined;
const PICKS = { recovery: (d) => d.recovery?.score, hrv: (d) => d.sleep?.hrv, rhr: (d) => d.sleep?.rhr, asleep: (d) => d.sleep?.asleep } satisfies Record<string, Pick>;
export type Effect = {
  id: string; name: string; /** Tage mit und ohne, denen ein Erholungswert folgt. */ yes: number; no: number;
  /** Unterschied am Morgen danach, mit minus ohne. Null, solange es zu wenige Tage sind. */
  diff: Record<keyof typeof PICKS, number | null> | null;
  /** Erholung im Schnitt, mit und ohne. */
  mean: readonly [number, number] | null;
  /** Der Unterschied ist größer als das übliche Auf und Ab. */
  clear: boolean;
  /** Traf am Tag vor `until` zu. */
  applied: boolean;
};
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const variance = (v: number[]) => { const m = mean(v); return v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1); };

/** `a` und `b` sind die Tage, deren Morgen verglichen wird: danach mit und danach ohne. */
function compare(id: string, name: string, a: Day[], b: Day[], applied: boolean): Effect {
  const out = { id, name, applied, yes: a.length, no: b.length };
  if (a.length < HABIT_DAYS || b.length < HABIT_DAYS) return { ...out, diff: null, mean: null, clear: false };
  const values = (list: Day[], f: Pick) => list.flatMap((d) => f(d) ?? []);
  const diff = Object.fromEntries(Object.entries(PICKS).map(([k, f]) => { const x = values(a, f), y = values(b, f); return [k, x.length && y.length ? mean(x) - mean(y) : null]; })) as NonNullable<Effect["diff"]>;
  const x = values(a, PICKS.recovery), y = values(b, PICKS.recovery), noise = Math.sqrt(variance(x) / x.length + variance(y) / y.length);
  // Bei so vielen Vergleichen zugleich wäre das übliche Zweifache der Streuung zu oft Zufall.
  return { ...out, diff, mean: [mean(x), mean(y)], clear: Math.abs(diff.recovery!) >= 3 && Math.abs(diff.recovery!) > 2.5 * noise };
}
const order = (p: Effect, q: Effect) => Number(!!q.diff) - Number(!!p.diff) || Number(q.clear) - Number(p.clear) || Math.abs(q.diff?.recovery ?? 0) - Math.abs(p.diff?.recovery ?? 0) || q.yes - p.yes;

/** Vergleicht die Erholung nach Tagen mit und ohne eine Gewohnheit. Ein Eintrag gilt für die Nacht danach. */
export function effects(days: Map<DayKey, Day>, journal: Journal, until: DayKey): Effect[] {
  const since = shiftDay(until, -SPAN), pairs = Object.entries(journal).flatMap(([k, tags]) => {
    if (k < since || k >= until) return [];
    const next = days.get(shiftDay(k, 1));
    return next?.recovery?.score != null ? [{ tags, next }] : [];
  });
  return HABITS.map(([id, name]) => compare(id, name, pairs.filter((p) => p.tags.includes(id)).map((p) => p.next), pairs.filter((p) => !p.tags.includes(id)).map((p) => p.next), !!journal[shiftDay(until, -1)]?.includes(id))).sort(order);
}

const minutesOf = (t: number) => { const d = new Date(t * 1000); return (d.getHours() * 60 + d.getMinutes() + 720) % 1440; }; // ab Mittag, damit Mitternacht nicht trennt
type Pair = { day: Day; next: Day };
/** Was der Strap selbst gemessen hat, verglichen mit der Erholung am Morgen danach. Von mehreren Grenzen gilt die erste, für die es auf beiden Seiten genug Tage gibt. */
export function influences(days: Map<DayKey, Day>, data: Data, until: DayKey): Effect[] {
  const pairs: Pair[] = [];
  // Ohne den laufenden Tag und nur Tage, an denen der Strap überwiegend getragen wurde.
  for (let k = shiftDay(until, -SPAN); k < until; k = shiftDay(k, 1)) {
    const day = days.get(k), next = days.get(shiftDay(k, 1));
    if (day && next?.recovery?.score != null && (day.seen >= 480 || day.workouts.length)) pairs.push({ day, next });
  }
  const last = pairs.find((p) => p.next.key === until);
  const split = (id: string, name: string, test: (p: Pair) => boolean | null) => {
    const known = pairs.map((p) => [p.next, test(p)] as const).filter((x) => x[1] !== null);
    return compare(id, name, known.filter((x) => x[1]).map((x) => x[0]), known.filter((x) => !x[1]).map((x) => x[0]), !!last && test(last) === true);
  };
  const limit = (id: string, name: (v: number) => string, limits: number[], pick: (p: Pair) => number | null, below = false) => {
    const values = pairs.map(pick), at = limits.find((l) => { const n = values.filter((v) => v !== null && (below ? v < l : v >= l)).length, all = values.filter((v) => v !== null).length; return n >= HABIT_DAYS && all - n >= HABIT_DAYS; }) ?? limits[0];
    return split(id, name(at), (p) => { const v = pick(p); return v === null ? null : below ? v < at : v >= at; });
  };
  const beds = pairs.flatMap((p) => (p.next.sleep ? minutesOf(p.next.sleep.night.start) : [])), late = beds.length ? median(beds) + 45 : 0, bed = (late + 720) % 1440;
  const stress = new Map(pairs.map((p) => { const s = stressOf(p.day, data); return [p.day.key, s.total >= 300 ? s.average : null]; }));
  const list = [
    limit("schritte", (v) => `Ab ${num(v)} Schritten`, [10000, 8000, 12000, 6000, 15000, 5000], (p) => p.day.steps),
    limit("hart", (v) => `Ab ${v} Minuten mit hohem Puls (Zone 4 und 5)`, [20, 10, 5, 30, 45], (p) => p.day.zones[4] + p.day.zones[5]),
    limit("belastung", (v) => `Belastung ab ${v}`, [14, 12, 10, 16, 8], (p) => p.day.strain),
    limit("stress", (v) => `Stress im Schnitt ab ${num(v, 1)}`, [1.5, 1.2, 1, 1.8, 0.8], (p) => stress.get(p.day.key) ?? null),
    split("spaet", "Training in den drei Stunden vor dem Schlaf", (p) => (p.next.sleep ? p.day.workouts.some(({ workout: w }) => p.next.sleep!.night.start - w.end < 3 * 3600 && w.end <= p.next.sleep!.night.start + 600) : null)),
    split("ruhetag", "Tag ohne Aktivität", (p) => !p.day.workouts.length),
    ...["strength", "climb", "run", "bike", "spin"].map((s) => split(`sport-${s}`, sportOf(s).name, (p) => p.day.workouts.some((w) => w.workout.sport === s))).filter((e) => e.diff),
    split("bett", `Nach ${clock(new Date(2026, 0, 1, Math.floor(bed / 60), Math.round(bed % 60)).getTime() / 1000)} Uhr eingeschlafen`, (p) => (p.next.sleep ? minutesOf(p.next.sleep.night.start) > late : null)),
    limit("kurz", (v) => `Weniger als ${span(v)} geschlafen`, [420, 390, 450, 360, 480], (p) => p.next.sleep?.asleep ?? null, true),
  ];
  return list.sort(order);
}
/** Messwerte und Tagebuch zusammen, das Deutlichste zuerst. */
export const allEffects = (days: Map<DayKey, Day>, data: Data, until: DayKey) => [...influences(days, data, until), ...effects(days, data.journal, until)].sort(order);
