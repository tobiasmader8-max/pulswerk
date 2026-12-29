import { pausedSeconds } from "./geo";
import type { StrengthSet, Workout } from "./model";

/** Muskelbelastung aus eingetragenen Sätzen. Whoops Formel ist nicht öffentlich, das hier ist eine eigene Schätzung. */
export const GROUPS = ["Brust", "Rücken", "Schultern", "Arme", "Beine", "Rumpf"] as const;
export type Group = (typeof GROUPS)[number];
/** `size`: wie viel Muskelmasse arbeitet. `body`: Anteil des Körpergewichts, der mitbewegt wird. `works`: 1 für den Hauptmuskel, 0,5 für Helfer. */
export type Exercise = { id: string; name: string; size: number; body?: number; works: Partial<Record<Group, number>> };
export const EXERCISES: Exercise[] = [
  { id: "bench", name: "Bankdrücken", size: 1, works: { Brust: 1, Arme: 0.5, Schultern: 0.5 } },
  { id: "incline", name: "Schrägbankdrücken", size: 1, works: { Brust: 1, Schultern: 0.5, Arme: 0.5 } },
  { id: "chestpress", name: "Brustpresse", size: 0.9, works: { Brust: 1, Arme: 0.5 } },
  { id: "fly", name: "Fliegende", size: 0.6, works: { Brust: 1 } },
  { id: "pushup", name: "Liegestütze", size: 0.9, body: 0.64, works: { Brust: 1, Arme: 0.5, Rumpf: 0.5 } },
  { id: "dip", name: "Dips", size: 1, body: 1, works: { Brust: 1, Arme: 1 } },
  { id: "squat", name: "Kniebeugen", size: 1.4, works: { Beine: 1, Rumpf: 0.5 } },
  { id: "legpress", name: "Beinpresse", size: 1.2, works: { Beine: 1 } },
  { id: "lunge", name: "Ausfallschritte", size: 1.2, works: { Beine: 1 } },
  { id: "legext", name: "Beinstrecker", size: 0.7, works: { Beine: 1 } },
  { id: "legcurl", name: "Beinbeuger", size: 0.7, works: { Beine: 1 } },
  { id: "hipthrust", name: "Hüftheben", size: 1.1, works: { Beine: 1 } },
  { id: "calf", name: "Wadenheben", size: 0.5, works: { Beine: 0.5 } },
  { id: "deadlift", name: "Kreuzheben", size: 1.5, works: { Rücken: 1, Beine: 1, Rumpf: 0.5 } },
  { id: "rdl", name: "Rumänisches Kreuzheben", size: 1.2, works: { Beine: 1, Rücken: 0.5 } },
  { id: "pullup", name: "Klimmzüge", size: 1.1, body: 1, works: { Rücken: 1, Arme: 0.5 } },
  { id: "pulldown", name: "Latzug", size: 1, works: { Rücken: 1, Arme: 0.5 } },
  { id: "row", name: "Rudern mit Gewicht", size: 1, works: { Rücken: 1, Arme: 0.5 } },
  { id: "press", name: "Schulterdrücken", size: 0.9, works: { Schultern: 1, Arme: 0.5 } },
  { id: "lateral", name: "Seitheben", size: 0.5, works: { Schultern: 1 } },
  { id: "facepull", name: "Face Pulls", size: 0.5, works: { Schultern: 1, Rücken: 0.5 } },
  { id: "curl", name: "Bizepscurls", size: 0.5, works: { Arme: 1 } },
  { id: "triceps", name: "Trizepsdrücken", size: 0.5, works: { Arme: 1 } },
  { id: "crunch", name: "Crunches", size: 0.5, body: 0.35, works: { Rumpf: 1 } },
  { id: "legraise", name: "Beinheben", size: 0.6, body: 0.35, works: { Rumpf: 1 } },
];
const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
export const exerciseOf = (id: string) => BY_ID.get(id);
/** Zwischen 10 und 20 Sätzen je Woche und Muskelgruppe gelten als guter Reiz für Muskelaufbau. */
export const WEEKLY_SETS = [10, 20] as const;

const SOME_WEIGHT = 75, MEMORY = 90 * 86400;
/** Ein Satz bis ans Limit zählt bei einer großen Übung etwa so viel wie zwei Minuten im harten Pulsbereich. */
const SET_LOAD = 4;
export const validSet = (s: unknown): s is StrengthSet => {
  const x = s as StrengthSet;
  return !!x && typeof x.exercise === "string" && typeof x.weight === "number" && x.weight >= 0 && x.weight <= 1000 && Number.isInteger(x.reps) && x.reps >= 1 && x.reps <= 100;
};
const moved = (s: StrengthSet, e: Exercise, bodyWeight: number | null) => s.weight + (e.body ?? 0) * (bodyWeight ?? SOME_WEIGHT);
/** Geschätztes Gewicht für eine einzige Wiederholung nach Epley. */
const single = (kg: number, reps: number) => kg * (1 + reps / 30);

/** Klettern lässt sich schlecht in Sätzen zählen, darum fragt die App nach der Anstrengung. Je zehn Minuten gelten als ein Satz Zug- und Griffkraft. */
export const EFFORTS = ["Locker", "Mittel", "Hart", "Am Limit"] as const;
export const validEffort = (e: unknown): e is number => Number.isInteger(e) && (e as number) >= 1 && (e as number) <= EFFORTS.length;
const CLIMB: Partial<Record<Group, number>> = { Rücken: 1, Arme: 1, Schultern: 0.5, Rumpf: 0.5, Beine: 0.25 }, CLIMB_SIZE = 1.1;
function climbing(w: Workout): MuscleLoad | null {
  if (w.sport !== "climb" || !validEffort(w.effort)) return null;
  const effort = 0.4 + (w.effort - 1) * 0.2, sets = Math.min(24, (w.strap?.active ?? Math.max(0, w.end - w.start - pausedSeconds(w.start, w.end, w.pauses))) / 600);
  return { load: SET_LOAD * CLIMB_SIZE * sets * effort ** 2, volume: 0, sets: 0, groups: Object.fromEntries(GROUPS.map((g) => [g, sets * effort * (CLIMB[g] ?? 0)])) as Record<Group, number>, best: [] };
}

export type MuscleLoad = { load: number; volume: number; sets: number; groups: Record<Group, number>; /** Sätze je Übung mit bestem geschätztem Maximum. */ best: { exercise: string; kg: number }[] };
/** Wie nah ein Satz am Limit war, folgt aus dem Besten derselben Übung in den 90 Tagen davor, die Aktivität selbst eingeschlossen. */
export function muscleLoad(w: Workout, all: Workout[], bodyWeight: number | null): MuscleLoad | null {
  const known = (list: StrengthSet[] | undefined) => (list ?? []).flatMap((set) => { const e = exerciseOf(set.exercise); return e ? [{ set, e, kg: moved(set, e, bodyWeight) }] : []; });
  const own = known(w.sets);
  if (!own.length) return climbing(w);
  const best = new Map<string, number>(), top = new Map<string, number>();
  const note = (map: Map<string, number>, id: string, v: number) => map.set(id, Math.max(map.get(id) ?? 0, v));
  for (const x of all) if (x.start <= w.start && x.start > w.start - MEMORY) for (const { set, kg } of known(x.sets)) note(best, set.exercise, single(kg, set.reps));
  for (const { set, kg } of own) { note(best, set.exercise, single(kg, set.reps)); note(top, set.exercise, single(kg, set.reps)); }
  const groups = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<Group, number>;
  let load = 0, volume = 0;
  for (const { set, e, kg } of own) {
    const possible = kg > 0 ? 30 * (best.get(set.exercise)! / kg - 1) : 30, effort = Math.min(1, set.reps / Math.max(1, possible));
    load += SET_LOAD * e.size * effort ** 2;
    volume += kg * set.reps;
    for (const g of GROUPS) groups[g] += e.works[g] ?? 0;
  }
  return { load, volume: Math.round(volume), sets: own.length, groups, best: [...top].map(([exercise, kg]) => ({ exercise, kg })) };
}
