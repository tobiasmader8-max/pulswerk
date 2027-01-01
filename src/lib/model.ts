import type { Night } from "../strap/history";
import type { Status } from "./status";
import { momentOf, type Move } from "./zone";

/** Kalendertag nach der Uhr, die damals galt, als "2026-12-29". */
export type DayKey = string;
export { dayKey } from "./zone";
/** Reine Kalenderrechnung, unabhängig von Uhrzeit und Zone. */
export const shiftDay = (key: DayKey, days: number): DayKey => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10); };
export const dayStart = (key: DayKey, offset = 0) => momentOf(offset ? shiftDay(key, offset) : key);
/** 0 ist Montag. */
export const weekdayOf = (key: DayKey) => (new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7;

/** `dayRhr` gilt je Tag, die drei `strap…` sind Nachtwerte, die der Strap selbst berechnet. */
/** `spo2` stammt aus früheren Fassungen und zählt nicht mehr, es gilt `oxygen`. */
export type SampleKind = "hrv" | "breath" | "spo2" | "oxygen" | "vo2max" | "dayRhr" | "strapRhr" | "strapHrv" | "strapScore";
export type Sample = { kind: SampleKind; time: number; value: number };

/** Zeit in Sekunden, Breite, Länge, Höhe in Metern, Genauigkeit in Metern. */
export type TrackPoint = [time: number, lat: number, lon: number, alt: number | null, accuracy: number];
/** Vom Rad im Zimmer, etwa jede Sekunde: Watt, Meter je Sekunde, Umdrehungen je Minute. */
export type RideSample = [time: number, watt: number | null, speed: number | null, cadence: number | null];
/** Ein Satz beim Krafttraining. Bei Übungen mit dem eigenen Körper ist `weight` das Zusatzgewicht. */
export type StrengthSet = { exercise: string; weight: number; reps: number };
/** Pulszonen, wie der Strap sie selbst gezählt hat: seine Grenzen in bpm und die Sekunden je Zone. */
export type StrapZones = { limits: number[]; seconds: number[] };
export type Workout = {
  id: string; sport: string; start: number; end: number;
  pauses: [number, number][];
  hr: [time: number, bpm: number][];
  /** Puls in den Minuten nach dem Ende, der Strap misst so lange weiter. */
  after?: [time: number, bpm: number][];
  track: TrackPoint[];
  distance: number | null;
  ride?: RideSample[];
  /** Genauerer Name, wenn der Strap die Sportart kennt. */
  name?: string;
  /** Früher von Hand eingetragene Sätze. Sie bleiben gespeichert, zählen aber nicht mehr. */
  sets?: StrengthSet[];
  /** Früher beim Klettern eingetragene Anstrengung, von 1 bis 4. Zählt nicht mehr. */
  effort?: number;
  /** VO₂max in ml/kg/min, die der Strap zu dieser Aktivität nennt. */
  vo2max?: number;
  /** Strecke, Karte und Leistung stammen aus der FIT-Datei eines Radcomputers. Er lief nicht genau gleich lang, darum gelten für sie seine Zeiten. */
  fit?: { start: number; end: number; /** Sekunden ohne Pausen. */ active: number; pauses: [number, number][]; ascent: number | null; /** Was vorher da war, zum Entfernen. */ before: Pick<Workout, "track" | "distance" | "ride"> & { hr?: Workout["hr"] } };
  /** Vom Strap erkannte Bruchstücke, die hier zu einer Aktivität verbunden sind: ihre Kennungen, die erste ist `id`. */
  parts?: string[];
  /** Vom Nutzer behalten oder bearbeitet. Wird nie eingeklappt oder verbunden. */
  kept?: true;
  /** Nur bei Aktivitäten vom Strap: seine eigene Messung. */
  strap?: { active: number | null; kcal: number | null; zones?: StrapZones };
};

/** Ein UTC-Tag Minutenwerte. So bleibt ein Jahr bei 365 statt einer halben Million Einträgen. */
export type Chunk = { day: number; hr: Uint8Array; steps: Uint8Array; seen: Uint8Array; temp: Int16Array; /** Stress plus eins, 0 heißt keine Messung. */ stress: Uint8Array };
const OFF = 1, WORN = 2;

export class Minutes {
  readonly changed = new Set<number>();
  constructor(readonly chunks = new Map<number, Chunk>()) {}

  private cell(t: number): [Chunk, number] {
    const m = Math.floor(t / 60), day = Math.floor(m / 1440);
    let c = this.chunks.get(day);
    if (!c) this.chunks.set(day, (c = { day, hr: new Uint8Array(1440), steps: new Uint8Array(1440), seen: new Uint8Array(1440), temp: new Int16Array(1440), stress: new Uint8Array(1440) }));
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
  putStress(t: number, value: number) {
    const [c, i] = this.cell(t);
    c.stress[i] = value + 1;
  }
  private read(t: number, from: "hr" | "steps" | "seen" | "temp" | "stress") {
    const m = Math.floor(t / 60), day = Math.floor(m / 1440);
    return this.chunks.get(day)?.[from][m - day * 1440] ?? 0;
  }
  hr(t: number): number | null { return this.read(t, "hr") || null; }
  /** Alle Pulswerte eines Zeitraums. */
  pulse(from: number, to: number) {
    const out: [time: number, bpm: number][] = [];
    for (let t = from; t <= to; t += 60) { const v = this.hr(t); if (v !== null) out.push([t, v]); }
    return out;
  }
  steps(t: number) { return this.read(t, "steps"); }
  worn(t: number) { return this.read(t, "seen") === WORN; }
  /** 0 bis 100, wie der Strap ihn misst. */
  stress(t: number): number | null { const v = this.read(t, "stress"); return v ? v - 1 : null; }
  temperature(t: number): number | null { const v = this.read(t, "temp"); return v ? v / 100 : null; }
}

/** Je Tag die angetippten Gewohnheiten. Ein leerer Eintrag heißt: ausgefüllt, nichts davon. */
export type Journal = Record<DayKey, string[]>;

/** Je Tag das Gewicht in Kilogramm. */
export type Weights = Record<DayKey, number>;

export type Data = { minutes: Minutes; nights: Night[]; samples: Sample[]; workouts: Workout[]; journal: Journal; /** Antworten zum Essen aus Tagwaage, in der Schreibweise des Tagebuchs. */ meals?: Journal; weights: Weights };
export const emptyData = (): Data => ({ minutes: new Minutes(), nights: [], samples: [], workouts: [], journal: {}, weights: {} });

/** Wochenziele: Schritte und Schlafminuten je Tag, Minuten in Zone 2 und 3 und Krafteinheiten je Woche. */
export type Plan = { steps: number; /** null heißt wie das Schlafziel. */ sleep: number | null; zone: number; strength: number };
export type Profile = { age: number | null; weight: number | null; sex: "w" | "m" | null; maxHr: number | null; /** Aus Zepp oder einem Test übernommen, geht vor. */ vo2max?: number | null; sleepGoal: number; /** Das Schlafziel gilt immer, auch wenn genug eigene Nächte für den Bedarf da sind. */ sleepFixed?: boolean; plan: Plan; /** Höchstpuls und Zonen, wie sie vor `until` galten, die ältesten zuerst. */ past?: { until: DayKey; maxHr: number; zones: number[] }[]; /** Untergrenzen der Zonen 1 bis 5, null heißt aus dem Höchstpuls berechnet. */ zones: number[] | null; /** Gewünschte Aufstehzeit in Minuten ab Mitternacht, null heißt die übliche. */ wake: number | null; /** Was das Tagebuch fragt. */ habits?: string[]; /** Welche Zeitzone ab wann galt. */ trips?: Move[]; /** Krank, verletzt oder Auszeit, und seit wann. */ status?: Status[] };
export const DEFAULT_PROFILE: Profile = { age: null, weight: null, sex: null, maxHr: null, sleepGoal: 480, zones: null, wake: null, plan: { steps: 8000, sleep: null, zone: 120, strength: 2 } };
