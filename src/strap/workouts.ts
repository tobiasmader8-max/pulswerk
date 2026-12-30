import { Reader } from "./bytes";
import type { Block } from "./history";

/** Kurzfassung eines Trainings, wie der Strap sie ablegt. Zeiten in Sekunden, Strecke in Metern. */
export type Summary = { start: number; type: number; total: number; active: number | null; kcal: number | null; distance: number | null; zones: { limits: number[]; seconds: number[] } | null; /** In ml/kg/min, nur nach geeigneten Einheiten. */ vo2max: number | null };

/** Liest nur, was gebraucht wird: Zahlen, Kommazahlen und Unternachrichten. */
class Proto {
  readonly ints = new Map<number, number>();
  private readonly lists = new Map<number, number[]>();
  readonly floats = new Map<number, number>();
  private readonly parts = new Map<number, Uint8Array>();
  constructor(b: Uint8Array) {
    const r = new Reader(b);
    const varint = () => {
      let v = 0, scale = 1;
      for (let i = 0; i < 10; i++, scale *= 128) { const c = r.u8(); v += (c & 0x7f) * scale; if (c < 0x80) return v; }
      throw new RangeError("Zahl zu lang");
    };
    while (r.remaining > 0) {
      const key = varint(), field = Math.floor(key / 8), wire = key % 8;
      if (wire === 0) { const v = varint(); this.ints.set(field, v); this.lists.set(field, [...(this.lists.get(field) ?? []), v]); }
      else if (wire === 1) r.pos += 8;
      else if (wire === 2) {
        const length = varint();
        if (length > r.remaining) throw new RangeError("Feld zu lang");
        this.parts.set(field, b.subarray(r.pos, (r.pos += length)));
      } else if (wire === 5) this.floats.set(field, new DataView(new Uint8Array([r.u8(), r.u8(), r.u8(), r.u8()]).buffer).getFloat32(0, true));
      else throw new RangeError("Unbekanntes Feld");
    }
  }
  /** Mehrere Zahlen in einem Feld, einzeln oder am Stück abgelegt. */
  list(field: number): number[] {
    const p = this.parts.get(field), out = [...(this.lists.get(field) ?? [])];
    if (p) for (let i = 0, v = 0, scale = 1; i < p.length; i++) { v += (p[i] & 0x7f) * scale; scale *= 128; if (p[i] < 0x80) { out.push(v); v = 0; scale = 1; } }
    return out;
  }
  sub(field: number) { const p = this.parts.get(field); return p && new Proto(p); }
}

/** Null heißt: gestartet und sofort beendet, ohne Dauer. */
export function parseSummary({ data, time }: Block): Summary | null {
  if (data.length < 3 || new Reader(data).u16() !== 0x8000) throw new Error("Unbekannte Fassung der Trainingsdaten");
  const m = new Proto(data.subarray(2)), type = m.sub(3)?.ints.get(1), times = m.sub(7), total = times?.ints.get(1) || times?.ints.get(2);
  if (type === undefined || (total ?? 0) > 2 * 86400) throw new Error("Training ohne Sportart oder mit unmöglicher Dauer");
  if (!total) return null;
  // Unlesbare Zonen dürfen das Training nicht aufhalten, dann rechnet die App sie selbst.
  let zones: Summary["zones"] = null;
  try { const z = m.sub(22), limits = z?.list(2) ?? [], seconds = z?.list(3) ?? []; if (limits.length && seconds.length) zones = { limits, seconds }; } catch { /* siehe oben */ }
  // Trainingseffekt: 4 aerob und 5 anaerob von 0 bis 5, 7 die VO₂max. Nur wenn alles zusammenpasst, gilt der Wert.
  let vo2max: number | null = null;
  try { const e = m.sub(21), v = e?.ints.get(7) ?? 0, aerobic = e?.floats.get(4) ?? -1; if (aerobic >= 0 && aerobic <= 5 && v >= 20 && v <= 90) vo2max = v; } catch { /* siehe oben */ }
  return { start: m.sub(2)?.ints.get(1) || time, type, total, active: times?.ints.get(2) || null, kcal: m.sub(16)?.ints.get(1) || null, distance: Math.round(m.sub(4)?.floats.get(1) ?? 0) || null, zones, vo2max };
}

/** Trainingseffekt nach einer Aktivität. Feld 21 ist die letzte gültige VO₂max, die auch Zepp zeigt, Feld 7 die aus genau dieser Einheit. */
export function parseEffect({ data, time }: Block): { time: number; vo2max: number | null } {
  const m = new Proto(data), ok = (v?: number) => (v !== undefined && v >= 20 && v <= 90 ? Math.round(v * 10) / 10 : null), end = m.ints.get(26);
  return { time: end && Math.abs(end - time) < 2 * 86400 ? end : time, vo2max: ok(m.ints.get(21)) ?? ok(m.floats.get(7)) };
}

/** Puls etwa jede Sekunde. Der Strap misst nach dem Ende noch einige Minuten weiter. */
export function parsePulse({ data }: Block, start: number, end: number): [number, number][] {
  const r = new Reader(data), out: [number, number][] = [];
  let base: number | null = null;
  while (r.remaining > 0) {
    const first = r.u8();
    let tag = first & 0x1f;
    if (tag === 0x1f) { tag = first; for (let k = 1, c = 0x80; c >= 0x80; k++) { c = r.u8(); tag += (c & 0x7f) * 256 ** k; } }
    const short = r.u8();
    let length = short;
    if (short & 0x80) { length = 0; for (let i = 0; i < (short & 0x7f); i++) length = length * 256 + r.u8(); }
    if (length > r.remaining) throw new RangeError("Abschnitt zu lang");
    const next = r.pos + length;
    if (tag === 1 && length >= 12) { r.pos += 4; base = r.u32() + r.u32() * 2 ** 32; }
    if (tag === 8 && length >= 3 && base !== null) {
      const t = Math.round((base + r.u16()) / 1000), bpm = r.u8();
      if (t >= start && t < end && bpm >= 30 && bpm <= 220) out.push([t, bpm]);
    }
    r.pos = next;
  }
  return out;
}
