import { fine, num, span } from "./format";
import { NORMAL, sleepInput, sleepLosses, type Contributor, type Day, type Factor, type Recovery, type Vital } from "./metrics";

const WORD: Record<Factor, { name: string; say: (v: number) => string }> = {
  hrv: { name: "Deine HRV", say: (v) => `${num(v)} ms` }, rhr: { name: "Dein Ruhepuls", say: (v) => `${num(v)} bpm` }, sleep: { name: "Dein Schlafwert", say: (v) => `${num(v)} %` },
  temperature: { name: "Deine Hauttemperatur", say: (v) => `${num(v, 2)} °C` }, breath: { name: "Deine Atemfrequenz", say: (v) => `${num(v, 1)} pro Minute` }, spo2: { name: "Dein Blutsauerstoff", say: (v) => `${fine(v)} %` },
};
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

/** Was die Nacht am stärksten gebremst hat und was heute Abend hilft. `bed` ist die Bettzeit für heute in Minuten ab Mitternacht, null bei früheren Tagen. */
export function sleepVerdict(day: Pick<Day, "sleep" | "need" | "sleepScore" | "nightStress" | "rhythm" | "dip">, bed: number | null): { title: string; text: string } | null {
  const s = day.sleep;
  if (!s) return null;
  const at = bed === null ? null : `${Math.floor(bed / 60)}:${String(bed % 60).padStart(2, "0")} Uhr`, missing = day.need - s.asleep, high = day.nightStress?.hoch ?? 0, lost = sleepLosses(sleepInput(s, day)), good = s.efficiency >= 88 && high < 10 && lost.deep + lost.rem + lost.dip < 14;
  // Jeweils ab 0 auffällig, ab etwa 1 deutlich.
  const causes = [
    { size: (missing - 20) / 90, title: at ? `Heute um ${at} ins Bett` : "Zu kurz geschlafen", text: `Dir fehlte Schlaf (${span(missing)}) zu deinem Bedarf von ${span(day.need)}.${good ? " Die Qualität war gut." : ""}` },
    { size: (high - 10) / 15, title: at ? "Heute Abend früh zur Ruhe kommen" : "Unruhige Nacht", text: `Dein Körper hatte viel hohen Stress (${num(high)} % der Nacht). Spätes Essen, Alkohol oder hartes Training am Abend können das auslösen.` },
    { size: s.efficiency === null ? 0 : (88 - s.efficiency) / 10, title: at ? "Heute Abend ruhig ausklingen lassen" : "Oft wach gelegen", text: `Du lagst länger wach (${span(s.awake)}) und hast ${num(s.efficiency ?? 0)} % der Zeit im Bett geschlafen.` },
    { size: (lost.deep - 8) / 9, title: at ? "Heute Abend ohne Alkohol und spätes Essen" : "Wenig Tiefschlaf", text: `Du hattest nur ${span(s.night.minutes.tief)} Tiefschlaf. Ein kühles, dunkles Zimmer und kein Alkohol am Abend helfen am meisten.` },
    { size: day.dip === null ? 0 : (lost.dip - 9) / 8, title: at ? "Heute Abend früh zur Ruhe kommen" : "Puls blieb hoch", text: `Dein Puls sank im Schlaf nur um ${num(day.dip ?? 0)} %. Spätes Essen, Alkohol oder hartes Training am Abend können das auslösen.` },
    { size: day.rhythm === null ? 0 : (70 - day.rhythm) / 20, title: at ? `Heute um ${at} ins Bett, morgen wie üblich auf` : "Ungewohnte Schlafzeiten", text: `Deine Schlafzeiten wichen stark von den Nächten davor ab (Konstanz ${num(day.rhythm ?? 0)} %).` },
  ].filter((c) => c.size > 0).sort((a, b) => b.size - a.size);
  return causes[0] ?? { title: at ? `Weiter so, heute um ${at} ins Bett` : "Guter Schlaf", text: `Du hast genug geschlafen (${span(s.asleep)})${good ? " und die Qualität war gut" : ""}.` };
}
