import { clock } from "./format";
import type { Day } from "./metrics";
import type { Weights } from "./model";

/** Tageswerte als Tabelle für Excel und Numbers: Strichpunkt, Komma als Dezimalzeichen. */
export function daysCsv(days: Map<string, Day>, weights: Weights = {}): string {
  const n = (x: number | null | undefined, digits = 0) => (x == null ? "" : x.toFixed(digits).replace(".", ","));
  const head = ["Tag", "Erholung", "Schlafwert", "Schlaf min", "Bedarf min", "Eingeschlafen", "Aufgewacht", "HRV ms", "Ruhepuls", "Atmung", "Sauerstoff", "Hauttemperatur", "Belastung", "Schritte", "Zone 1 min", "Zone 2 min", "Zone 3 min", "Zone 4 min", "Zone 5 min", "Aktivitäten", "Gewicht kg"];
  const rows = [...days.values()].map((d) => { const s = d.sleep; return [d.key, n(d.recovery?.score), n(d.sleepScore), n(s?.asleep), n(d.need), s ? clock(s.night.start) : "", s ? clock(s.night.end) : "", n(s?.hrv, 1), n(s?.rhr, 1), n(s?.breath, 2), n(s?.spo2, 1), n(s?.temperature, 2), n(d.strain, 1), n(d.steps), ...d.zones.slice(1).map((z) => n(z, 2)), String(d.workouts.length), n(weights[d.key], 1)]; });
  // Das Zeichen am Anfang sagt Excel, dass Umlaute folgen.
  return `\uFEFF${[head, ...rows].map((r) => r.join(";")).join("\r\n")}\r\n`;
}
/** Teilt eine Datei oder lädt sie herunter. Falsch heißt abgebrochen. */
export async function handOver(file: File): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if ((e as Error).name === "AbortError") return false; throw e; }
  }
  const a = document.createElement("a"), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
