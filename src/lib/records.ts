import type { Item } from "./activities";
import { climb, GAP, meters } from "./geo";
import type { Day } from "./metrics";
import type { DayKey, TrackPoint } from "./model";
import { sportOf } from "./sports";

export type RecordKind = "tempo" | "strecke" | "aufstieg" | "dauer" | "belastung";
/** `value`: Sekunden je Kilometer, Meter, Höhenmeter, Sekunden oder Belastung. */
export type Best = { kind: RecordKind; value: number; id: string; day: DayKey };
export type SportRecords = { sport: string; count: number; meters: number; best: Best[] };

/** Die schnellsten 1.000 m am Stück in Sekunden, egal wo sie beginnen. Pausen und Funklöcher trennen. */
export function fastestKm(track: TrackPoint[], pauses: [number, number][], maxSpeed: number): number | null {
  let best = Infinity, dist = [0], time = [0], from = 0;
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i], dt = b[0] - a[0], d = meters(a, b);
    if (dt <= 0) continue;
    // Ein Sprung im GPS oder eine Pause: neu beginnen.
    if (dt > GAP || d / dt > maxSpeed * 1.2 || pauses.some(([s, e]) => s < b[0] && e > a[0])) { dist = [0]; time = [0]; from = 0; continue; }
    dist.push(dist.at(-1)! + d); time.push(time.at(-1)! + dt);
    const end = dist.at(-1)! - 1000;
    if (end < 0) continue;
    while (dist[from + 1] <= end) from++;
    const start = time[from] + ((end - dist[from]) / (dist[from + 1] - dist[from])) * (time[from + 1] - time[from]);
    best = Math.min(best, time.at(-1)! - start);
  }
  return best < 1000 / maxSpeed ? null : Number.isFinite(best) ? best : null;
}

/** Ein Track ändert sich nicht, sein schnellster Kilometer auch nicht. */
const known = new WeakMap<TrackPoint[], { fast: number | null; up: number | null }>();
function trackOf({ workout: w }: Item) {
  let t = known.get(w.track);
  if (!t) known.set(w.track, (t = w.track.length > 1 ? { fast: fastestKm(w.track, w.fit?.pauses ?? w.pauses, sportOf(w.sport).maxSpeed), up: climb(w.track) } : { fast: null, up: null }));
  return t;
}

/** Höhenmeter einer Aktivität, aus der Datei des Radcomputers oder aus dem GPS. */
export const climbOf = (i: Item) => (i.workout.fit ? i.workout.fit.ascent : sportOf(i.workout.sport).gps ? trackOf(i).up : null);
const SPORTS_FIRST = ["run", "bike", "hike", "walk"];
/** Bestwerte je Sportart. Wer nichts misst, bekommt kein leeres Abzeichen. */
export function recordsOf(items: Item[]): SportRecords[] {
  const groups = new Map<string, Item[]>();
  for (const i of items) groups.set(i.workout.sport, [...(groups.get(i.workout.sport) ?? []), i]);
  return [...groups].map(([id, list]) => {
    const sport = sportOf(id), best: Best[] = [];
    const add = (kind: RecordKind, of: (i: Item) => number | null | undefined, less = false) => {
      let top: Best | null = null;
      for (const i of list) { const v = of(i); if (v && Number.isFinite(v) && (!top || (less ? v < top.value : v > top.value))) top = { kind, value: v, id: i.workout.id, day: i.day }; }
      if (top) best.push(top);
    };
    // Ohne Strecke auf der Karte zählt der Schnitt. Mindestens ein Kilometer war so schnell.
    if (sport.speed) add("tempo", (i) => { const w = i.workout, mean = w.distance && w.distance >= 1000 && i.stats.moving > 0 ? (i.stats.moving / w.distance) * 1000 : null, all = [sport.gps ? trackOf(i).fast : null, mean !== null && sport.maxSpeed && mean < 1000 / sport.maxSpeed ? null : mean].filter((v) => v !== null); return all.length ? Math.min(...all) : null; }, true);
    add("strecke", (i) => i.workout.distance);
    if (sport.gps) add("aufstieg", climbOf);
    add("dauer", (i) => i.stats.active);
    if (best.length < 4) add("belastung", (i) => i.stats.strain);
    return { sport: id, count: list.length, meters: list.reduce((n, i) => n + (i.workout.distance ?? 0), 0), best };
  }).sort((a, b) => rank(a.sport) - rank(b.sport) || b.count - a.count);
}
const rank = (id: string) => { const at = SPORTS_FIRST.indexOf(id); return at < 0 ? SPORTS_FIRST.length + Number(id === "other") : at; };

/** Die höchste Belastung eines Tages und an wie vielen Tagen diese volle Zahl erreicht wurde. */
export function topStrain(days: Iterable<Day>): { value: number; day: DayKey; level: number; times: number; of: number } | null {
  let top: { value: number; day: DayKey } | null = null;
  const all: number[] = [];
  for (const d of days) if (d.strain !== null) { all.push(d.strain); if (!top || d.strain > top.value) top = { value: d.strain, day: d.key }; }
  if (!top) return null;
  // Gerundet wie in der Anzeige, sonst zählte 18,96 als 18, obwohl 19,0 dasteht.
  const whole = (v: number) => Math.floor(Math.round(v * 10) / 10), level = whole(top.value);
  return { ...top, level, times: all.filter((v) => whole(v) >= level).length, of: all.length };
}
