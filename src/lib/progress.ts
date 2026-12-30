import { median, type Day } from "./metrics";
import { dayKey, type DayKey } from "./model";
import { steadyParts } from "./vo2max";

/**
 * Fortschritt bei gleichem Puls: Wer fitter wird, läuft bei demselben Puls schneller oder tritt mehr Watt.
 * Es zählen nur gleichmäßige Abschnitte von zwei Minuten, bergauf und bergab ist beim Laufen eingerechnet.
 */
export type ProgressKind = "lauf" | "rad";
export type Progress = { kind: ProgressKind; /** Bei diesem Puls wird verglichen. */ pulse: number; months: { key: string; /** Sekunden je Kilometer oder Watt, null bei zu wenigen Abschnitten. */ value: number | null; count: number }[] };
const SPORTS: Record<ProgressKind, string[]> = { lauf: ["run"], rad: ["spin", "bike"] };
/** So weit darf der Puls eines Abschnitts vom Vergleichspuls abweichen, und so viele braucht ein Monat. */
const NEAR = 12, PARTS = 5;

export function progressOf(days: Map<DayKey, Day>, until: DayKey, rest: number, count = 6): Progress[] {
  const [y, m] = until.split("-").map(Number), keys = Array.from({ length: count }, (_, i) => { const d = new Date(y, m - count + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
  const list = [...days.values()].filter((d) => d.key <= until && d.key.slice(0, 7) >= keys[0]).flatMap((d) => d.workouts.map((w) => w.workout));
  return (["lauf", "rad"] as const).flatMap((kind): Progress[] => {
    const parts = list.filter((w) => SPORTS[kind].includes(w.sport)).flatMap((w) => steadyParts(w).map((p) => ({ ...p, id: w.id, month: dayKey(w.start).slice(0, 7) }))).filter((p) => p.pulse - rest > 30);
    if (parts.length < PARTS) return [];
    const pulse = Math.round(median(parts.map((p) => p.pulse)) / 5) * 5, near = parts.filter((p) => Math.abs(p.pulse - pulse) <= NEAR);
    const months = keys.map((key) => {
      // Leistung wächst etwa im selben Maß wie der Puls über der Ruhe, so lassen sich nahe Pulswerte auf einen umrechnen.
      const own = near.filter((p) => p.month === key), values = own.map((p) => (p.output * (pulse - rest)) / (p.pulse - rest));
      return { key, count: new Set(own.map((p) => p.id)).size, value: values.length < PARTS ? null : kind === "lauf" ? 1000 / median(values) : median(values) };
    });
    return months.some((x) => x.value !== null) ? [{ kind, pulse, months }] : [];
  });
}
