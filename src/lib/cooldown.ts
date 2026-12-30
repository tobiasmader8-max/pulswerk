import { median } from "./metrics";
import type { Minutes, Workout } from "./model";

/** Pulserholung nach einer Aktivität. Zeiten in Sekunden ab `end`. */
export type Cooldown = {
  /** Ab hier zählt die Erholung, und ob das der letzte Tritt war statt des Endes der Aktivität. */
  end: number; pedal: boolean;
  /** Puls am Ende. */
  from: number;
  /** Abfall nach einer und zwei Minuten in Schlägen, negativ, wenn der Puls stieg. Das übliche Maß, weil danach zählt, ob man geht oder sitzt. */
  drop: [number | null, number | null];
  /** Es gab nur Minutenwerte, der Abfall ist zwischen ihnen geschätzt. */
  rough: boolean;
  /** Der halbe Weg zurück zum Ruhepuls und wann er erreicht war. Null, wenn nicht in den ersten zehn Minuten. */
  half: { bpm: number; seconds: number | null };
  points: [time: number, bpm: number][];
};
/** Danach misst der Puls den Alltag und nicht mehr die Erholung. */
const LONGEST = 600, HOLD = 60;
/** Unter diesem Anteil des Bereichs zwischen Ruhe- und Höchstpuls gibt es am Ende nichts zu erholen. */
const LOW = 0.3;

/** Auf dem Rad beginnt die Erholung mit dem letzten Tritt. Beendet wird die Aktivität oft früher oder später. */
const effortEnd = (w: Workout) => (w.ride ?? []).findLast(([, watt, , cadence]) => (watt ?? 0) >= 20 || (cadence ?? 0) > 0)?.[0] ?? w.end;

/** `next` ist der Beginn der nächsten Aktivität. War der Puls am Ende schon niedrig, gibt es nichts zu erholen. */
export function cooldown(w: Workout, minutes: Minutes, rest: number, max: number, next = Infinity): Cooldown | null {
  const end = effortEnd(w);
  const fine = [...w.hr, ...(w.after ?? [])].sort((a, b) => a[0] - b[0]), until = Math.min(end + LONGEST, next);
  const around = (t: number, wide: number) => { const v = fine.filter((p) => Math.abs(p[0] - t) <= wide).map((p) => p[1]); return v.length ? median(v) : null; };
  const last = fine.filter((p) => p[0] <= end && p[0] >= end - 30).map((p) => p[1]), from = last.length ? median(last) : minutes.hr(end - 60) ?? minutes.hr(end - 120);
  if (from === null || from <= rest + LOW * (max - rest)) return null;
  const target = rest + (from - rest) / 2;
  // Erst die Sekundenwerte, danach die Minutenwerte des Straps.
  const points = fine.filter((p) => p[0] > end && p[0] <= until), begin = points.at(-1)?.[0] ?? end;
  for (let t = Math.ceil((begin + 1) / 60) * 60; t <= until; t += 60) { const v = minutes.hr(t); if (v !== null) points.push([t, v]); }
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
  const rough = points[0][0] > end + 30;
  /** Ohne Sekundenwerte liegt der Puls auf der Geraden zwischen den Minutenwerten davor und danach. */
  const between = (t: number) => { const k = points.findIndex((p) => p[0] >= t); if (k < 0) return null; const [t1, v1] = points[k], [t0, v0] = k ? points[k - 1] : [end, from]; return v0 + ((v1 - v0) * (t - t0)) / Math.max(1, t1 - t0); };
  const drop = (s: number) => { const v = (rough ? null : around(end + s, 5)) ?? between(end + s); return v === null ? null : Math.round(from - v); }, drops: Cooldown["drop"] = [drop(60), drop(120)];
  if (drops[0] === null) return null;
  return { end, pedal: end !== w.end, from: Math.round(from), drop: drops, rough, half: { bpm: Math.round(target), seconds: i < 0 ? null : Math.round(points[i][0] - end) }, points };
}
/** „−32“ oder „+3“. */
export const fallText = (drop: number) => (drop > 0 ? `−${drop}` : drop < 0 ? `+${-drop}` : "0");
