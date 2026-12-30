import { clock, dayName } from "./format";
import { bandOf, type Day, type WorkoutStats } from "./metrics";
import { dayKey, dayStart, type DayKey, type Workout } from "./model";

/**
 * Wann der Körper die nächste harte Einheit verträgt. Eine eigene, vorsichtige Schätzung nach üblichen Trainingsregeln:
 * leichte Einheiten brauchen keine Pause, harte ein bis drei Tage. Kein medizinischer Rat.
 */
const CURVE: [strain: number, hours: number][] = [[7, 0], [8, 10], [10, 18], [12, 26], [14, 36], [16, 46], [18, 56], [21, 72]];
/** Klettern nach eingetragener Anstrengung. Griffkraft und Sehnen erholen sich langsamer, als der Puls vermuten lässt. */
const CLIMB = [12, 24, 36, 48];
const LONGEST = 96, WINDOW = 5 * 86400;

/** Minuten in Zone 4 und 5. Kurz und sehr hart ergibt wenig Belastung, braucht aber trotzdem Pause. */
const HARD: [minutes: number, hours: number][] = [[4, 0], [10, 14], [20, 24], [40, 38], [60, 48]];
function along(curve: [number, number][], x: number) {
  const i = curve.findIndex(([at]) => x <= at);
  if (i <= 0) return i ? curve.at(-1)![1] : curve[0][1];
  const [a, from] = curve[i - 1], [b, to] = curve[i];
  return from + ((x - a) / (b - a)) * (to - from);
}
function byPulse({ strain, hard }: WorkoutStats) {
  if (strain === null) return 0;
  const hours = along(CURVE, strain);
  // Dieselbe Belastung ohne harte Zonen ist nach kürzerer Zeit verkraftet.
  return hours * (0.75 + 0.35 * Math.min(1, (hard ?? 0.5) * 1.5));
}
function byMuscles(w: Workout, s: WorkoutStats) {
  const share = Math.min(1, s.active / 2700);
  if (w.sport === "climb") return CLIMB[(w.effort ?? 2) - 1] * share;
  if (w.sport === "strength") return (s.muscle ? 24 + Math.min(24, s.muscle.load / 3) : 36) * share;
  return 0;
}
/** Stunden Pause nach dieser Einheit allein. `score` ist die Erholung an einem Morgen danach. */
export function restHours(w: Workout, s: WorkoutStats, score: number | null = null) {
  const hours = Math.max(byPulse(s), along(HARD, s.zones[4] + s.zones[5]), byMuscles(w, s)) * (score === null ? 1 : { gut: 0.85, mittel: 1, niedrig: 1.25 }[bandOf(score)]);
  return hours < 6 ? 0 : hours;
}

export type Rest = { /** Stunden ab dem Ende der Einheit, 0 heißt: keine Pause nötig. */ hours: number; ready: number; end: number };
/** Nachts trainiert niemand: Was zwischen 22 und 7 Uhr fertig würde, gilt ab 7 Uhr. Sonst auf die volle Stunde. */
function awake(t: number) {
  const full = Math.ceil(t / 3600) * 3600, h = new Date(full * 1000).getHours(), key = dayKey(full);
  return h >= 7 && h < 22 ? full : dayStart(key, h >= 22 ? 1 : 0) + 7 * 3600;
}
/** Pause nach allen Einheiten der letzten Tage. Ist die Pause davor noch nicht vorbei, zählt die Hälfte des Rests dazu. */
export function restAfter(days: Map<DayKey, Day>): Rest | null {
  const list = [...days.values()].flatMap((d) => d.workouts).sort((a, b) => a.workout.end - b.workout.end), last = list.at(-1)?.workout;
  if (!last) return null;
  const scores = [...days.values()].flatMap((d) => (d.sleep && d.recovery?.score != null ? [{ end: d.sleep.night.end, score: d.recovery.score }] : []));
  let ready = 0;
  for (const { workout: w, stats: s } of list) {
    if (w.end < last.end - WINDOW) continue;
    // Nur der erste Morgen danach. Spätere hängen schon an anderem.
    const night = scores.find((n) => n.end > w.end && n.end < w.end + 36 * 3600), hours = restHours(w, s, night?.score ?? null);
    if (hours) ready = Math.max(ready, Math.min(w.end + LONGEST * 3600, w.end + hours * 3600 + Math.max(0, ready - w.end) / 2));
  }
  if (ready <= last.end) return { hours: 0, ready: last.end, end: last.end };
  ready = awake(ready);
  return { hours: Math.round((ready - last.end) / 3600), ready, end: last.end };
}
/** Zeit bis dahin, aufgerundet, damit es nie zu früh ist: „40 Minuten“, „14 Stunden“. */
export function waitText(ready: number, now: number) {
  const min = Math.ceil((ready - now) / 60), h = Math.ceil(min / 60);
  return min < 60 ? `${min} ${min === 1 ? "Minute" : "Minuten"}` : `${h} ${h === 1 ? "Stunde" : "Stunden"}`;
}
/** „heute ab 18:00 Uhr“, „morgen ab 7:00 Uhr“, „Fr., 1. Januar ab 7:00 Uhr“. */
export function readyText(ready: number, now: number) {
  const key = dayKey(ready), name = key === dayKey(now) ? "heute" : key === dayKey(dayStart(dayKey(now), 1) + 43200) ? "morgen" : dayName(key, now);
  return `${name} ab ${clock(ready).replace(/^0/, "")} Uhr`;
}
