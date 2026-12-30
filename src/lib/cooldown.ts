import { median } from "./metrics";
import type { Minutes, Workout } from "./model";

/** Pulserholung nach einer Aktivität. Zeiten in Sekunden ab `end`. */
export type Cooldown = {
  /** Ab hier zählt die Erholung, und ob das der letzte Tritt war statt des Endes der Aktivität. */
  end: number; pedal: boolean;
  /** Puls am Ende und die Grenze, unter der er als erholt gilt. */
  from: number; target: number;
  /** Bis er im Schnitt einer Minute unter der Grenze lag. Null, wenn das nicht mehr gemessen wurde. */
  seconds: number | null;
  /** So lange liegen Messungen vor. */
  seen: number;
  /** Abfall nach einer und zwei Minuten, nur aus sekündlicher Messung. */
  drop: [number | null, number | null];
  points: [time: number, bpm: number][];
};
const LONGEST = 3 * 3600, HOLD = 60;
/** Erholt heißt: höchstens 30 % des Bereichs zwischen Ruhe- und Höchstpuls. */
const SHARE = 0.3;

/** Auf dem Rad beginnt die Erholung mit dem letzten Tritt. Beendet wird die Aktivität oft früher oder später. */
const effortEnd = (w: Workout) => (w.ride ?? []).findLast(([, watt, , cadence]) => (watt ?? 0) >= 20 || (cadence ?? 0) > 0)?.[0] ?? w.end;

/** `next` ist der Beginn der nächsten Aktivität. War der Puls am Ende schon niedrig, gibt es nichts zu erholen. */
export function cooldown(w: Workout, minutes: Minutes, rest: number, max: number, next = Infinity): Cooldown | null {
  const end = effortEnd(w);
  const fine = [...w.hr, ...(w.after ?? [])].sort((a, b) => a[0] - b[0]), until = Math.min(end + LONGEST, next), target = rest + SHARE * (max - rest);
  const around = (t: number, wide: number) => { const v = fine.filter((p) => Math.abs(p[0] - t) <= wide).map((p) => p[1]); return v.length ? median(v) : null; };
  const last = fine.filter((p) => p[0] <= end && p[0] >= end - 30).map((p) => p[1]), from = last.length ? median(last) : minutes.hr(end - 60) ?? minutes.hr(end - 120);
  if (from === null || from <= target) return null;
  // Erst die Sekundenwerte, danach die Minutenwerte des Straps.
  const points = fine.filter((p) => p[0] > end && p[0] < until), begin = points.at(-1)?.[0] ?? end;
  for (let t = Math.ceil((begin + 1) / 60) * 60; t < until; t += 60) { const v = minutes.hr(t); if (v !== null) points.push([t, v]); }
  // Nach einer langen Lücke ist nicht mehr zu sagen, wann es so weit war.
  let count = 0;
  for (let before = end; count < points.length && points[count][0] - before <= 180; count++) before = points[count][0];
  points.length = count;
  if (!points.length) return null;
  // Der Schnitt einer Minute zählt, damit ein einzelner Ausreißer nicht alles zurücksetzt.
  const i = points.findIndex(([t, v], k) => {
    if (v > target) return false;
    let sum = 0;
    for (let j = k; j < points.length; j++) { sum += points[j][1]; if (points[j][0] >= t + HOLD) return sum / (j - k + 1) <= target; }
    return false;
  });
  const drop = (s: number) => { const v = points[0][0] <= end + 30 ? around(end + s, 5) : null; return v === null ? null : Math.round(from - v); };
  return { end, pedal: end !== w.end, from: Math.round(from), target, seconds: i < 0 ? null : Math.round(points[i][0] - end), seen: Math.round(points.at(-1)![0] - end), drop: [drop(60), drop(120)], points };
}
