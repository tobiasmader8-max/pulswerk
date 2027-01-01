import { local } from "./zone";
import { journalOf } from "./meals";
import { clock, dayName, fine, hours, num } from "./format";
import { effects, influences } from "./habits";
import { bandOf, sleepPlan, type Day } from "./metrics";
import { dayStart, shiftDay, type Data, type DayKey, type Profile } from "./model";
import { adviceFor, dayOver } from "./rest";
import { nameOf } from "./sports";

/** Ein Punkt im Plan für heute. `to` ist die Seite mit den Einzelheiten. */
export type Step = { id: "training" | "schlaf" | "hebel"; title: string; text: string; to: string };
export type Shift = { id: string; name: string; now: number; usual: number; format: (v: number) => string; good: 1 | -1 | 0; least: number; to: string };
export type Briefing = { steps: Step[]; shifts: Shift[]; questions: string[] };

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const SHIFTS: (Pick<Shift, "id" | "name" | "format" | "good" | "least" | "to"> & { pick: (d: Day) => number | null | undefined; ask: [up: string, down: string] })[] = [
  { id: "erholung", name: "Erholung", format: (v) => `${num(v)} %`, good: 1, least: 3, to: "erholung", pick: (d) => d.recovery?.score, ask: ["Warum erhole ich mich diese Woche besser?", "Warum erhole ich mich diese Woche schlechter?"] },
  { id: "hrv", name: "HRV", format: (v) => `${fine(v)} ms`, good: 1, least: 2, to: "wert/hrv", pick: (d) => d.sleep?.hrv, ask: ["Warum ist meine HRV diese Woche gestiegen?", "Warum ist meine HRV diese Woche gesunken?"] },
  { id: "rhr", name: "Ruhepuls", format: (v) => `${fine(v)} bpm`, good: -1, least: 1, to: "wert/rhr", pick: (d) => d.sleep?.rhr, ask: ["Warum ist mein Ruhepuls diese Woche höher?", "Warum ist mein Ruhepuls diese Woche niedriger?"] },
  { id: "schlaf", name: "Schlaf", format: (v) => `${hours(v)} h`, good: 1, least: 15, to: "schlaf", pick: (d) => d.sleep?.asleep, ask: ["Was bringt mir der längere Schlaf dieser Woche?", "Wie hole ich den fehlenden Schlaf dieser Woche nach?"] },
  { id: "belastung", name: "Belastung", format: (v) => num(v, 1), good: 0, least: 1, to: "belastung", pick: (d) => d.strain, ask: ["Trainiere ich diese Woche zu viel?", "Trainiere ich diese Woche zu wenig?"] },
];
const minutes = (m: number) => { const at = ((Math.round(m) % 1440) + 1440) % 1440; return `${Math.floor(at / 60)}:${String(at % 60).padStart(2, "0")}`; };

/** Die letzten sieben Tage gegen die vier Wochen davor. Der laufende Tag zählt nicht, seine Belastung ist noch unfertig. */
export function shiftsOf(days: Map<DayKey, Day>, today: DayKey): (Shift & { ask: [string, string] })[] {
  const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => days.get(shiftDay(today, -from - i))).filter((d) => d !== undefined), week = span(1, 7), before = span(8, 35);
  return SHIFTS.flatMap(({ pick, ...s }) => {
    const a = week.flatMap((d) => pick(d) ?? []), b = before.flatMap((d) => pick(d) ?? []);
    return a.length < 3 || b.length < 7 ? [] : [{ ...s, now: mean(a), usual: mean(b) }];
  });
}

/** Was der Coach ohne KI sagen kann, allein aus den Werten auf dem Gerät. */
export function briefing(days: Map<DayKey, Day>, data: Data, p: Profile, today: DayKey, now = Date.now() / 1000): Briefing {
  const day = days.get(today), steps: Step[] = [], questions: string[] = [], advice = day && adviceFor(day, days, now), score = day?.recovery?.score ?? null;
  if (advice) steps.push({ id: "training", title: advice.title, text: advice.text, to: "belastung" });
  const night = sleepPlan(days, p, data.journal, today);
  const at = local(now), clockNow = at.getHours() * 60 + at.getMinutes(), late = night !== null && dayOver(now) && (clockNow - night.bed + 1440) % 1440 < 720;
  if (night && late) steps.push({ id: "schlaf", title: "Jetzt ins Bett", text: `Deine empfohlene Bettzeit war ${minutes(night.bed)} Uhr. Bis ${minutes(night.wake)} Uhr sind es noch ${hours((night.wake - clockNow + 1440) % 1440)} Stunden.`, to: "schlafplaner" });
  else if (night) steps.push({ id: "schlaf", title: `Um ${minutes(night.bed)} Uhr ins Bett`, text: `So kommst du bis ${minutes(night.wake)} Uhr auf etwa ${hours(night.asleep)} Stunden Schlaf. Dein Bedarf heute Nacht liegt bei ${hours(night.need.total)}.`, to: "schlafplaner" });
  // Nur was sich klar vom üblichen Auf und Ab abhebt, taugt als Rat.
  const lever = [...effects(days, journalOf(data), today), ...influences(days, data, today)].filter((e) => e.clear && e.diff?.recovery != null).sort((a, b) => Math.abs(b.diff!.recovery!) - Math.abs(a.diff!.recovery!))[0];
  if (lever) { const d = lever.diff!.recovery!; steps.push({ id: "hebel", title: lever.name, text: `An den Morgen danach war deine Erholung im Schnitt ${num(Math.abs(d))} Punkte ${d > 0 ? "höher" : "niedriger"}. Das ist ein Zusammenhang, kein Beweis.`, to: "einfluss" }); }

  const shifts = shiftsOf(days, today);
  if (score !== null) questions.push(bandOf(score) === "gut" ? `Warum ist meine Erholung heute mit ${score} % so gut?` : `Was drückt meine Erholung heute auf ${score} %?`);
  const status = day?.status, back = status === "krank" ? "Wann kann ich wieder trainieren?" : status === "verletzt" ? "Was kann ich trotz Verletzung trainieren?" : status === "pausiert" ? "Was bringt mir eine Pause vom Training?" : null;
  questions.push(back ?? (dayOver(now) ? "Welches Training passt morgen?" : advice?.limit ? "Warum weichen heute mehrere Werte ab?" : advice?.wait ? "Welches gleichmäßige Training passt heute?" : "Welches Training passt heute zu mir?"));
  const size = (s: Shift) => Math.abs(s.now - s.usual) / s.least, moved = shifts.filter((s) => size(s) >= 1).sort((a, b) => size(b) - size(a))[0];
  if (moved) questions.push(moved.ask[moved.now > moved.usual ? 0 : 1]);
  const last = [...days.values()].flatMap((d) => d.workouts).filter((w) => w.workout.end > dayStart(shiftDay(today, -3))).reduce<Day["workouts"][number] | null>((a, b) => (a && a.workout.end > b.workout.end ? a : b), null);
  if (last) { const w = last.workout, key = [...days.values()].find((d) => d.workouts.includes(last))!.key, on = dayName(key, now); questions.push(`Was hat mir ${nameOf(w)} ${on === "Heute" || on === "Gestern" ? on.toLowerCase() : `am ${on}`} um ${clock(w.start)} Uhr gebracht?`); }
  questions.push(back ? "Wie steige ich danach wieder ins Training ein?" : "Mach mir einen Trainingsplan für die nächsten 7 Tage.");
  return { steps, shifts, questions };
}

/** Zerlegt eine Antwort des Coachs in Überschriften, Zahlen, Listen und Sätze. `**Stichwort**` bleibt stehen, das setzt die Anzeige fett. */
export type Block = { head: string } | { facts: { name: string; value: string; note?: string }[] } | { list: string[] } | { text: string };
export function blocksOf(raw: string): Block[] {
  const out: Block[] = [];
  for (const each of raw.split("\n")) {
    const line = each.trim(), item = /^(?:[-•]|\*(?!\*)|\d+[.)])\s+(.+)$/.exec(line)?.[1], last = out.at(-1), head = /^#{1,6}\s+(.+)$/.exec(line)?.[1], facts = /^\**Werte:\**\s*(.*)$/.exec(line)?.[1];
    if (!line || /^#+$/.test(line)) continue;
    if (head) out.push({ head: head.replace(/\*\*|:$/g, "") });
    else if (facts !== undefined) {
      const list = facts.split("|").flatMap((f) => { const m = /^(.+?)\s*=\s*([^()]+?)\s*(?:\((.+)\))?$/.exec(f.replace(/\*\*/g, "").trim()); return m ? [{ name: m[1], value: m[2], note: m[3] }] : []; }).slice(0, 3);
      if (list.length) out.push({ facts: list });
    } else if (item === undefined) out.push({ text: line });
    else if (last && "list" in last) last.list.push(item); else out.push({ list: [item] });
  }
  return out;
}
