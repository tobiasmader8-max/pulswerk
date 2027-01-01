import { local } from "./zone";
import { IN_APP } from "../platform";
import { hours, num, span } from "./format";
import { ownNeed, tonight, weekOf, type Day } from "./metrics";
import { dayKey, dayStart, shiftDay, type DayKey, type Profile } from "./model";
import { reviewOf } from "./review";
import { nameOf } from "./sports";

/** `at` in Sekunden, null heißt sofort. `to` ist die Ansicht, die ein Tipp öffnet. */
export type Notice = { id: number; title: string; body: string; at: number | null; to: string };
export const KINDS = [
  ["morning", "Erholung am Morgen", "Sobald deine Nacht abgerufen ist"],
  ["bed", "Schlafenszeit", "30 Minuten vor der Zeit aus dem Schlafplaner"],
  ["workout", "Neue Aktivität", "Wenn der Strap eine erkannt hat"],
  ["week", "Rückblick am Sonntag", "Um 18 Uhr: was besser und was schlechter wurde"],
  ["battery", "Akku des Straps", "Ab 15 % oder weniger"],
  ["fetch", "Abruf vergessen", "Bevor der Strap Minutenwerte löscht"],
  ["expiry", "App läuft ab", "Einen Tag bevor sie erneuert werden muss"],
] as const;
export type Kind = (typeof KINDS)[number][0];
export type AppSettings = { notify: boolean; kinds: Record<Kind, boolean>; refresh: boolean; haptics: boolean; /** Ob die Frage nach Mitteilungen schon kam. */ asked: boolean; /** Drei Sekunden zählen, bevor eine Aktivität beginnt. */ countdown: boolean; /** Der Bildschirm bleibt während einer Aktivität an. */ screenOn: boolean; /** Abgewählte Teile der Übersicht. */ hidden: string[]; /** Eigenes Dashboard auf der Übersicht, fehlt bis zur ersten Änderung. */ board?: string[]; /** Eigene Kacheln je Sportart. */ tiles: Record<string, string[]>; /** Letzte Sicherung in Sekunden. */ backup: number | null };
export type Seen = { night: DayKey | null; /** Beginn der neuesten gemeldeten Aktivität. */ workout: number; battery: boolean };

const BED = 1, BED_NEXT = 2, FETCH = 3, EXPIRY = 4, WEEK = 5, MORNING = 10, WORKOUT = 11, BATTERY = 12;
/** Geplante Mitteilungen, die jeder Abruf neu setzt. */
export const SCHEDULED = [BED, BED_NEXT, FETCH, EXPIRY, WEEK];

const PLACE = "pulswerk.app", SEEN = "pulswerk.gemeldet";
const read = (place: string) => { try { return JSON.parse(localStorage.getItem(place) ?? "null"); } catch { return null; } };
const write = (place: string, v: unknown) => { try { localStorage.setItem(place, JSON.stringify(v)); } catch { /* gilt nur bis zum Schließen */ } };
export const loadApp = (): AppSettings => {
  const s = read(PLACE), all = Object.fromEntries(KINDS.map(([k]) => [k, true])) as Record<Kind, boolean>;
  return { notify: false, refresh: true, haptics: true, asked: false, countdown: false, screenOn: !IN_APP, hidden: [], tiles: {}, backup: null, ...s, kinds: { ...all, ...s?.kinds } };
};
export const saveApp = (s: AppSettings) => write(PLACE, s);
export const loadSeen = (): Seen | null => read(SEEN);
export const saveSeen = (s: Seen) => write(SEEN, s);

const hour = (t: number) => local(t).getHours();
/** Nicht nachts stören: frühestens um 9, spätestens um 21 Uhr desselben Tages. */
const daytime = (t: number) => { const start = dayStart(dayKey(t)); return hour(t) < 8 ? start + 9 * 3600 : hour(t) >= 22 ? start + 21 * 3600 : t; };
const time = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

type Input = { days: Map<DayKey, Day>; profile: Profile; now: number; /** Letzter Abruf. */ stand: number | null; expires?: number; battery: number | null; /** Sofortige Mitteilungen nur, wenn die App nicht offen ist. */ hidden: boolean; kinds: Record<Kind, boolean>; seen: Seen | null; /** Heute am Tag geschlafen, in Minuten. */ nap?: number };
/** Was gemeldet werden soll, und was danach als gemeldet gilt. */
export function notices({ days, profile, now, stand, expires, battery, hidden, kinds, seen, nap = 0 }: Input): { list: Notice[]; seen: Seen } {
  const list: Notice[] = [], today = days.get(dayKey(now)), quiet = hour(now) < 7 || hour(now) >= 22;
  const found = [...days.values()].slice(-2).flatMap((d) => d.workouts).filter((w) => w.workout.strap && w.workout.end < now), newest = found.reduce((n, w) => Math.max(n, w.workout.start), 0);
  // Beim ersten Mal ist alles alt.
  const next: Seen = seen ? { ...seen } : { night: today?.sleep ? today.key : null, workout: newest, battery: false };
  const say = (kind: Kind, n: Omit<Notice, "at">) => { if (hidden && kinds[kind]) list.push({ ...n, at: null }); };

  // Der Strap ergänzt eine Nacht noch, solange du schläfst.
  if (today?.sleep && next.night !== today.key && hour(now) >= 5 && now - today.sleep.night.end > 1200) {
    next.night = today.key;
    const r = today.recovery?.score, parts = [today.sleepScore === null ? "" : `Schlafwert ${today.sleepScore} %`, `${hours(today.sleep.asleep)} h geschlafen`].filter(Boolean).join(", ");
    say("morning", { id: MORNING, title: r === undefined ? "Deine Nacht ist da" : `Erholung ${r} %`, body: parts, to: r === undefined ? "schlaf" : "erholung" });
  }
  if (!quiet || !hidden) {
    const fresh = found.filter((w) => w.workout.start > next.workout).sort((a, b) => a.workout.start - b.workout.start);
    if (fresh.length) {
      next.workout = newest;
      const { workout: w, stats } = fresh.at(-1)!;
      say("workout", fresh.length > 1 ? { id: WORKOUT, title: `${fresh.length} neue Aktivitäten`, body: fresh.map((f) => nameOf(f.workout)).join(", "), to: "aktivitaeten" }
        : { id: WORKOUT, title: nameOf(w), body: `${span(Math.round(stats.active / 60))}${stats.strain === null ? "" : `, Belastung ${num(stats.strain, 1)}`}`, to: `training/${w.id}` });
    }
    if (battery !== null && battery > 30) next.battery = false;
    if (battery !== null && battery <= 15 && !next.battery) { next.battery = true; say("battery", { id: BATTERY, title: `Strap-Akku bei ${battery} %`, body: "Lade ihn, damit die nächste Nacht nicht fehlt.", to: "mehr" }); }
  }

  const later = (kind: Kind, at: number, n: Omit<Notice, "at">) => { if (kinds[kind] && at > now + 60) list.push({ ...n, at }); };
  const nights = [...days.values()].flatMap((d) => d.sleep ?? []);
  let day = dayKey(now);
  for (const [i, id] of [BED, BED_NEXT].entries()) {
    const plan = tonight(nights, ownNeed(nights, profile), i ? 0 : today?.strain ?? 0, profile.wake, 1, i ? 0 : nap);
    if (!plan) break;
    let at = dayStart(day) + (plan.bed - 30) * 60;
    if (at <= now + 60) { day = shiftDay(day, 1); at = dayStart(day) + (plan.bed - 30) * 60; }
    later("bed", at, { id, title: "Zeit fürs Bett", body: `Um ${time(plan.bed)} Uhr schlafen gehen, dann schaffst du etwa ${hours(plan.asleep)} h bis ${time(plan.wake)} Uhr.`, to: "schlafplaner" });
    day = shiftDay(day, 1);
  }
  // Den Inhalt kennt erst der Sonntag selbst. Wer die App an dem Tag öffnet, bekommt den Satz schon in der Mitteilung.
  const sunday = weekOf(dayKey(now))[6], six = dayStart(sunday) + 18 * 3600, next7 = six > now + 60 ? sunday : shiftDay(sunday, 7), text = next7 === dayKey(now) ? reviewOf(days, next7, now) : null;
  if ([...days.values()].filter((d) => d.sleep).length >= 3) later("week", dayStart(next7) + 18 * 3600, { id: WEEK, title: "Dein Rückblick auf die Woche", body: text?.better ?? "Sieh dir an, was besser und was schlechter wurde.", to: "" });
  if (stand) later("fetch", daytime(stand + 30 * 3600), { id: FETCH, title: "Strap abrufen", body: "Öffne Pulswerk kurz. Puls und Schritte hält der Strap nur etwa 43 Stunden.", to: "" });
  if (expires) later("expiry", daytime(expires - 86400), { id: EXPIRY, title: "Pulswerk bald erneuern", body: "Die App läuft in etwa einem Tag ab. Schalte den PC ein, damit Sideloadly sie erneuert.", to: "mehr" });
  return { list, seen: next };
}
