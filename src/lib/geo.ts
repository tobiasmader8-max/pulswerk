import type { TrackPoint } from "./model";

const RADIUS = 6371008.8, rad = Math.PI / 180;
export function meters(a: TrackPoint, b: TrackPoint) {
  const dLat = (b[1] - a[1]) * rad, dLon = (b[2] - a[2]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

const MAX_ACCURACY = 35;
/** Eine längere Lücke entsteht meist, wenn der Bildschirm aus war. */
export const GAP = 30;

/** Nimmt einen Messpunkt nur an, wenn er genau genug, weit genug weg und in dieser Sportart möglich ist. */
export function accepts(last: TrackPoint | undefined, p: TrackPoint, maxSpeed: number): boolean {
  if (!(p[4] <= MAX_ACCURACY) || !Number.isFinite(p[1] + p[2])) return false;
  if (!last) return true;
  const dt = p[0] - last[0], d = meters(last, p);
  // Im Stehen wandert GPS um seine Ungenauigkeit. Solche Schritte zählen nicht als Strecke.
  return dt > 0 && d >= Math.max(4, Math.min(12, p[4] * 0.5)) && d / dt <= maxSpeed;
}

const pausedBetween = (a: number, b: number, pauses: [number, number][]) => pauses.some(([s, e]) => s < b && e > a);
export const pausedSeconds = (from: number, to: number, pauses: [number, number][]) =>
  pauses.reduce((n, [s, e]) => n + Math.max(0, Math.min(to, e) - Math.max(from, s)), 0);

/** Strecke in Metern. Was in einer Pause zurückgelegt wurde, zählt nicht. */
export const trackDistance = (track: TrackPoint[], pauses: [number, number][]) =>
  track.reduce((n, p, i) => (i && !pausedBetween(track[i - 1][0], p[0], pauses) ? n + meters(track[i - 1], p) : n), 0);

/** Höhenmeter aufwärts. Erst ab 4 m Unterschied, sonst zählt das Rauschen der Höhenmessung. */
export function climb(track: TrackPoint[]): number | null {
  const alts = track.flatMap((p) => (p[3] === null ? [] : [p[3]]));
  if (alts.length < 10) return null;
  const smooth = alts.map((_, i) => { const w = alts.slice(Math.max(0, i - 2), i + 3); return w.reduce((a, b) => a + b, 0) / w.length; });
  let low = smooth[0], sum = 0;
  for (const a of smooth) {
    if (a < low) low = a;
    else if (a - low >= 4) { sum += a - low; low = a; }
  }
  return Math.round(sum);
}

export type Split = { km: number; meters: number; seconds: number };
/** Zeiten je Kilometer, der letzte ist angebrochen. */
export function splits(track: TrackPoint[], pauses: [number, number][]): Split[] {
  const out: Split[] = [];
  let m = 0, s = 0;
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    if (pausedBetween(a[0], b[0], pauses)) continue;
    let d = meters(a, b), t = b[0] - a[0];
    while (m + d >= 1000) {
      const part = (1000 - m) / d;
      out.push({ km: out.length + 1, meters: 1000, seconds: s + t * part });
      d *= 1 - part; t *= 1 - part;
      m = s = 0;
    }
    m += d; s += t;
  }
  if (m >= 50) out.push({ km: out.length + 1, meters: m, seconds: s });
  return out;
}

export type Line = { x: number; y: number }[];
/** Strecke als Linien in einem Feld der Größe w mal h, getrennt an Pausen und Lücken. */
/** Die Strecke in Stücken: Pausen und Funklöcher trennen sie. */
export function legs(track: TrackPoint[], pauses: [number, number][]): TrackPoint[][] {
  const out: TrackPoint[][] = track.length ? [[track[0]]] : [];
  for (let i = 1; i < track.length; i++) {
    if (track[i][0] - track[i - 1][0] > GAP || pausedBetween(track[i - 1][0], track[i][0], pauses)) out.push([]);
    out[out.length - 1].push(track[i]);
  }
  return out.filter((l) => l.length > 1);
}

export function project(track: TrackPoint[], pauses: [number, number][], w: number, h: number, pad: number): Line[] {
  if (track.length < 2) return [];
  const lats = track.map((p) => p[1]), lons = track.map((p) => p[2]);
  const [s, n, west, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  const k = Math.cos(((s + n) / 2) * rad), width = (e - west) * k, height = n - s;
  const scale = Math.min((w - 2 * pad) / (width || 1e-9), (h - 2 * pad) / (height || 1e-9), 1e6);
  const at = (p: TrackPoint) => ({ x: w / 2 + ((p[2] - (west + e) / 2) * k) * scale, y: h / 2 - (p[1] - (s + n) / 2) * scale });
  return legs(track, pauses).map((l) => l.map(at));
}
