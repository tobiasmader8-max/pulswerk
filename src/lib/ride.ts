import type { RideSample, Workout } from "./model";

/** Länger galt der letzte Wert nicht, dann war die Verbindung weg. */
const HOLD = 5;
export type RideStats = { average: number | null; peak: number | null; cadence: number | null; meters: number; kcal: number | null; /** Watt je Minute. */ watts: (number | null)[] };

/** Wie lange der Wert zählt: bis zum nächsten, ohne Pausen. */
function* spans(ride: RideSample[], pauses: [number, number][], end = Infinity): Generator<[RideSample, number]> {
  for (let i = 0; i < ride.length; i++) {
    const from = ride[i][0], to = Math.min(end, ride[i + 1]?.[0] ?? from + 1), long = to - from;
    if (long <= 0 || pauses.some(([a, b]) => from >= a && from < b)) continue;
    yield [ride[i], Math.min(long, HOLD)];
  }
}
export function rideMeters(ride: RideSample[], pauses: [number, number][], end?: number): number {
  let m = 0;
  for (const [s, t] of spans(ride, pauses, end)) m += (s[2] ?? 0) * t;
  return m;
}
export function rideStats(w: Pick<Workout, "ride" | "pauses" | "start" | "end">): RideStats | null {
  if (!w.ride?.length) return null;
  const minutes = Math.max(1, Math.ceil((w.end - w.start) / 60)), sum = new Array<number>(minutes).fill(0), time = new Array<number>(minutes).fill(0);
  let joule = 0, ridden = 0, turns = 0, pedalled = 0, peak: number | null = null;
  for (const [[at, watt, , cadence], t] of spans(w.ride, w.pauses, w.end)) {
    if (cadence) { turns += cadence * t; pedalled += t; }
    if (watt === null) continue;
    joule += watt * t; ridden += t;
    peak = Math.max(peak ?? 0, watt);
    const i = Math.floor((at - w.start) / 60);
    if (i >= 0 && i < minutes) { sum[i] += watt * t; time[i] += t; }
  }
  return {
    average: ridden ? Math.round(joule / ridden) : null, peak, cadence: pedalled ? Math.round(turns / pedalled) : null, meters: rideMeters(w.ride, w.pauses, w.end),
    // Der Körper setzt etwa 24 % der Energie in Tretleistung um.
    kcal: ridden ? Math.round(joule / 4184 / 0.24) : null, watts: sum.map((s, i) => (time[i] ? s / time[i] : null)),
  };
}
type Fit = NonNullable<Workout["fit"]>;
export const validFit = (f: Fit) => !!f && [f.start, f.end, f.active].every(Number.isFinite) && Array.isArray(f.pauses) && Array.isArray(f.before?.track) && (f.before.ride === undefined || validRide(f.before.ride)) && (f.before.hr === undefined || Array.isArray(f.before.hr));
export const validRide = (r: unknown): r is RideSample[] => Array.isArray(r) && r.every((s) => Array.isArray(s) && s.length === 4 && Number.isFinite(s[0]) && s.slice(1).every((x) => x === null || (Number.isFinite(x) && x >= 0 && x < 5000)));
