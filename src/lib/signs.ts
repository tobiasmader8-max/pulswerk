import { baseline, type Day, type NightStats } from "./metrics";
import { shiftDay, type DayKey } from "./model";

/** Werte, die sich bei einem Infekt, nach Alkohol oder bei zu viel Belastung gemeinsam verschieben, mit der Richtung, die dann auffällt. */
const WATCHED = [["rhr", "Ruhepuls", 1, 1.5], ["hrv", "HRV", -1, 0.08], ["temperature", "Hauttemperatur", 1, 0.15], ["breath", "Atemfrequenz", 1, 0.5]] as const;
/** Ab so vielen eigenen Streuungen zählt eine Abweichung, und so viele Werte müssen es in beiden Nächten sein. */
const FAR = 1.25, TOGETHER = 2;
export type Sign = { id: (typeof WATCHED)[number][0]; name: string; up: boolean };

/** Frühe Zeichen: dieselben Werte weichen zwei Nächte nacheinander in die ungünstige Richtung ab. Leer heißt, es gibt keine. Kein Befund. */
export function signsOf(day: Day, days: Map<DayKey, Day>): Sign[] {
  const last = days.get(shiftDay(day.key, -1))?.sleep, now = day.sleep;
  if (!now || !last) return [];
  // Die beiden Nächte zählen nicht zum Üblichen, mit dem sie verglichen werden.
  const earlier: NightStats[] = [];
  for (let i = 61; i > 1; i--) { const s = days.get(shiftDay(day.key, -i))?.sleep; if (s) earlier.push(s); }
  const found = WATCHED.flatMap(([id, name, way, floor]): Sign[] => {
    const value = (n: NightStats) => (n[id] === null ? null : id === "hrv" ? Math.log(n[id]!) : n[id]), base = baseline(earlier.flatMap((n) => value(n) ?? []), floor);
    const far = (n: NightStats) => { const v = value(n); return !!base && v !== null && (way * (v - base.center)) / base.spread > FAR; };
    return far(now) && far(last) ? [{ id, name, up: way > 0 }] : [];
  });
  return found.length >= TOGETHER ? found : [];
}
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} und ${names.at(-1)}` : names[0]);
/** „Ruhepuls und Hauttemperatur liegen höher, HRV niedriger als sonst.“ */
export function signText(signs: Sign[]): string {
  const up = signs.filter((s) => s.up).map((s) => s.name), down = signs.filter((s) => !s.up).map((s) => s.name);
  return `${[up.length && `${listed(up)} ${up.length > 1 ? "liegen" : "liegt"} höher`, down.length && `${listed(down)} ${up.length ? "" : "liegt "}niedriger`].filter(Boolean).join(", ")} als sonst, schon die zweite Nacht. Das kann an hartem Training, Alkohol, wenig Schlaf oder einem beginnenden Infekt liegen. Lass es ruhig angehen. Keine Diagnose.`;
}
