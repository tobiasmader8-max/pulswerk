import { local } from "./zone";
import { climb, GAP, meters } from "./geo";
import type { WorkoutStats } from "./metrics";
import type { Workout } from "./model";

/** Sportart und Unterart im FIT-Format. Was dort fehlt, heißt allgemein. */
const SPORT: Record<string, [sport: number, sub: number]> = { run: [1, 0], walk: [11, 0], bike: [2, 0], spin: [2, 6], hike: [17, 0], strength: [10, 20], climb: [31, 0], hiit: [62, 70], treadmill: [1, 1], row: [15, 14], yoga: [10, 43], swim: [5, 0] };
/** FIT zählt ab dem 31. Dezember 1989, Orte in Halbkreisen. */
const EPOCH = 631065600, SEMI = 2 ** 31 / 180;
type Kind = "enum" | "u8" | "u16" | "u32" | "u32z" | "i32";
const KIND: Record<Kind, [type: number, size: number, none: number]> = { enum: [0, 1, 0xff], u8: [2, 1, 0xff], u16: [0x84, 2, 0xffff], u32: [0x86, 4, 0xffffffff], u32z: [0x8c, 4, 0], i32: [0x85, 4, 0x7fffffff] };
type Value = [id: number, kind: Kind, value: number | null | undefined];

export function crc(data: Uint8Array): number {
  let c = 0;
  for (const b of data) { c ^= b; for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xa001 : c >> 1; }
  return c;
}

/** Schreibt Nachrichten der Reihe nach. Der Aufbau einer Art steht einmal davor. */
class Writer {
  readonly out: number[] = [];
  private known: string[] = [];
  private put(v: number, size: number) { for (let i = 0; i < size; i++) this.out.push(Math.floor(v / 2 ** (8 * i)) & 0xff); }
  add(global: number, values: Value[]) {
    const shape = `${global}:${values.map(([id]) => id).join()}`;
    let local = this.known.indexOf(shape);
    if (local < 0) {
      local = this.known.push(shape) - 1;
      this.out.push(0x40 | local, 0, 0); this.put(global, 2); this.out.push(values.length);
      for (const [id, kind] of values) this.out.push(id, KIND[kind][1], KIND[kind][0]);
    }
    this.out.push(local);
    for (const [, kind, x] of values) { const [, size, none] = KIND[kind], v = x == null || !Number.isFinite(x) ? none : Math.round(x); this.put(v < 0 ? v + 2 ** (8 * size) : Math.min(v, kind === "i32" ? v : none), size); }
  }
}

type Point = { lat?: number; lon?: number; alt?: number | null; hr?: number; watt?: number | null; speed?: number | null; cadence?: number | null; meters?: number };
/** Eine Aktivität als FIT-Datei. Darin steht nur, was gemessen wurde: Fehlt der Sekundenpuls, gibt es einen Punkt je Minute. */
export function writeFit(w: Workout, s: WorkoutStats): Uint8Array<ArrayBuffer> {
  const points = new Map<number, Point>(), start = Math.round(Math.min(w.start, w.fit?.start ?? w.start)), end = Math.round(Math.max(w.end, w.fit?.end ?? w.end));
  const pauses = (w.fit?.pauses ?? w.pauses).map(([a, b]) => [Math.max(start, Math.round(a)), Math.min(end, Math.round(b))] as const).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  const resting = (t: number) => pauses.some(([a, b]) => t > a && t < b);
  const at = (time: number, p: Point) => { const t = Math.round(time); if (t >= start && t <= end && !resting(t)) points.set(t, { ...points.get(t), ...p }); };
  const live = new Set(w.hr.map(([t]) => Math.floor((t - w.start) / 60)));
  s.hr.forEach((v, i) => { if (v !== null && !live.has(i)) at(w.start + i * 60, { hr: v }); });
  for (const [t, hr] of w.hr) at(t, { hr });
  // Die Strecke wächst mit der Aufzeichnung und endet genau bei der Zahl, die Pulswerk zeigt.
  const way: [number, number][] = [];
  let m = 0;
  if (w.track.length > 1) w.track.forEach((p, i) => { const last = w.track[i - 1]; if (last && !pauses.some(([a, b]) => a < p[0] && b > last[0])) m += meters(last, p); way.push([p[0], m]); });
  else (w.ride ?? []).forEach((r, i, all) => { const last = all[i - 1]; if (last && r[0] - last[0] <= GAP && !resting((r[0] + last[0]) / 2)) m += (last[2] ?? 0) * (r[0] - last[0]); way.push([r[0], m]); });
  const scale = m > 0 && w.distance ? w.distance / m : 1;
  for (const [t, , speed, cadence] of w.ride ?? []) at(t, { speed, cadence });
  for (const [t, watt] of w.ride ?? []) at(t, { watt });
  for (const [t, lat, lon, alt] of w.track) at(t, { lat, lon, alt });
  if (m > 0) for (const [t, d] of way) at(t, { meters: d * scale });
  const list = [...points].sort((a, b) => a[0] - b[0]), has = (k: keyof Point) => list.some(([, p]) => p[k] != null);
  const place = has("lat"), high = has("alt"), beat = has("hr"), far = has("meters"), fast = has("speed"), watts = has("watt"), turns = has("cadence");

  const out = new Writer(), time = (t: number): Value => [253, "u32", t - EPOCH], [sport, sub] = SPORT[w.sport] ?? [0, 0];
  const elapsed = (end - start) * 1000, timer = elapsed - pauses.reduce((sum, [a, b]) => sum + (b - a) * 1000, 0);
  // Hersteller 255 heißt: kein eingetragener Hersteller.
  out.add(0, [[0, "enum", 4], [1, "u16", 255], [2, "u16", 0], [3, "u32z", start - EPOCH], [4, "u32", start - EPOCH]]);
  const events: [number, number][] = [[start, 0], ...pauses.flatMap(([a, b]): [number, number][] => [[a, 4], [b, 0]])];
  const event = ([t, type]: [number, number]) => out.add(21, [time(t), [0, "enum", 0], [1, "enum", type]]);
  let e = 0;
  for (const [t, p] of list) {
    // An einer Pause steht der letzte Messpunkt vor dem Halt und der erste nach dem Weiter.
    while (e < events.length && (events[e][1] === 4 ? events[e][0] < t : events[e][0] <= t)) event(events[e++]);
    out.add(20, [time(t), ...(place ? [[0, "i32", p.lat === undefined ? null : p.lat * SEMI], [1, "i32", p.lon === undefined ? null : p.lon * SEMI]] as Value[] : []), ...(high ? [[78, "u32", p.alt == null ? null : (p.alt + 500) * 5]] as Value[] : []),
      ...(beat ? [[3, "u8", p.hr]] as Value[] : []), ...(far ? [[5, "u32", p.meters === undefined ? null : p.meters * 100]] as Value[] : []), ...(fast ? [[73, "u32", p.speed == null ? null : p.speed * 1000]] as Value[] : []), ...(watts ? [[7, "u16", p.watt]] as Value[] : []), ...(turns ? [[4, "u8", p.cadence]] as Value[] : [])]);
  }
  while (e < events.length) event(events[e++]);
  event([end, 4]);
  const sums: Value[] = [[2, "u32", start - EPOCH], [7, "u32", elapsed], [8, "u32", timer], [9, "u32", w.distance === null ? null : w.distance * 100]];
  out.add(19, [time(end), [254, "u16", 0], [0, "enum", 9], [1, "enum", 1], ...sums, [15, "u8", s.average], [16, "u8", s.peak], [25, "enum", sport]]);
  out.add(18, [time(end), [254, "u16", 0], [0, "enum", 8], [1, "enum", 1], ...sums, [5, "enum", sport], [6, "enum", sub], [11, "u16", s.kcal], [16, "u8", s.average], [17, "u8", s.peak], [18, "u8", s.ride?.cadence], [20, "u16", s.ride?.average], [21, "u16", s.ride?.peak], [22, "u16", w.fit ? w.fit.ascent : w.track.length > 1 ? climb(w.track) : null], [25, "u16", 0], [26, "u16", 1], [28, "enum", 0]]);
  out.add(34, [time(end), [0, "u32", timer], [1, "u16", 1], [2, "enum", 0], [3, "enum", 26], [4, "enum", 1], [5, "u32", end - EPOCH - new Date(end * 1000).getTimezoneOffset() * 60]]);

  const body = out.out, file = new Uint8Array(14 + body.length + 2), v = new DataView(file.buffer);
  file.set([14, 0x20]); v.setUint16(2, 21158, true); v.setUint32(4, body.length, true); file.set([0x2e, 0x46, 0x49, 0x54], 8); v.setUint16(12, crc(file.subarray(0, 12)), true);
  file.set(body, 14); v.setUint16(14 + body.length, crc(file.subarray(0, 14 + body.length)), true);
  return file;
}
/** „2026-12-31-0951-krafttraining.fit“. */
export function fitName(name: string, start: number) {
  const d = local(start), two = (x: number) => String(x).padStart(2, "0"), plain = name.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c]!).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}-${plain || "aktivitaet"}.fit`;
}
