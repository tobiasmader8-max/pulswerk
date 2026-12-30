import { shiftDay, type DayKey } from "./model";

/** Glatte Striche für die Achse, höchstens fünf Schritte. Zeiten zählen in Minuten und teilen sich in halbe und ganze Stunden. */
export function niceTicks(low: number, high: number, time = false): number[] {
  const steps = time ? [15, 30, 60, 120, 240, 480] : [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const fit = (s: number) => [Math.floor(low / s + 1e-9), Math.ceil(high / s - 1e-9)], step = steps.find((s) => { const [a, b] = fit(s); return b - a <= 5; }) ?? steps.at(-1)!, [a, b] = fit(step);
  return Array.from({ length: Math.max(1, b - a) + 1 }, (_, i) => Math.round((a + i) * step * 10) / 10);
}

/** Achse für Summen in Minuten: immer vier gleiche Schritte ab null. */
export function sumTicks(high: number): number[] {
  const top = [30, 60, 120, 180, 240, 360, 480, 600, 720, 960, 1200, 1440, 1920, 2400, 3600].find((t) => t >= high) ?? Math.ceil(high / 960) * 960;
  return [0, 1, 2, 3, 4].map((i) => (top / 4) * i);
}

/** Der Monat, `back` Monate vor dem des Tages. */
export const monthOf = (key: DayKey, back: number) => { const [year, month] = key.split("-").map(Number); return new Date(year, month - 1 - back, 1).toLocaleDateString("de-DE", { month: "short" }).replace(".", "").slice(0, 3); };

export const BLOCK = 30, BLOCKS = 6;
export type Block = { from: DayKey; to: DayKey; month: string; mean: number | null };
/** Ein halbes Jahr in sechs gleich langen Teilen. So hat jeder gleich viele Tage, auch der laufende. Der letzte trägt den Monat seiner Mitte, die davor zählen zurück. */
export function blocksOf(values: { key: DayKey; value: number | null }[]): Block[] {
  const start = values[0].key, latest = shiftDay(start, BLOCK * 5.5);
  return Array.from({ length: BLOCKS }, (_, i) => {
    const known = values.slice(i * BLOCK, (i + 1) * BLOCK).flatMap((v) => v.value ?? []);
    return { from: shiftDay(start, i * BLOCK), to: shiftDay(start, (i + 1) * BLOCK - 1), month: monthOf(latest, 5 - i), mean: known.length < 5 ? null : known.reduce((a, b) => a + b, 0) / known.length };
  });
}
