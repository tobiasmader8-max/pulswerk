import type { StatusKind } from "./status";
import { signsOf } from "./signs";
import { local } from "./zone";
import { clock, dayName, num } from "./format";
import { bandOf, strainTarget, type Day, type Vital, type WorkoutStats } from "./metrics";
import { dayKey, dayStart, type DayKey, type Workout } from "./model";

/**
 * Wann der Körper die nächste harte Einheit verträgt. Eine eigene, vorsichtige Schätzung nach üblichen Trainingsregeln:
 * leichte Einheiten brauchen keine Pause, harte ein bis zwei Tage, wer oft trainiert weniger. Die Pause gilt nur für die nächste sehr harte Einheit, das Belastungsziel bestimmt sie nicht. Kein medizinischer Rat.
 */
const CURVE: [strain: number, hours: number][] = [[7, 0], [8, 10], [10, 18], [12, 26], [14, 36], [16, 46], [18, 56], [21, 72]];
/** Mindestens so viele Stunden nach 45 Minuten. Griffkraft, Sehnen und Muskeln erholen sich langsamer, als der Puls vermuten lässt. Darum kürzen weder gute Erholung noch häufiges Training diese Pause. */
const LEAST: Record<string, number> = { climb: 18, strength: 24 };
const LONGEST = 60, WINDOW = 5 * 86400;

/** Minuten in Zone 4 und 5. Kurz und sehr hart ergibt wenig Belastung, braucht aber trotzdem Pause. */
const HARD: [minutes: number, hours: number][] = [[4, 0], [10, 14], [20, 24], [40, 38], [60, 48]];
function along(curve: [number, number][], x: number) {
  const i = curve.findIndex(([at]) => x <= at);
  if (i <= 0) return i ? curve.at(-1)![1] : curve[0][1];
  const [a, from] = curve[i - 1], [b, to] = curve[i];
  return from + ((x - a) / (b - a)) * (to - from);
}
function byPulse({ strain, hard }: WorkoutStats) {
  if (strain === null) return 0;
  const hours = along(CURVE, strain);
  // Dieselbe Belastung ohne harte Zonen ist nach kürzerer Zeit verkraftet.
  return hours * (0.75 + 0.35 * Math.min(1, (hard ?? 0.5) * 1.5));
}
/** Wer oft trainiert, verkraftet eine Einheit schneller: bis zu einem Trainingstag je Woche die volle Pause, ab sechs gut die Hälfte. Vor zwei Wochen mit Daten gilt die volle. */
export function habitOf(days: Map<DayKey, Day>) {
  const last = [...days.values()].slice(-28);
  return last.length < 14 ? 1 : Math.min(1, Math.max(0.55, 1.1 - (0.1 * 7 * last.filter((d) => d.workouts.some((w) => w.stats.active >= 1200)).length) / last.length));
}
/** So viel länger oder kürzer wird die Pause durch die Erholung am Morgen danach. Gleitend, damit ein einzelner Punkt nie Stunden ausmacht. */
const MORNING: [score: number, times: number][] = [[15, 1.25], [50, 0.9], [85, 0.6]];
/** Stunden Pause nach dieser Einheit allein. `score` ist die Erholung an einem Morgen danach, `habit` der Anteil aus `habitOf`. */
export function restHours(w: Workout, s: WorkoutStats, score: number | null = null, habit = 1) {
  const hours = Math.max(Math.max(byPulse(s), along(HARD, s.zones[4] + s.zones[5])) * habit * (score === null ? 1 : along(MORNING, score)), (LEAST[w.sport] ?? 0) * Math.min(1, s.active / 2700));
  return hours < 6 ? 0 : hours;
}

export type Rest = { /** Stunden ab dem Ende der Einheit, 0 heißt: keine Pause nötig. */ hours: number; ready: number; end: number };
/** Nachts trainiert niemand: Was zwischen 22 und 7 Uhr fertig würde, gilt ab 7 Uhr. Sonst auf die volle Stunde. */
function awake(t: number) {
  const full = Math.ceil(t / 3600) * 3600, h = local(full).getHours(), key = dayKey(full);
  return h >= 7 && h < 22 ? full : dayStart(key, h >= 22 ? 1 : 0) + 7 * 3600;
}
/** Pause nach allen Einheiten der letzten Tage. Ist die Pause davor noch nicht vorbei, zählt ein Viertel des Rests dazu. */
export function restAfter(days: Map<DayKey, Day>): Rest | null {
  const list = [...days.values()].flatMap((d) => d.workouts).sort((a, b) => a.workout.end - b.workout.end), last = list.at(-1)?.workout;
  if (!last) return null;
  const scores = [...days.values()].flatMap((d) => (d.sleep && d.recovery?.score != null ? [{ end: d.sleep.night.end, score: d.recovery.score }] : []));
  const habit = habitOf(days);
  let ready = 0;
  for (const { workout: w, stats: s } of list) {
    if (w.end < last.end - WINDOW) continue;
    // Nur der erste Morgen danach. Spätere hängen schon an anderem.
    const night = scores.find((n) => n.end > w.end && n.end < w.end + 36 * 3600), hours = restHours(w, s, night?.score ?? null, habit);
    if (hours) ready = Math.max(ready, Math.min(w.end + LONGEST * 3600, w.end + hours * 3600 + Math.max(0, ready - w.end) / 4));
  }
  if (ready <= last.end) return { hours: 0, ready: last.end, end: last.end };
  ready = awake(ready);
  return { hours: Math.round((ready - last.end) / 3600), ready, end: last.end };
}
/** Zeit bis dahin, aufgerundet, damit es nie zu früh ist: „40 Minuten“, „14 Stunden“. */
export function waitText(ready: number, now: number) {
  const min = Math.ceil((ready - now) / 60), h = Math.ceil(min / 60);
  return min < 60 ? `${min} ${min === 1 ? "Minute" : "Minuten"}` : `${h} ${h === 1 ? "Stunde" : "Stunden"}`;
}
/** „heute ab 18:00 Uhr“, „morgen ab 7:00 Uhr“, „Fr., 1. Januar ab 7:00 Uhr“. */
export function readyText(ready: number, now: number) {
  const key = dayKey(ready), name = key === dayKey(now) ? "heute" : key === dayKey(dayStart(dayKey(now), 1) + 43200) ? "morgen" : dayName(key, now);
  return `${name} ab ${clock(ready).replace(/^0/, "")} Uhr`;
}

/** Ab 21 Uhr und in der Nacht plant niemand mehr ein Training für heute. */
export const dayOver = (now: number) => { const h = local(now).getHours(); return h >= 21 || h < 4; };
/** Was Vorrang vor dem Erholungswert hat: der Status, den die Person gewählt hat, oder mehrere Werte weichen die zweite Nacht ab. */
export type Limit = Exclude<StatusKind, "aktiv"> | "zeichen" | null;
export const limitOf = (day: Day, days: Map<DayKey, Day>): Limit => (day.status && day.status !== "aktiv" ? day.status : signsOf(day, days).length ? "zeichen" : null);
/** Höchste Unter- und Obergrenze des Ziels. Krank bleibt Platz für einen ruhigen Alltag, sonst für etwas Lockeres. */
const CAP = { krank: [0, 4], zeichen: [4, 8], verletzt: [0, 8], pausiert: [0, 8] } as const;
/** Das Belastungsziel eines Tages, überall dasselbe. */
export function targetOf(day: Day, days: Map<DayKey, Day>, limit = limitOf(day, days)): readonly [number, number] | null {
  const score = day.recovery?.score ?? null;
  if (limit === "krank") return CAP.krank;
  const t = score === null ? null : strainTarget(score, day.key, days);
  if (!limit) return t;
  // Ein Status gilt auch ohne Erholungswert.
  const [lo, hi] = CAP[limit];
  return t ? [Math.min(t[0], lo), Math.min(t[1], hi)] : limit === "zeichen" ? null : [lo, hi];
}
/** Was ein Status rät, solange das Ziel nicht überschritten ist, und was danach kommt. */
const BETTER = "Sport passt erst wieder, wenn es dir besser geht.";
const SAY = {
  krank: { title: "Heute Pause", why: "Du bist krank gemeldet.", next: BETTER },
  verletzt: { title: "Verletzung schonen", why: "Du bist verletzt gemeldet.", next: "Beweg nur, was nicht wehtut, und lass die verletzte Stelle in Ruhe." },
  pausiert: { title: "Auszeit vom Training", why: "Du machst gerade Pause.", next: "Alltag und Spaziergänge reichen völlig." },
};
const SIGNS = "Mehrere Werte weichen die zweite Nacht ab.";
export type Advice = { limit: Limit; target: readonly [number, number] | null; /** Solange sie läuft: „morgen ab 7:00 Uhr“. */ wait: string | null; title: string; text: string };
/** Was heute passt. Das Ziel folgt der Erholung, eine laufende Pause rät nur von sehr harten Einheiten ab. So raten alle Seiten dasselbe. */
export function adviceFor(day: Day, days: Map<DayKey, Day>, now: number): Advice {
  const limit = limitOf(day, days), status = limit && limit !== "zeichen" ? SAY[limit] : null, rest = status ? null : restAfter(days), open = rest && rest.ready > now ? rest.ready : null, wait = open === null ? null : readyText(open, now);
  const score = day.recovery?.score ?? null, v = day.strain ?? 0, target = targetOf(day, days, limit);
  const say = (title: string, text: string): Advice => ({ limit, target, wait, title, text });
  if (dayOver(now)) {
    const next = status ? status.next : wait ? `Sehr hart wieder ${wait}.` : "Was als Nächstes passt, zeigt deine Erholung am Morgen.";
    return local(now).getHours() < 4 ? say("Zeit zu schlafen", next) : say("Genug für heute", `${v > 0 ? `Deine Belastung liegt bei ${num(v, 1)}. ` : ""}${target && v < target[0] ? "Nachholen musst du nichts. " : ""}${next}`);
  }
  if (!target) return say("Noch kein Ziel", "Ein Ziel erscheint, sobald es einen Erholungswert gibt.");
  const [lo, hi] = target;
  if (limit === "krank") return say("Heute Pause", v > hi ? `Du bist krank gemeldet und liegst schon bei ${num(v, 1)}. Ruh dich jetzt aus. ${BETTER}` : `${SAY.krank.why} ${BETTER} Ein ruhiger Alltag bis etwa ${hi} ist in Ordnung.`);
  if (status) return say(status.title, `${status.why} ${v > hi ? `Mit ${num(v, 1)} hast du heute schon genug.` : `${status.next} Bleib unter ${hi}.`}`);
  if (limit && v <= hi) return say("Heute höchstens locker", `${SIGNS} Bleib unter ${hi} und verschieb harte Einheiten, bis die Werte wieder wie sonst sind.`);
  if (v > hi) return say("Über dem Ziel", `Du liegst mit ${num(v, 1)} über deinem Ziel von ${lo} bis ${hi}. Lass es ruhiger angehen.`);
  if (v >= lo) return say("Im Zielbereich", `Mit ${num(v, 1)} bist du in deinem Ziel von ${lo} bis ${hi}.`);
  if (wait) return say("Unter dem Ziel", `Bis zu deinem Ziel von ${lo} bis ${hi} fehlen noch ${num(lo - v, 1)}. Deine letzte Einheit wirkt noch nach, trainiere darum eher gleichmäßig. Sehr hart wieder ${wait}.`);
  return say("Unter dem Ziel", `Zu deiner Erholung passt heute ${{ gut: "ein hartes", mittel: "ein mittleres", niedrig: "höchstens ein leichtes" }[bandOf(score!)]} Training. Bis zu deinem Ziel von ${lo} bis ${hi} fehlen noch ${num(lo - v, 1)}.`);
}

/** Der eine Satz für heute, ganz oben auf der Übersicht: was passt und warum. Folgt demselben Ziel wie `adviceFor`. */
export function counsel(day: Day, days: Map<DayKey, Day>, now: number, vitals: Vital[]): { title: string; text: string } | null {
  const a = adviceFor(day, days, now), score = day.recovery?.score ?? null;
  if (a.limit) return { title: a.title, text: a.text };
  if (!a.target || score === null) return null;
  if (dayOver(now) || (day.strain ?? 0) >= a.target[0]) return { title: a.title, text: a.text };
  const band = bandOf(score), odd = vitals.filter((v) => v.state === "auffällig").map((v) => NAMES[v.id]), names = odd.length > 1 ? `${odd.slice(0, -1).join(", ")} und ${odd.at(-1)}` : odd[0];
  const title = band === "niedrig" ? "Heute nur leicht" : `Heute passt ein ${band === "mittel" ? "mittleres" : a.wait ? "solides" : "hartes"} Training`;
  return { title, text: `${odd.length ? `${names} ${odd.length > 1 ? "sind" : "ist"} auffällig.` : `Deine Erholung liegt bei ${score} %.`} Ziel für die Belastung: ${a.target[0]} bis ${a.target[1]}.${a.wait && band !== "niedrig" ? ` Sehr hart wieder ${a.wait}.` : ""}` };
}
const NAMES: Record<Vital["id"], string> = { hrv: "HRV", rhr: "Ruhepuls", breath: "Atemfrequenz", temperature: "Hauttemperatur", spo2: "Blutsauerstoff" };
/** Überschrift und Zeile zur nächsten sehr harten Einheit. Bei roter Erholung geht der heutige Körper vor, egal wie lange das letzte Training her ist. */
export function restLines(rest: Rest, score: number | null, now: number, limit: Limit = null): { title: string; text: string; go: boolean } {
  const open = rest.ready > now, band = score === null ? null : bandOf(score);
  if (limit && limit !== "zeichen") return { title: SAY[limit].title, text: `${SAY[limit].why} ${SAY[limit].next}`, go: false };
  if (limit) return { title: "Heute höchstens locker", text: `${SIGNS}${open ? ` Sehr hart frühestens ${readyText(rest.ready, now)}.` : ""}`, go: false };
  if (band === "niedrig") return { title: "Heute nur leicht", text: `Deine Erholung ist mit ${score} % im roten Bereich.${open ? ` Sehr hart frühestens ${readyText(rest.ready, now)}.` : ""}`, go: false };
  if (open) return { title: `Sehr harte Einheit in ${waitText(rest.ready, now)}`, text: `Geschätzt ${readyText(rest.ready, now)}, normales Training passt`, go: false };
  return { title: "Sehr harte Einheit wieder möglich", text: band === "mittel" ? `Zu deiner Erholung von ${score} % passt heute eher ein mittleres Training` : "Geschätzt aus deinen letzten Trainings", go: true };
}
