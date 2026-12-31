import { itemsOf } from "./activities";
import { recordsOf, topStrain } from "./records";
import { weekAge } from "./age";
import { clock, dateShort, dayName, fine, hours, num, span } from "./format";
import { stressOf, vitals, type Day } from "./metrics";
import { shiftDay, type Data, type DayKey, type Profile } from "./model";
import { describeWorkout } from "./readings";
import { nameOf, sportOf } from "./sports";
import { weightTrend } from "./weight";

/** Was gerade offen ist, damit der Coach darüber spricht statt über irgendetwas. `id` wechselt mit Seite und Tag. */
export type Focus = { id: string; title: string; facts: string };

const list = (v: (string | false | null | undefined)[]) => v.filter(Boolean).join("\n");
const mean = (v: (number | null | undefined)[]) => { const n = v.flatMap((x) => x ?? []); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; };
const FACTOR: Record<string, string> = { hrv: "HRV", rhr: "Ruhepuls", sleep: "Schlafwert", temperature: "Hauttemperatur", breath: "Atemfrequenz", spo2: "Blutsauerstoff" };
const VITAL: Record<string, string> = { hrv: "HRV", rhr: "Ruhepuls", breath: "Atemfrequenz", spo2: "Blutsauerstoff", temperature: "Hauttemperatur" };
type Show = [name: string, pick: (d: Day) => number | null | undefined, format: (v: number) => string];
const pc = (v: number) => `${num(v)} %`, hm = (v: number) => `${hours(v)} h`;
const VALUES: Record<string, Show> = {
  erholung: ["Erholung", (d) => d.recovery?.score, pc], last: ["Belastung, von 0 bis 21", (d) => d.strain, (v) => num(v, 1)], zonen13: ["Zeit in Pulszone 1 bis 3", (d) => (d.strain === null ? null : d.zones[1] + d.zones[2] + d.zones[3]), hm], zonen45: ["Zeit in Pulszone 4 und 5", (d) => (d.strain === null ? null : d.zones[4] + d.zones[5]), hm], kraft: ["Krafttraining", (d) => d.workouts.reduce((n, w) => n + (w.workout.sport === "strength" ? w.stats.active / 60 : 0), 0), hm],
  training: ["Trainingszeit", (d) => d.workouts.reduce((n, w) => n + w.stats.active / 60, 0), hm],
  hrv: ["HRV", (d) => d.sleep?.hrv, (v) => `${fine(v)} ms`], rhr: ["Ruhepuls", (d) => d.sleep?.rhr, (v) => `${fine(v)} bpm`], breath: ["Atemfrequenz", (d) => d.sleep?.breath, (v) => `${num(v, 1)} pro Minute`],
  spo2: ["Blutsauerstoff", (d) => d.sleep?.spo2, (v) => `${fine(v)} %`], temperature: ["Hauttemperatur", (d) => d.sleep?.temperature, (v) => `${num(v, 2)} °C`], asleep: ["Schlafdauer", (d) => d.sleep?.asleep, hm], steps: ["Schritte", (d) => d.steps, (v) => num(v)], kalorien: ["Kalorienverbrauch, geschätzt", (d) => d.kcal, (v) => `${num(v)} kcal`],
  schlafwert: ["Schlafwert", (d) => d.sleepScore, pc], dauer: ["Schlafdauer", (d) => d.sleep?.asleep, hm], bedarf: ["Anteil des Schlafbedarfs, der geschlafen wurde", (d) => d.covered, pc], erholsam: ["Erholsamer Schlaf, also Tief und REM", (d) => d.sleep && d.sleep.night.minutes.tief + (d.sleep.night.minutes.rem ?? 0), hm],
  konstanz: ["Schlafkonstanz, 100 % heißt immer dieselben Zeiten", (d) => d.rhythm, pc], bett: ["Zeit im Bett", (d) => d.sleep && (d.sleep.night.end - d.sleep.night.start) / 60, hm], effizienz: ["Schlafeffizienz", (d) => d.sleep?.efficiency, pc], abfall: ["Pulsabfall im Schlaf gegenüber dem Tag", (d) => d.dip, pc], nachtstress: ["Anteil der Nacht mit hohem Stress, ab 2 von 3 wie im Stressmonitor", (d) => d.nightStress?.hoch, pc], mangel: ["Schlafmangel je Nacht", (d) => d.shortfall, hm],
};

/** Wert des Tages, die Woche davor einzeln und die Schnitte zum Vergleich. */
function trend([name, pick, format]: Show, day: Day, days: Map<DayKey, Day>) {
  const past = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => days.get(shiftDay(day.key, -from - i))), say = (v: number | null | undefined) => (v == null ? "-" : format(v)), week = past(0, 6), v = pick(day);
  return `${name}: ${say(v)} am ${day.key}. Letzte 7 Tage, ältester zuerst: ${week.map((d) => say(d && pick(d))).reverse().join(", ")}. Schnitt 7 Tage ${say(mean(week.map((d) => d && pick(d))))}, 7 Tage davor ${say(mean(past(7, 13).map((d) => d && pick(d))))}, 30 Tage davor ${say(mean(past(1, 30).map((d) => d && pick(d))))}.`;
}

/** Wozu der Coach auf der offenen Seite seine Meinung sagt, im Satz nach „zu“. */
const ABOUT: Record<string, string> = {
  schlaf: "meinem Schlaf", erholung: "meiner Erholung", belastung: "meiner Belastung", stress: "meinem Stress", gesundheit: "meinen Nachtwerten", alter: "meinem Körperalter", gewicht: "meinem Gewicht", profil: "meinen Bestwerten", aktivitaeten: "meinen Aktivitäten", tagebuch: "meinem Tagebuch", einfluss: "meinen Gewohnheiten", plan: "meinem Plan", schlafplaner: "meinem Schlafplan", ausblick: "meinem Ausblick",
  last: "meiner Belastung", zonen13: "meiner Zeit in Zone 1 bis 3", zonen45: "meiner Zeit in Zone 4 und 5", kraft: "meinem Krafttraining", training: "meiner Trainingszeit", hrv: "meiner HRV", rhr: "meinem Ruhepuls", breath: "meiner Atemfrequenz", spo2: "meinem Blutsauerstoff", temperature: "meiner Hauttemperatur", asleep: "meiner Schlafdauer", steps: "meinen Schritten", kalorien: "meinem Kalorienverbrauch",
  schlafwert: "meinem Schlafwert", dauer: "meiner Schlafdauer", bedarf: "meinem Schlafbedarf", erholsam: "meinem erholsamen Schlaf", konstanz: "meiner Schlafkonstanz", bett: "meiner Zeit im Bett", effizienz: "meiner Schlafeffizienz", abfall: "meinem Pulsabfall", nachtstress: "meinem Stress im Schlaf", mangel: "meinem Schlafmangel",
};
const LASTING = ["gewicht", "profil", "aktivitaeten", "plan", "einfluss"];
/** Der eine Vorschlag, der immer zur offenen Seite passt. `title` ist der Name der Aktivität. */
export function opinionOf(path: string, title: string, day: DayKey, today: DayKey): string {
  const [name, id = ""] = path.split("/"), when = day === today || LASTING.includes(name) ? "" : day === shiftDay(today, -1) ? " von gestern" : ` vom ${dateShort(day)}`;
  if (name === "training" && id) return `Was sagst du zu dieser Aktivität: ${title}?`;
  const what = ABOUT[name === "wert" ? id : name];
  return what ? `Was sagst du zu ${what}${when}?` : when ? `Was sagst du zu dem Tag${when}?` : "Was sagst du zu meinem Tag?";
}

export function focusOf(path: string, day: Day, days: Map<DayKey, Day>, data: Data, p: Profile, today: DayKey): Focus {
  const [name, id = ""] = path.split("/"), s = day.sleep, on = dayName(day.key), at = (title: string, ...facts: (string | false | null | undefined)[]): Focus => ({ id: `${path}@${day.key}`, title: ["Heute", "Gestern"].includes(on) ? `${title}, ${on.toLowerCase()}` : `${title}, ${on}`, facts: list([`Angezeigter Tag: ${day.key}${day.key === today ? ", also heute" : ""}.`, ...facts]) });
  const t = (key: string) => trend(VALUES[key], day, days);
  if (name === "schlaf") return at("Schlaf", s && `Nacht ${clock(s.night.start)} bis ${clock(s.night.end)}, wach ${span(s.awake)}, Leicht ${span(s.night.minutes.leicht)}, Tief ${span(s.night.minutes.tief)}, REM ${s.night.minutes.rem === null ? "-" : span(s.night.minutes.rem)}.`, s && `Bedarf ${hours(day.need)} h = Grundbedarf ${hours(day.needs.goal)} + Belastung ${day.needs.strain} min + Schlafmangel ${day.needs.debt} min${day.needs.nap ? ` - Schlaf am Tag ${day.needs.nap} min` : ""}.`, ...["dauer", "schlafwert", "konstanz", "effizienz", "erholsam", "nachtstress"].map(t));
  if (name === "erholung") return at("Erholung", day.recovery && `Beiträge zur Erholung, Punkte von 0 bis 100 und Gewicht: ${day.recovery.contributors.map((c) => `${FACTOR[c.factor]} ${num(c.score)} Punkte (Gewicht ${c.weight})`).join(", ")}.`, trend(["Erholung", (d) => d.recovery?.score, pc], day, days), t("hrv"), t("rhr"));
  if (name === "belastung") return at("Belastung", `Minuten in Zone 0 bis 5: ${day.zones.map((z) => num(z)).join(" / ")}.`, trend(["Belastung von 0 bis 21", (d) => d.strain, (v) => num(v, 1)], day, days), day.workouts.length > 0 && `Aktivitäten: ${day.workouts.map(({ workout: w, stats: x }) => `${nameOf(w)} ${span(x.active / 60)}, Belastung ${x.strain === null ? "-" : num(x.strain, 1)}`).join("; ")}.`, t("steps"));
  if (name === "wert" && VALUES[id]) return at(VALUES[id][0].split(",")[0], t(id));
  if (name === "training") {
    const item = [...days.values()].flatMap((d) => d.workouts).find((w) => w.workout.id === id);
    if (item) return { id: path, title: nameOf(item.workout), facts: describeWorkout(item, days) };
  }
  if (name === "gesundheit") return at("Health Monitor", `Nachtwerte mit normaler Spanne: ${vitals(s, [...days.values()].filter((d) => d.key < day.key && d.key > shiftDay(day.key, -61)).flatMap((d) => d.sleep ?? [])).map((v) => `${VITAL[v.id]} ${v.value === null ? "-" : num(v.value, 1)}${v.range ? ` (normal ${num(v.range[0], 1)} bis ${num(v.range[1], 1)})` : ""}`).join(", ")}.`, t("hrv"), t("rhr"));
  if (name === "stress") { const x = stressOf(day, data); return at("Stress", x.average !== null && `Stress von 0 bis 3: im Schnitt ${num(x.average, 1)}, Minuten niedrig ${x.minutes.niedrig}, mittel ${x.minutes.mittel}, hoch ${x.minutes.hoch}. Je Stunde: ${Array.from({ length: 24 }, (_, h) => { const v = mean(x.points.slice(h * 6, h * 6 + 6)); return v === null ? null : `${h} Uhr ${num(v, 1)}`; }).filter(Boolean).join(", ")}.`); }
  if (name === "alter") { const a = weekAge(days, day.key, p); return at("Körperalter", a.age !== null && `Körperalter ${num(a.age, 1)}, Unterschied zum echten Alter ${num(a.delta ?? 0, 1)} Jahre, Alterungsfaktor ${a.pace === null ? "-" : num(a.pace, 1)}.`); }
  if (name === "gewicht") { const w = Object.entries(data.weights).sort().slice(-10), slope = weightTrend(data.weights, today); return { id: `${path}@${today}`, title: "Gewicht", facts: list([w.length > 0 && `Letzte Einträge: ${w.map(([k, v]) => `${k} ${num(v, 1)} kg`).join(", ")}.`, slope !== null && `Trend ${num(slope, 1)} kg je Woche.`]) }; }
  if (name === "profil") { const top = topStrain(days.values()); return { id: `${path}@${today}`, title: "Mein Profil", facts: list([!!top && `Höchste Belastung eines Tages ${num(top.value, 1)} am ${top.day}, ${top.level} oder mehr an ${top.times} von ${top.of} Tagen.`, `Bestwerte je Sportart: ${recordsOf(itemsOf(days)).map((s) => `${sportOf(s.sport).name} ${s.count} Mal: ${s.best.map((b) => ({ tempo: `schnellster Kilometer ${span(b.value / 60)}`, strecke: `längste Strecke ${num(b.value / 1000, 1)} km`, aufstieg: `meiste Höhenmeter ${num(b.value)}`, dauer: `längste Dauer ${span(b.value / 60)}`, belastung: `höchste Belastung ${num(b.value, 1)}` })[b.kind]).join(", ")}`).join("; ") || "noch keine"}.`]) }; }
  if (name === "aktivitaeten") return { id: `${path}@${today}`, title: "Aktivitäten", facts: `Die Übersicht aller Aktivitäten. In den letzten 28 Tagen: ${[...days.values()].filter((d) => d.key > shiftDay(today, -28)).flatMap((d) => d.workouts.map(({ workout: w, stats: x }) => `${d.key} ${nameOf(w)} ${span(x.active / 60)}${x.strain === null ? "" : ` Belastung ${num(x.strain, 1)}`}`)).slice(-30).join("; ") || "keine"}.` };
  return { ...at("Dein Tag"), id: `@${day.key}` };
}
