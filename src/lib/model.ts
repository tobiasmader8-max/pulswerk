import type { Night } from "../strap/history";

/** Lokaler Kalendertag als "2026-12-29". */
export type DayKey = string;
export const dayKey = (epoch: number): DayKey => {
  const d = new Date(epoch * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const dayStart = (key: DayKey, offset = 0) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d + offset).getTime() / 1000;
};
export const shiftDay = (key: DayKey, days: number) => dayKey(dayStart(key, days) + 43200);

export type SampleKind = "hrv" | "breath" | "spo2";
export type Sample = { kind: SampleKind; time: number; value: number };

/** Zeit in Sekunden, Breite, Länge, Höhe in Metern, Genauigkeit in Metern. */
export type TrackPoint = [time: number, lat: number, lon: number, alt: number | null, accuracy: number];
export type Workout = {
  id: string; sport: string; start: number; end: number;
  pauses: [number, number][];
  hr: [time: number, bpm: number][];
  track: TrackPoint[];
  distance: number | null;
};

/** Ein UTC-Tag Minutenwerte. So bleibt ein Jahr bei 365 statt einer halben Million Einträgen. */
export type Chunk = { day: number; hr: Uint8Array; steps: Uint8Array; seen: Uint8Array; temp: Int16Array };
const OFF = 1, WORN = 2;

export class Minutes {
  readonly changed = new Set<number>();
  constructor(readonly chunks = new Map<number, Chunk>()) {}

  private cell(t: number): [Chunk, number] {
    const m = Math.floor(t / 60), day = Math.floor(m / 1440);
    let c = this.chunks.get(day);
    if (!c) this.chunks.set(day, (c = { day, hr: new Uint8Array(1440), steps: new Uint8Array(1440), seen: new Uint8Array(1440), temp: new Int16Array(1440) }));
    this.changed.add(day);
    return [c, m - day * 1440];
  }
  put(t: number, hr: number | null, steps: number, worn: boolean) {
    const [c, i] = this.cell(t);
    c.hr[i] = hr ?? 0; c.steps[i] = steps; c.seen[i] = worn ? WORN : OFF;
  }
  putTemperature(t: number, celsius: number) {
    const [c, i] = this.cell(t);
    c.temp[i] = Math.round(celsius * 100);
  }
  private read(t: number, from: "hr" | "steps" | "seen" | "temp") {
    const m = Math.floor(t / 60), day = Math.floor(m / 1440);
    return this.chunks.get(day)?.[from][m - day * 1440] ?? 0;
  }
  hr(t: number): number | null { return this.read(t, "hr") || null; }
  steps(t: number) { return this.read(t, "steps"); }
  worn(t: number) { return this.read(t, "seen") === WORN; }
  temperature(t: number): number | null { const v = this.read(t, "temp"); return v ? v / 100 : null; }
}

export type Data = { minutes: Minutes; nights: Night[]; samples: Sample[]; workouts: Workout[] };
export const emptyData = (): Data => ({ minutes: new Minutes(), nights: [], samples: [], workouts: [] });

export type Profile = { age: number | null; weight: number | null; sex: "w" | "m" | null; maxHr: number | null; sleepGoal: number };
export const DEFAULT_PROFILE: Profile = { age: null, weight: null, sex: null, maxHr: null, sleepGoal: 480 };
