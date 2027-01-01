import { local } from "./zone";
import { describe, type Source } from "./coach";
import { answerOf, behavior, idsOf } from "./behaviors";
import { focusOf } from "./focus";
import { clock, hours, num } from "./format";
import { knownText } from "./knowledge";
import { journalOf, loadMeals } from "./meals";
import { weekOf, type Day } from "./metrics";
import { shiftDay, type Data, type DayKey, type Profile } from "./model";
import { describeWorkout } from "./readings";
import { nameOf } from "./sports";

type Own = { days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean };
const mean = (v: (number | null | undefined)[]) => { const n = v.flatMap((x) => x ?? []); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; };
const v = (x: number | null | undefined, digits = 0) => (x == null ? "-" : num(x, digits)), hm = (x: number | null | undefined) => (x == null ? "-" : hours(x));
const WEEKDAY = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], weekday = (key: DayKey) => WEEKDAY[new Date(`${key}T12:00`).getDay()];
const isKey = (x: unknown): x is DayKey => typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(Date.parse(x));

/** Alle Tageswerte in fester Reihenfolge: Name, Wert, Anzeige. */
const COLUMNS: [string, (d: Day) => number | null | undefined, (x: number | null | undefined) => string][] = [
  ["Erholung %", (d) => d.recovery?.score, v], ["HRV ms", (d) => d.sleep?.hrv, (x) => v(x, 1)], ["Ruhepuls", (d) => d.sleep?.rhr, (x) => v(x, 1)], ["Atmung/min", (d) => d.sleep?.breath, (x) => v(x, 1)], ["Hauttemperatur °C", (d) => d.sleep?.temperature, (x) => v(x, 1)], ["Sauerstoff %", (d) => d.sleep?.spo2, (x) => v(x, 1)],
  ["Schlaf h:min", (d) => d.sleep?.asleep, hm], ["Bedarf", (d) => (d.sleep ? d.need : null), hm], ["Tief", (d) => d.sleep?.night.minutes.tief, hm], ["REM", (d) => d.sleep?.night.minutes.rem, hm], ["Schlafwert %", (d) => d.sleepScore, v], ["Pulsabfall %", (d) => d.dip, v], ["Schlafkonstanz %", (d) => d.rhythm, v],
  ["Belastung 0-21", (d) => d.strain, (x) => v(x, 1)], ["Schritte", (d) => d.steps, v], ["Verbrauch kcal", (d) => d.kcal, v], ["Training min", (d) => d.workouts.reduce((n, w) => n + w.stats.active / 60, 0), v],
];
function table(list: Day[], eaten: (d: DayKey) => number | undefined): string {
  const food = list.some((d) => eaten(d.key)), cols: typeof COLUMNS = food ? [...COLUMNS, ["Gegessen kcal", (d) => eaten(d.key), v]] : COLUMNS;
  const kind = list.length <= 16 ? "Tag" : list.length <= 112 ? "Woche ab" : "Monat", groups = new Map<string, Day[]>();
  for (const d of list) { const k = kind === "Tag" ? `${weekday(d.key)} ${d.key}` : kind === "Monat" ? d.key.slice(0, 7) : weekOf(d.key)[0]; groups.set(k, [...(groups.get(k) ?? []), d]); }
  return [`${kind === "Tag" ? "Je Tag" : `Schnitt je Tag, zusammengefasst nach ${kind === "Monat" ? "Monaten" : "Wochen"}`}. "-" heißt nicht gemessen.`, [kind, ...cols.map((c) => c[0])].join(" | "), ...[...groups].slice(-24).map(([k, g]) => [k, ...cols.map(([, pick, show]) => show(mean(g.map(pick))))].join(" | "))].join("\n");
}
/** Zusammengefasst je Stunde, nur Stunden mit Messung. */
const perHour = (day: Day, data: Data) => Array.from({ length: Math.round((day.end - day.start) / 3600) }, (_, h) => {
  const from = day.start + h * 3600, pulse = data.minutes.pulse(from, from + 3540).map((p) => p[1]);
  let steps = 0;
  for (let t = from; t < from + 3600; t += 60) steps += data.minutes.steps(t);
  return pulse.length ? `${clock(from).slice(0, 2)} Uhr ${num(steps)} Schritte, Puls ${num(mean(pulse)!)}` : null;
}).filter(Boolean).join("; ");

const KINDS = ["tage", "tag", "aktivitaeten", "tagebuch", "gewicht", "bestwerte"] as const;
/** So darf die KI selbst nachschauen. Gerechnet wird hier auf dem Gerät, hinaus geht nur das Ergebnis. */
export const TOOL = {
  type: "function", function: {
    name: "nachschauen", description: "Liest gespeicherte Werte der Person aus der App, auch ältere. Nutze es, bevor du sagst, dass dir ein Wert fehlt, und statt die Person nach Messwerten zu fragen.",
    parameters: { type: "object", required: ["was"], properties: {
      was: { type: "string", enum: KINDS, description: "tage: alle Tageswerte eines Zeitraums, lange Zeiträume als Schnitt je Woche oder Monat. tag: ein Tag ganz genau, mit Schritten und Puls je Stunde, Stress, Schlafphasen, Aktivitäten. aktivitaeten: Trainings mit Zeiten und Werten. tagebuch: Antworten je Tag. gewicht: Einträge. bestwerte: Rekorde." },
      von: { type: "string", description: "Erster Tag, JJJJ-MM-TT" }, bis: { type: "string", description: "Letzter Tag, JJJJ-MM-TT" }, sportart: { type: "string", description: "Nur bei aktivitaeten, etwa Laufen" },
    } },
  },
};
/** Beantwortet eine solche Abfrage. Unpassende Angaben fallen auf die letzten zwei Wochen zurück, die Antwort nennt immer ihren Zeitraum. */
export function lookUp({ days, data, profile, today, demo }: Own, args: unknown): string {
  const a = (args ?? {}) as Record<string, unknown>, first = [...days.keys()][0] ?? today, was = KINDS.find((k) => k === a.was) ?? "tage";
  const within = (k: DayKey) => (k > today ? today : k < first ? first : k), wide = was === "aktivitaeten" || was === "tagebuch" ? 29 : was === "gewicht" ? 180 : 13;
  const b = within(isKey(a.bis) ? a.bis : isKey(a.von) && was === "tag" ? a.von : today), from = was === "tag" ? (isKey(a.von) ? within(a.von) : b) : within(isKey(a.von) ? a.von : shiftDay(b, -wide)), [von, bis] = from <= b ? [from, b] : [b, from];
  const list = [...days.values()].filter((d) => d.key >= von && d.key <= bis), head = `Zeitraum ${von} bis ${bis}. Daten gibt es ab ${first}.`, meals = demo ? null : loadMeals()?.meals, eaten = (k: DayKey) => meals?.[k]?.kcal, diary = journalOf(data);
  const tags = (k: DayKey) => { const t = diary[k]; return t ? idsOf(t).flatMap((id) => { const x = answerOf(t, id); return x === null ? [] : [`${behavior(id).name}: ${x ? "ja" : "nein"}`]; }).join(", ") || "nichts davon" : "nicht ausgefüllt"; };
  if (was === "bestwerte") return focusOf("profil", days.get(today)!, days, data, profile, today).facts;
  if (was === "gewicht") { const w = Object.entries(data.weights).filter(([k]) => k >= von && k <= bis).sort(); return `${head}\n${w.length > 60 ? `Nur die letzten 60 von ${w.length}. Erster Eintrag ${w[0][0]} ${num(w[0][1], 1)} kg.\n` : ""}${w.slice(-60).map(([k, x]) => `${k} ${num(x, 1)} kg`).join("; ") || "Keine Einträge."}`; }
  if (was === "tagebuch") return `${head}\n${list.filter((d) => diary[d.key]).slice(-45).map((d) => `${d.key}: ${tags(d.key)}`).join("\n") || "Keine Einträge."}`;
  if (was === "aktivitaeten") {
    const wish = typeof a.sportart === "string" ? a.sportart.trim().toLowerCase() : "", all = list.flatMap((d) => d.workouts.map((w) => ({ ...w, day: d.key }))).filter((w) => !wish || nameOf(w.workout).toLowerCase().includes(wish)), count = new Map<string, [number, number, number]>();
    for (const w of all) { const n = nameOf(w.workout), c = count.get(n) ?? [0, 0, 0]; count.set(n, [c[0] + 1, c[1] + w.stats.active / 60, c[2] + (w.workout.distance ?? 0)]); }
    return [head, all.length ? `Zusammen: ${[...count].map(([n, [k, min, m]]) => `${n} ${k} Mal, ${hours(min)} h${m ? `, ${num(m / 1000, 1)} km` : ""}`).join("; ")}.` : "Keine Aktivität in diesem Zeitraum.",
      ...(all.length > 25 ? ["Einzeln nur die letzten 25:"] : []), ...all.sort((x, y) => x.workout.start - y.workout.start).slice(-25).map(({ workout: w, stats: s, day }) => `${weekday(day)} ${day} ${clock(w.start)} ${nameOf(w)} ${num(s.active / 60)} min${w.distance ? ` ${num(w.distance / 1000, 1)} km` : ""}, Belastung ${v(s.strain, 1)}, Puls ${v(s.average)}/${v(s.peak)}${s.kcal === null ? "" : `, ${num(s.kcal)} kcal`}${s.ride?.average != null ? `, ${num(s.ride.average)} Watt` : ""}`)].join("\n");
  }
  if (was === "tag") {
    const d = days.get(von);
    if (!d) return `${head}\nZu diesem Tag gibt es keine Daten.`;
    const page = (p: string) => focusOf(p, d, days, data, profile, today).facts.split("\n").slice(1).filter((l) => !/^\S.*Letzte 7 Tage/.test(l)).join("\n");
    return [`${weekday(d.key)} ${d.key}${d.key === today ? ", heute, läuft noch" : ""}.`, COLUMNS.map(([n, pick, show]) => `${n} ${show(pick(d))}`).join(", ") + (eaten(d.key) ? `, Gegessen ${num(eaten(d.key)!)} kcal` : "") + ".", page("schlaf"), page("erholung"), page("stress"), `Minuten in Zone 0 bis 5: ${d.zones.map((z) => num(z)).join(" / ")}.`,
      ...d.workouts.map((w) => describeWorkout(w, new Map([[d.key, d]])).split("\n")[0].replace("Die Aktivität, um die es geht: ", `Aktivität ${clock(w.workout.start)} bis ${clock(w.workout.end)}: `)), ...(d.small.length ? [`Kurze Bewegungen: ${d.small.map((w) => `${nameOf(w.workout)} ${clock(w.workout.start)}, ${num(w.stats.active / 60)} min`).join("; ")}.`] : []), `Tagebuch: ${tags(d.key)}.`, `Je Stunde: ${perHour(d, data) || "keine Messung"}.`].filter(Boolean).join("\n");
  }
  return `${head}\n${table(list, eaten)}`;
}

/** Was sich aus allen Daten über die Person sagen lässt: seit wann, Monate im Vergleich, Sportarten mit ihren üblichen Tagen, Schlafzeiten. */
export function portrait(days: Map<DayKey, Day>, today: DayKey): string {
  const all = [...days.values()], measured = all.filter((d) => d.sleep || d.strain !== null), months = new Map<string, Day[]>();
  if (!measured.length) return "";
  for (const d of measured) months.set(d.key.slice(0, 7), [...(months.get(d.key.slice(0, 7)) ?? []), d]);
  const recent = all.filter((d) => d.key > shiftDay(today, -90)), sports = new Map<string, { n: number; min: number; days: number[]; hours: number[] }>();
  for (const { workout: w, stats: s } of recent.flatMap((d) => d.workouts)) { const x = sports.get(nameOf(w)) ?? { n: 0, min: 0, days: Array<number>(7).fill(0), hours: [] }, at = local(w.start); x.n++; x.min += s.active / 60; x.days[at.getDay()]++; x.hours.push(at.getHours()); sports.set(nameOf(w), x); }
  const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)], nights = recent.flatMap((d) => d.sleep ?? []), time = (m: number) => `${Math.floor((((m % 1440) + 1440) % 1440) / 60)}:${String(Math.round(m) % 60).padStart(2, "0")}`;
  // Vom Mittag aus gezählt, damit Zeiten um Mitternacht nebeneinander liegen.
  const minute = (t: number) => { const d = local(t); return (d.getHours() * 60 + d.getMinutes() + 720) % 1440; }, usual = (pick: (n: (typeof nights)[number]) => number) => time(middle(nights.map((n) => minute(pick(n)))) + 720);
  return [`Daten seit ${measured[0].key}, ${measured.length} Tage.`,
    ...(months.size > 1 ? [`Schnitt je Monat (Erholung %, HRV ms, Ruhepuls, Schlaf h:min, Belastung, Schritte): ${[...months].slice(-6).map(([m, g]) => `${m}: ${v(mean(g.map((d) => d.recovery?.score)))}, ${v(mean(g.map((d) => d.sleep?.hrv)))}, ${v(mean(g.map((d) => d.sleep?.rhr)))}, ${hm(mean(g.map((d) => d.sleep?.asleep)))}, ${v(mean(g.map((d) => d.strain)), 1)}, ${v(mean(g.map((d) => d.steps)))}`).join("; ")}.`] : []),
    ...(sports.size ? [`Sport der letzten 90 Tage: ${[...sports].sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([n, x]) => { const top = x.days.map((c, i) => [c, i]).filter(([c]) => x.n >= 4 && c >= x.n * 0.3).map(([, i]) => WEEKDAY[i]); return `${n} ${x.n} Mal, im Schnitt ${num(x.min / x.n)} min${top.length ? `, oft ${top.join(" und ")}` : ""}, meist gegen ${middle(x.hours)} Uhr`; }).join("; ")}.`] : []),
    ...(nights.length >= 5 ? [`Übliche Schlafzeit: ${usual((n) => n.night.start)} bis ${usual((n) => n.night.end)}.`] : [])].join("\n");
}

/** Alles, was ein Gespräch über die Person braucht. In den Beispieldaten bleibt das Gemerkte außen vor. */
export function sourceOf(own: Own, page = ""): Source {
  const { days, data, profile, today, demo } = own;
  return {
    facts: () => [demo ? "Achtung: Das sind erfundene Beispieldaten, sag das dazu." : knownText(), portrait(days, today), describe(days, data, profile, today, Date.now() / 1000, 7), page].filter(Boolean).join("\n\n"),
    tool: TOOL, look: (args) => lookUp(own, args), learn: !demo,
  };
}
