import { local } from "./zone";
import type { Day } from "./metrics";
import type { Data } from "./model";

export type StepDay = {
  /** Schritte je Stunde des Tages. */ hours: number[]; /** Minuten in Bewegung und davon zügig. */ moving: number; brisk: number;
  /** Längste Zeit ohne Bewegung, während du wach warst und den Strap trugst. */ still: { minutes: number; from: number } | null;
};
/** Ab so vielen Schritten je Minute zählt eine Minute als Bewegung, ab der zweiten Zahl als zügiges Gehen. */
const MOVING = 60, BRISK = 100;

export function stepDay(day: Day, { minutes, nights }: Data): StepDay {
  const hours = new Array<number>(24).fill(0), asleep = nights.filter((n) => n.end > day.start && n.start < day.end);
  let moving = 0, brisk = 0, from = 0, run = 0, still: StepDay["still"] = null;
  for (let t = day.start; t < day.end; t += 60) {
    const s = minutes.steps(t);
    hours[local(t).getHours()] += s;
    if (s >= MOVING) moving++;
    if (s >= BRISK) brisk++;
    // Ein paar Schritte in der Wohnung unterbrechen das Sitzen noch nicht.
    if (s >= 20 || minutes.hr(t) === null || asleep.some((n) => t >= n.start && t < n.end)) { run = 0; continue; }
    if (!run++) from = t;
    if (run > (still?.minutes ?? 0)) still = { minutes: run, from };
  }
  return { hours, moving, brisk, still: still && still.minutes >= 20 ? still : null };
}
/** Schritte vom Tagesbeginn bis zur selben Uhrzeit. */
export function stepsUntil(day: Day, data: Data, seconds: number) {
  let n = 0;
  for (let t = day.start; t < Math.min(day.end, day.start + seconds); t += 60) n += data.minutes.steps(t);
  return n;
}
/** Erholung am Morgen danach, nach Schrittzahl gruppiert. Gruppen unter drei Tagen fehlen. */
export function recoveryBySteps(list: { steps: number; next: number }[]) {
  const edges = [0, 5000, 8000, 10000, 12000, Infinity];
  return edges.slice(0, -1).flatMap((lo, i) => { const v = list.filter((x) => x.steps >= lo && x.steps < edges[i + 1]); return v.length < 3 ? [] : [{ from: lo, to: edges[i + 1], days: v.length, recovery: v.reduce((a, b) => a + b.next, 0) / v.length }]; });
}
