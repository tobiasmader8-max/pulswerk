import type { Day } from "./metrics";

export type Pair = { key: string; hrv: number; rhr: number };
/** Nächte, in denen beides gemessen wurde. */
export const pairsOf = (days: Day[]): Pair[] => days.flatMap((d) => (d.sleep?.hrv != null && d.sleep.rhr != null ? [{ key: d.key, hrv: d.sleep.hrv, rhr: d.sleep.rhr }] : []));
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
/** Wo die Nacht liegt, verglichen mit den Nächten davor. Bis zu einer halben üblichen Schwankung gilt als normal. */
export function placeText(own: Pair, past: Pair[]): string {
  const side = (k: "hrv" | "rhr") => { const v = past.map((p) => p[k]), m = mean(v), spread = Math.sqrt(mean(v.map((x) => (x - m) ** 2))); return Math.abs(own[k] - m) <= Math.max(spread / 2, 0.5) ? 0 : Math.sign(own[k] - m); };
  const h = side("hrv"), r = side("rhr"), word = (s: number) => (s > 0 ? "höher als sonst" : s < 0 ? "niedriger als sonst" : "wie sonst");
  if (!h && !r) return "HRV und Ruhepuls liegen in deiner Mitte, eine normale Nacht.";
  const both = h === r ? `HRV und Ruhepuls sind beide ${word(h)}.` : `HRV ${word(h)}, Ruhepuls ${word(r)}.`;
  return `${both} ${h - r >= 1 ? "Das spricht für gute Erholung." : h - r <= -1 ? "Das spricht dafür, dass dein Körper noch arbeitet." : "Das zeigt in keine klare Richtung."}`;
}
