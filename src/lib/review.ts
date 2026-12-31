import { hours, num } from "./format";
import { NIGHTS_NEEDED, weekOf, type Day } from "./metrics";
import { dayKey, shiftDay, type DayKey } from "./model";

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const spread = (v: number[]) => { const m = mean(v); return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1)); };
type Item = { name: string; pick: (d: Day) => number | null | undefined; say: (v: number) => string; good: 1 | -1; /** Kleiner ist kein Unterschied. */ least: number; /** Wächst bis zum Abend. */ grows?: boolean; /** Rat, wenn dieser Wert schlechter wurde. */ hint: string };
const ITEMS: Item[] = [
  { name: "Deine Erholung", pick: (d) => d.recovery?.score, say: (v) => `${num(v)} %`, good: 1, least: 3, hint: "Plane nächste Woche einen lockeren Tag mehr ein." },
  { name: "Deine HRV", pick: (d) => d.sleep?.hrv, say: (v) => `${num(v)} ms`, good: 1, least: 2, hint: "Achte auf ruhige Abende, wenig Alkohol und genug lockere Tage." },
  { name: "Dein Ruhepuls", pick: (d) => d.sleep?.rhr, say: (v) => `${num(v)} bpm`, good: -1, least: 1, hint: "Iss abends früher und trainiere nicht kurz vor dem Schlafen." },
  { name: "Dein Schlaf", pick: (d) => d.sleep?.asleep, say: (v) => `${hours(v)} h`, good: 1, least: 15, hint: "Geh an zwei Abenden eine halbe Stunde früher ins Bett." },
  { name: "Deine Schlafkonstanz", pick: (d) => d.rhythm, say: (v) => `${num(v)} %`, good: 1, least: 4, hint: "Steh jeden Tag möglichst zur selben Zeit auf." },
  { name: "Deine Schritte am Tag", pick: (d) => d.steps, say: (v) => num(Math.round(v / 100) * 100), good: 1, least: 800, grows: true, hint: "Zehn Minuten Gehen nach dem Essen bringen rund 1.000 Schritte." },
];
export const isSunday = (key: DayKey) => weekOf(key)[6] === key;

/** Drei Sätze zur Woche bis zu diesem Sonntag: was besser wurde, was schlechter und worauf es ankommt. Null, solange die Woche zu wenige Nächte hat. */
export function reviewOf(days: Map<DayKey, Day>, sunday: DayKey, now: number): { better: string; worse: string; hint: string; /** Es gibt noch keine Wochen zum Vergleichen. */ early: boolean } | null {
  const list = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => days.get(shiftDay(sunday, -to + i))).filter((d) => d !== undefined), week = list(0, 6), before = list(7, 34), today = dayKey(now);
  const nights = week.flatMap((d) => d.sleep ?? []);
  if (nights.length < 3) return null;
  const found = ITEMS.flatMap((x) => {
    const a = week.flatMap((d) => (x.grows && d.key === today ? [] : x.pick(d) ?? [])), b = before.flatMap((d) => x.pick(d) ?? []);
    if (a.length < 3 || b.length < NIGHTS_NEEDED) return [];
    // Ein Wochenschnitt schwankt auch ohne Grund. Erst darüber hinaus ist es ein Unterschied.
    const gap = mean(a) - mean(b), size = Math.abs(gap) / Math.max(x.least, (1.5 * spread(b)) / Math.sqrt(a.length));
    return [{ x, size, up: Math.sign(gap) === x.good, text: `${x.name} lag${x.name === "Deine Schritte am Tag" ? "en" : ""} im Schnitt bei ${x.say(mean(a))}, in den Wochen davor bei ${x.say(mean(b))}.` }];
  });
  if (!found.length) return { better: `Du hast im Schnitt ${hours(mean(nights.map((s) => s.asleep)))} h geschlafen.`, worse: `Ein Vergleich kommt, sobald ${NIGHTS_NEEDED} Nächte aus den Wochen davor da sind.`, hint: "Trag den Strap jede Nacht, dann lernt Pulswerk am schnellsten.", early: true };
  const top = (up: boolean) => found.filter((f) => f.up === up && f.size >= 1).sort((p, q) => q.size - p.size)[0], better = top(true), worse = top(false);
  return { better: better?.text ?? "Nichts hat sich deutlich verbessert, das ist normal.", worse: worse?.text ?? "Kein Wert ist deutlich schlechter geworden.", hint: worse?.x.hint ?? "Mach nächste Woche einfach so weiter.", early: false };
}
