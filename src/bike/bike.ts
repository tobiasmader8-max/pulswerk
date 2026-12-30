import type { RideSample } from "../lib/model";

const sig = (id: string) => `0000${id}-0000-1000-8000-00805f9b34fb`;
/** Fitnessgeräte (FTMS) und Leistungsmesser. Beide sind genormt, Wahoo, Tacx, Garmin und andere senden sie. Hier wird nur gelesen, nie gesteuert. */
export const FITNESS = sig("1826"), RIDE_DATA = sig("2ad2"), POWER = sig("1818"), POWER_DATA = sig("2a63");
export const BIKE_SERVICES = [FITNESS, POWER];
/** Falls das Rad seine Dienste beim Suchen nicht nennt. */
export const BIKE_NAMES = ["KICKR", "Wahoo"];
export const isBike = (name: string | undefined, services: string[] = []) => services.some((s) => BIKE_SERVICES.includes(s.toLowerCase())) || (!!name && BIKE_NAMES.some((n) => name.toLowerCase().startsWith(n.toLowerCase())));
export type FoundBike = { id: string; name: string };
/** Zeigt die bisher gefundenen Räder. `pick` nimmt eines, null bricht ab. */
export type ShowBikes = (list: FoundBike[], pick: (id: string | null) => void) => void;

/** Sagt, woran es lag, und behält die Meldung des Geräts. */
export class BikeError extends Error {
  readonly detail: string;
  constructor(public readonly stage: "suche" | "verbinden" | "daten", cause: unknown) {
    const detail = cause instanceof Error ? cause.message || cause.name : String(cause);
    super(`Rad, ${stage}: ${detail}`);
    this.detail = detail;
  }
}
export const within = <T,>(job: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([job, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("Zeit abgelaufen")), ms); })]).finally(() => clearTimeout(timer));
};

/** Meter/s, Watt und Umdrehungen je Minute. `undefined`: steht nicht in dieser Meldung. */
export type Reading = { watt?: number; speed?: number; cadence?: number };
export interface BikeLink { close(): void }
export interface ChosenBike { id: string; name: string; open(onReading: (r: Reading) => void, onLost: () => void): Promise<BikeLink> }

/** Indoor Bike Data. Welche Felder folgen, steht in den ersten 16 Bit. */
export function parseRide(v: DataView): Reading {
  const flags = v.getUint16(0, true), out: Reading = {};
  let at = 2;
  const has = (bit: number, size: number) => { if (!(flags & (1 << bit))) return -1; const from = at; at += size; return from + size <= v.byteLength ? from : -1; };
  // Umgekehrt zu allen anderen: Bit 0 gesetzt heißt, das Tempo fehlt.
  if (!(flags & 1)) { if (at + 2 <= v.byteLength) out.speed = v.getUint16(at, true) / 360; at += 2; }
  has(1, 2);
  const cadence = has(2, 2);
  has(3, 2); has(4, 3); has(5, 2);
  const watt = has(6, 2);
  if (cadence >= 0) out.cadence = v.getUint16(cadence, true) / 2;
  if (watt >= 0) out.watt = Math.max(0, v.getInt16(watt, true));
  return out;
}

/** Umfang, den Wahoo für das Rad annimmt. */
const WHEEL = 2.096;
type Turns = { count: number; time: number; /** So oft kam keine neue Umdrehung. */ still: number };
/** Leistungsmesser zählen Umdrehungen. Tempo und Trittfrequenz ergeben sich aus dem Abstand zweier Meldungen. */
export function powerParser(): (v: DataView) => Reading {
  let wheel: Turns | null = null, crank: Turns | null = null;
  /** Umdrehungen je Sekunde. Beim langsamen Treten bringt nicht jede Meldung eine neue Umdrehung, erst nach mehreren steht das Rad. */
  const rate = (old: Turns | null, now: Turns, wrap: number, unit: number) => {
    if (!old) return undefined;
    const time = (now.time - old.time + 65536) % 65536, count = (now.count - old.count + wrap) % wrap;
    if (!time) { now.still = old.still + 1; return now.still >= 3 ? 0 : undefined; }
    return (count * unit) / time;
  };
  return (v) => {
    const flags = v.getUint16(0, true), out: Reading = { watt: Math.max(0, v.getInt16(2, true)) };
    let at = 4 + (flags & 1 ? 1 : 0) + (flags & 4 ? 2 : 0);
    if (flags & 16 && at + 6 <= v.byteLength) {
      const now = { count: v.getUint32(at, true), time: v.getUint16(at + 4, true), still: 0 }, r = rate(wheel, now, 2 ** 32, 2048);
      if (r !== undefined) out.speed = r * WHEEL;
      wheel = now; at += 6;
    }
    if (flags & 32 && at + 4 <= v.byteLength) {
      const now = { count: v.getUint16(at, true), time: v.getUint16(at + 2, true), still: 0 }, r = rate(crank, now, 65536, 1024);
      if (r !== undefined) out.cadence = r * 60;
      crank = now;
    }
    return out;
  };
}

/**
 * Hört auf beide Dienste, einer genügt. Manche Räder nennen den Fitnessdienst, schicken dort aber nichts.
 * Kommen dort Watt, zählt nur er, sonst mischten sich zwei Rechenwege.
 */
export async function subscribe(listen: (service: string, id: string, fn: (v: DataView) => void) => Promise<void>, onReading: (r: Reading) => void): Promise<void> {
  let fitness = -Infinity;
  const power = powerParser();
  const first = listen(FITNESS, RIDE_DATA, (v) => { const r = parseRide(v); if (r.watt !== undefined) fitness = Date.now(); if (r.watt !== undefined || Date.now() - fitness < 5000) onReading(r); });
  // Nacheinander, denn viele Funkbausteine vertragen nur einen Befehl zugleich.
  const second = first.catch(() => {}).then(() => listen(POWER, POWER_DATA, (v) => { const r = power(v); if (Date.now() - fitness > 5000) onReading(r); }));
  second.catch(() => {});
  await first.catch((a) => second.catch((b) => { throw new Error(`Fitness: ${text(a)}, Leistung: ${text(b)}`); }));
}
const text = (e: unknown) => (e instanceof Error ? e.message || e.name : String(e));

/** Fasst Meldungen zu höchstens einem Wert je Sekunde zusammen. Unmögliche Werte fallen weg. */
export function sampler(emit: (s: RideSample) => void): (r: Reading, now?: number) => void {
  let last: Required<{ [K in keyof Reading]: number | null }> = { watt: null, speed: null, cadence: null }, sent = -Infinity;
  const ok = (x: number | undefined, old: number | null, max: number) => (x === undefined ? old : x <= max ? x : old), round = (x: number | null, by: number) => (x === null ? null : Math.round(x * by) / by);
  return (r, now = Date.now() / 1000) => {
    last = { watt: ok(r.watt, last.watt, 2500), speed: ok(r.speed, last.speed, 33), cadence: ok(r.cadence, last.cadence, 250) };
    if (now - sent < 0.95) return;
    sent = now;
    emit([Math.round(now * 10) / 10, round(last.watt, 1), round(last.speed, 100), round(last.cadence, 1)]);
  };
}
