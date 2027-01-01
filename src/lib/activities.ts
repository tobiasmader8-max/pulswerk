import { weekOf, type Day } from "./metrics";
import { dayStart, shiftDay, type DayKey } from "./model";
import { nameOf } from "./sports";

export type Item = Day["workouts"][number] & { day: DayKey };
/** `span` in Tagen bis heute, null heißt alles. `sport` ist der angezeigte Name, damit auch die Sportarten des Straps einzeln wählbar sind. */
export type Filter = { sport: string | null; span: 7 | 30 | 90 | null; route: boolean };
export const NO_FILTER: Filter = { sport: null, span: null, route: false };

/** Die zuletzt gemachten Sportarten, jede einmal. */
export const recentSports = (days: Map<DayKey, Day>, count = 3) => [...new Set(itemsOf(days).map((i) => i.workout.sport))].filter((s) => s !== "other").slice(0, count);
/** Alle Aktivitäten, neueste zuerst. */
export const itemsOf = (days: Map<DayKey, Day>): Item[] => [...days.values()].flatMap((d) => d.workouts.map((w) => ({ ...w, day: d.key }))).sort((a, b) => b.workout.start - a.workout.start);

export const applyFilter = (items: Item[], f: Filter, today: DayKey) => items.filter((i) => (f.sport === null || nameOf(i.workout) === f.sport) && (!f.route || i.workout.track.length > 1) && (f.span === null || i.day > shiftDay(today, -f.span)));

/** Sportarten mit Anzahl, häufigste zuerst. Sportarten ohne Treffer bleiben mit 0 stehen, damit die Auswahl nicht springt. */
export function sportsOf(all: Item[], shown: Item[]) {
  const count = new Map(all.map((i) => [nameOf(i.workout), { all: 0, shown: 0, sport: i.workout.sport }]));
  for (const i of all) count.get(nameOf(i.workout))!.all++;
  for (const i of shown) count.get(nameOf(i.workout))!.shown++;
  return [...count].map(([name, c]) => ({ name, ...c })).sort((a, b) => b.all - a.all || a.name.localeCompare(b.name, "de"));
}

export function totals(items: Item[]) {
  const strains = items.flatMap((i) => i.stats.strain ?? []);
  return {
    count: items.length, minutes: items.reduce((n, i) => n + i.stats.active / 60, 0), meters: items.reduce((n, i) => n + (i.workout.distance ?? 0), 0),
    strain: strains.length ? strains.reduce((a, b) => a + b, 0) / strains.length : null,
  };
}

/** Was der Strap nebenbei erkannt hat und nicht als Training zählt, neueste zuerst. */
export const smallOf = (days: Map<DayKey, Day>): Item[] => [...days.values()].flatMap((d) => d.small.map((w) => ({ ...w, day: d.key }))).sort((a, b) => b.workout.start - a.workout.start);
/** Nach Wochen, Montag bis Sonntag, neueste zuerst. */
export function byWeek<T extends { day: DayKey }>(items: T[]): { week: DayKey; items: T[] }[] {
  const out: { week: DayKey; items: T[] }[] = [];
  for (const i of items) {
    const week = weekOf(i.day)[0];
    if (out.at(-1)?.week === week) out.at(-1)!.items.push(i); else out.push({ week, items: [i] });
  }
  return out;
}

export type Slot = { key: string; kind: "tag" | "woche" | "monat"; minutes: number; count: number };
/** Trainingszeit je Tag, Woche oder Monat, passend zum Zeitraum. Leere Abschnitte zählen mit. */
export function slots(items: Item[], span: Filter["span"], today: DayKey): Slot[] {
  const first = items.at(-1)?.day ?? today, weeks = Math.round((dayStart(weekOf(today)[0]) - dayStart(weekOf(first)[0])) / 604800) + 1;
  const kind = span === 7 || span === 30 ? "tag" : span === null && weeks > 26 ? "monat" : "woche", keyOf = (d: DayKey) => (kind === "tag" ? d : kind === "woche" ? weekOf(d)[0] : d.slice(0, 7));
  const keys: string[] = [];
  for (let d = span === null ? (weeks < 6 ? shiftDay(today, -35) : first) : shiftDay(today, 1 - span); d <= today; d = shiftDay(d, 1)) if (keys.at(-1) !== keyOf(d)) keys.push(keyOf(d));
  return keys.map((key) => { const inside = items.filter((i) => keyOf(i.day) === key); return { key, kind, count: inside.length, minutes: inside.reduce((n, i) => n + i.stats.active / 60, 0) }; });
}
