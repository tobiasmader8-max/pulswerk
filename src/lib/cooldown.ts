import { median } from "./metrics";
import type { Minutes, Workout } from "./model";

/** Pulserholung nach einer Aktivität. Zeiten in Sekunden ab dem Ende. */
export type Cooldown = {
  /** Puls am Ende und die Grenze, unter der er als erholt gilt. */
  from: number; target: number;
  /** Bis er eine Minute lang unter der Grenze blieb. Null, wenn das nicht mehr gemessen wurde. */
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

/** `next` ist der Beginn der nächsten Aktivität. War der Puls am Ende schon niedrig, gibt es nichts zu erholen. */
export function cooldown(w: Workout, minutes: Minutes, rest: number, max: number, next = Infinity): Cooldown | null {
  const fine = [...w.hr, ...(w.after ?? [])].sort((a, b) => a[0] - b[0]), until = Math.min(w.end + LONGEST, next), target = Math.round(rest + SHARE * (max - rest));
  const around = (t: number, wide: number) => { const v = fine.filter((p) => Math.abs(p[0] - t) <= wide).map((p) => p[1]); return v.length ? median(v) : null; };
  const last = fine.filter((p) => p[0] <= w.end && p[0] >= w.end - 30).map((p) => p[1]), from = last.length ? median(last) : minutes.hr(w.end - 60) ?? minutes.hr(w.end - 120);
  if (from === null || from <= target) return null;
  // Erst die Sekundenwerte, danach die Minutenwerte des Straps.
  const points = fine.filter((p) => p[0] > w.end && p[0] < until), begin = points.at(-1)?.[0] ?? w.end;
  for (let t = Math.ceil((begin + 1) / 60) * 60; t < until; t += 60) { const v = minutes.hr(t); if (v !== null) points.push([t, v]); }
  // Nach einer langen Lücke ist nicht mehr zu sagen, wann es so weit war.
  let end = 0;
  for (let before = w.end; end < points.length && points[end][0] - before <= 180; end++) before = points[end][0];
  points.length = end;
  if (!points.length) return null;
  const i = points.findIndex(([t, v], k) => {
    if (v > target) return false;
    for (let j = k + 1; j < points.length; j++) { if (points[j][1] > target + 2) return false; if (points[j][0] >= t + HOLD) return true; }
    return false;
  });
  const drop = (s: number) => { const v = points[0][0] <= w.end + 30 && w.after?.length ? around(w.end + s, 5) : null; return v === null ? null : Math.round(from - v); };
  return { from: Math.round(from), target, seconds: i < 0 ? null : Math.round(points[i][0] - w.end), seen: Math.round(points.at(-1)![0] - w.end), drop: [drop(60), drop(120)], points };
}
