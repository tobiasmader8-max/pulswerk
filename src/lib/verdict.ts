import { fine, num, span } from "./format";
import type { Contributor, Factor, Recovery, Vital } from "./metrics";

const WORD: Record<Factor, { name: string; say: (v: number) => string }> = {
  hrv: { name: "Deine HRV", say: (v) => `${fine(v)} ms` }, rhr: { name: "Dein Ruhepuls", say: (v) => `${fine(v)} bpm` }, sleep: { name: "Dein Schlafwert", say: (v) => num(v) }, balance: { name: "Dein Schlafmangel", say: (v) => span(v) },
  temperature: { name: "Deine Hauttemperatur", say: (v) => `${num(v, 2)} °C` }, breath: { name: "Deine Atemfrequenz", say: (v) => `${num(v, 1)} pro Minute` }, load: { name: "Deine Belastung am Vortag", say: (v) => num(v, 1) }, spo2: { name: "Dein Blutsauerstoff", say: (v) => `${fine(v)} %` },
};
/** Eine ganz normale Nacht ergibt rund 80 Punkte. */
const NORMAL = 80;
/** Der Wert, der die Erholung heute am stärksten von einer normalen Nacht wegzieht. */
export const mover = (r: Recovery): Contributor | null => r.contributors.reduce<Contributor | null>((best, c) => (!best || Math.abs(c.score - NORMAL) * c.weight > Math.abs(best.score - NORMAL) * best.weight ? c : best), null);

/** Ein Satz dazu, was die Erholung heute bestimmt, mit Zahl und dem Üblichen daneben. */
export function verdict(r: Recovery, vitals: Vital[]): string | null {
  const c = mover(r);
  if (!c) return null;
  const { name, say } = WORD[c.factor], range = vitals.find((v) => v.id === c.factor)?.range, off = c.score - NORMAL;
  const where = range ? (c.value < range[0] ? `liegt unter deiner normalen Spanne von ${say(range[0])} bis ${say(range[1])}` : c.value > range[1] ? `liegt über deiner normalen Spanne von ${say(range[0])} bis ${say(range[1])}` : `liegt in deiner normalen Spanne von ${say(range[0])} bis ${say(range[1])}`) : c.usual !== null ? `steht neben üblichen ${say(c.usual)}` : "";
  return `${name} (${say(c.value)}) ${where && `${where} und `}${off >= 5 ? "hebt deine Erholung am stärksten" : off <= -5 ? "drückt deine Erholung am stärksten" : "hält deine Erholung auf normalem Niveau"}.`;
}
