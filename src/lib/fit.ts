import { climb, pausedSeconds } from "./geo";
import { clock, dateShort } from "./format";
import { rideMeters } from "./ride";
import { dayKey, type RideSample, type TrackPoint, type Workout } from "./model";

/** Aus der Datei eines Radcomputers. Zeiten in Unix-Sekunden, Strecke in Metern. */
export type FitRide = { start: number; end: number; active: number; pauses: [number, number][]; track: TrackPoint[]; ride: RideSample[]; hr: [number, number][]; distance: number | null; ascent: number | null; /** Unsere Sportart, falls die Datei eine bekannte nennt. */ sport?: string };
export class FitError extends Error {}

/** FIT zählt ab dem 31. Dezember 1989. */
const EPOCH = 631065600, DEGREE = 180 / 2 ** 31;
const SESSION = 18, RECORD = 20, EVENT = 21, TIME = 253;
/** Sportarten im FIT-Format. */
const SPORT: Record<number, string> = { 1: "run", 2: "bike", 11: "walk", 17: "hike" };
type Field = { id: number; size: number; type: number };
type Layout = { global: number; little: boolean; fields: Field[]; extra: number };
type Message = { global: number; values: Map<number, number> };

/** Liest Zahlen, alles andere (Text, Listen) braucht hier niemand. Der größte Wert eines Typs heißt „nicht gemessen“. */
function number(v: DataView, at: number, { type, size }: Field, little: boolean): number | null {
  const kind = type & 31, take = (x: number, none: number) => (x === none ? null : x);
  if (kind === 0 || kind === 2) return size === 1 ? take(v.getUint8(at), 0xff) : null;
  if (kind === 1) return size === 1 ? take(v.getInt8(at), 0x7f) : null;
  if (kind === 3) return size === 2 ? take(v.getInt16(at, little), 0x7fff) : null;
  if (kind === 4) return size === 2 ? take(v.getUint16(at, little), 0xffff) : null;
  if (kind === 5) return size === 4 ? take(v.getInt32(at, little), 0x7fffffff) : null;
  if (kind === 6) return size === 4 ? take(v.getUint32(at, little), 0xffffffff) : null;
  return null;
}

/** Die Nachrichten der Datei der Reihe nach. Den Aufbau jeder Art beschreibt die Datei selbst. */
function* messages(v: DataView): Generator<Message> {
  const broken = () => new FitError("Die FIT-Datei ist unvollständig. Lade sie noch einmal aus der Wahoo-App.");
  const head = v.byteLength >= 12 ? v.getUint8(0) : 0;
  if (head < 12 || v.getUint32(8, false) !== 0x2e464954) throw new FitError("Das ist keine FIT-Datei. Teile die Fahrt in der Wahoo-App als FIT-Datei und wähle diese aus.");
  const end = head + v.getUint32(4, true), layouts = new Map<number, Layout>();
  if (end > v.byteLength) throw broken();
  let at = head, clockNow = 0;
  while (at < end) {
    const h = v.getUint8(at++), short = (h & 0x80) !== 0, local = short ? (h >> 5) & 3 : h & 15;
    if (!short && h & 0x40) {
      if (at + 5 > end) throw broken();
      const little = v.getUint8(at + 1) === 0, global = v.getUint16(at + 2, little), fields: Field[] = [];
      let n = v.getUint8(at + 4), extra = 0;
      at += 5;
      if (at + n * 3 > end) throw broken();
      for (; n > 0; n--, at += 3) fields.push({ id: v.getUint8(at), size: v.getUint8(at + 1), type: v.getUint8(at + 2) });
      if (h & 0x20) {
        n = v.getUint8(at++);
        if (at + n * 3 > end) throw broken();
        for (; n > 0; n--, at += 3) extra += v.getUint8(at + 1);
      }
      layouts.set(local, { global, little, fields, extra });
      continue;
    }
    const layout = layouts.get(local);
    if (!layout || at + layout.fields.reduce((s, f) => s + f.size, layout.extra) > end) throw broken();
    const values = new Map<number, number>();
    for (const f of layout.fields) {
      const x = number(v, at, f, layout.little);
      if (x !== null) values.set(f.id, x);
      at += f.size;
    }
    at += layout.extra;
    // Die kurze Form nennt nur die letzten fünf Bit der Uhrzeit.
    if (short) { const low = h & 31; clockNow += (low - (clockNow & 31) + 32) % 32; values.set(TIME, clockNow); }
    else clockNow = values.get(TIME) ?? clockNow;
    yield { global: layout.global, values };
  }
}

export function readFit(file: ArrayBuffer): FitRide {
  const track: TrackPoint[] = [], ride: RideSample[] = [], hr: [number, number][] = [], pauses: [number, number][] = [];
  let first = Infinity, last = 0, stopped: number | null = null, meters = 0, total = 0, timer = 0, ascent: number | null = null, indoor = false, sport: string | undefined;
  for (const { global, values: x } of messages(new DataView(file))) {
    const raw = x.get(TIME), t = raw === undefined ? null : raw + EPOCH, scaled = (id: number, by: number) => { const n = x.get(id); return n === undefined ? null : n / by; };
    if (global === SESSION) {
      timer += scaled(8, 1000) ?? 0; total += scaled(9, 100) ?? 0;
      const up = x.get(22);
      const kind = x.get(6); if (kind === 6 || kind === 58) indoor = true; // Rolle oder virtuelle Fahrt
      sport ??= SPORT[x.get(5) ?? -1];
      if (up !== undefined) ascent = (ascent ?? 0) + up;
    } else if (global === EVENT && x.get(0) === 0 && t !== null) {
      const kind = x.get(1);
      if (kind === 0) { if (stopped !== null && t > stopped) pauses.push([stopped, t]); stopped = null; }
      else if (kind === 1 || kind === 4 || kind === 8 || kind === 9) stopped ??= t;
    } else if (global === RECORD && t !== null && t >= last) {
      const lat = x.get(0), lon = x.get(1), beat = x.get(3), high = scaled(78, 5) ?? scaled(2, 5);
      if (t === last) continue;
      first = Math.min(first, t); last = t;
      if (lat !== undefined && lon !== undefined && (lat || lon) && Math.abs(lat * DEGREE) <= 90) track.push([t, lat * DEGREE, lon * DEGREE, high === null ? null : high - 500, 5]);
      const speed = scaled(73, 1000) ?? scaled(6, 1000), watt = x.get(7) ?? null, cadence = x.get(4) ?? null;
      if (watt !== null || speed !== null || cadence !== null) ride.push([t, watt !== null && watt < 5000 ? watt : null, speed, cadence]);
      if (beat && beat >= 30 && beat <= 230) hr.push([t, beat]);
      meters = Math.max(meters, scaled(5, 100) ?? 0);
    }
  }
  if (!(last > first)) throw new FitError("In dieser FIT-Datei steht keine Aufzeichnung.");
  // Eine Pause am Schluss ist nur das Beenden.
  const long = last - first, active = timer > 0 ? Math.min(timer, long + 1) : long - pausedSeconds(first, last, pauses);
  const distance = total || meters || rideMeters(ride, pauses, last);
  return { start: first, end: last, active, pauses, track, ride, hr, distance: distance > 0 ? Math.round(distance) : null, ascent: indoor ? null : ascent ?? climb(track), sport: sport === "bike" && (indoor || track.length < 2) ? "spin" : sport };
}

/** Ein Kurzbefehl legt die Datei als Base64-Text in die Zwischenablage. */
export function fitFromText(text: string): ArrayBuffer | null {
  const plain = text.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (plain.length < 20 || !/^[A-Za-z0-9+/]+={0,2}$/.test(plain)) return null;
  try { return Uint8Array.from(atob(plain), (c) => c.charCodeAt(0)).buffer; } catch { return null; }
}

const together = (w: Workout, f: FitRide) => Math.min(w.end, f.end) - Math.max(w.start, f.start);
const belongs = (w: Workout, f: FitRide) => together(w, f) >= Math.min(w.end - w.start, f.end - f.start) / 2;
/** Zu welcher Aktivität eine geteilte Datei gehört. */
export const matchFit = (list: Workout[], f: FitRide): Workout | null =>
  list.filter((w) => belongs(w, f)).sort((a, b) => together(b, f) - together(a, f))[0] ?? null;

/** Der Puls bleibt, wie der Strap ihn gemessen hat. Strecke, Karte, Tempo und Leistung kommen aus der Datei. */
export function addFit(w: Workout, f: FitRide): Workout {
  if (!belongs(w, f)) throw new FitError(`Die Datei passt nicht zu dieser Aktivität. Sie ist vom ${dateShort(dayKey(f.start))}, ${clock(f.start)} bis ${clock(f.end)} Uhr.`);
  const base = w.fit ? removeFit(w) : w, bike = w.sport === "bike" || w.sport === "spin", { track, distance, ride, hr } = base;
  return {
    ...base, track: f.track.length > 1 ? f.track : track, distance: f.distance ?? distance, ...(bike && f.ride.length ? { ride: f.ride } : {}), hr: hr.length ? hr : f.hr,
    fit: { start: f.start, end: f.end, active: f.active, pauses: f.pauses, ascent: f.ascent, before: { track, distance, ...(ride ? { ride } : {}), ...(hr.length ? {} : { hr }) } },
  };
}
/** Aktivität allein aus der Datei, wenn der Strap keine aufgezeichnet hat. */
export function workoutFromFit(f: FitRide): Workout {
  const sport = f.sport ?? (f.track.length > 1 ? "bike" : "spin"), start = Math.round(f.start);
  return addFit({ id: `m-${start}-${sport}`, sport, start, end: Math.round(f.end), pauses: [], hr: [], track: [], distance: null }, f);
}
export function removeFit({ fit, ...w }: Workout): Workout {
  if (!fit) return w;
  const { ride, hr, ...before } = fit.before, next: Workout = { ...w, ...before, hr: hr ?? w.hr };
  if (ride) next.ride = ride; else delete next.ride;
  return next;
}
