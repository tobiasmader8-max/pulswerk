import { local } from "./zone";
import { useSyncExternalStore } from "react";
import { complete, loadCoachKey, reasonOf } from "./coach";
import { fallText } from "./cooldown";
import { ownTip, tooSoft, type Demand } from "./demand";
import { hours, num, span, timer } from "./format";
import { dayKey } from "./model";
import type { Day } from "./metrics";
import { nameOf } from "./sports";

/** Kurze Einordnung durch die KI, zur Nacht oder zu einer Aktivität. Die Zahlen dazu zeigt die App aus den eigenen Werten. */
export type Point = { stichwort: string; text: string };
export type Reading = { fazit: string; teile: [Point[], Point[]]; tipps: Point[] };
export type Kind = "nacht" | "training";
type Item = Day["workouts"][number];
/** `of` sagt, zu welchem Stand der Werte der Text gehört. */
type Stored = { of: string; reading: Reading; /** Der Trainingstipp ist mit dem Belastungsziel abgeglichen. */ checked?: true };
type State = { stored: Record<string, Stored>; read: string[]; /** Was gerade entsteht und was gescheitert ist, je Einblick. */ busy: string[]; errors: Record<string, string> };

const PLACE = "pulswerk.einblicke", KEEP = 40;
const KEYS: Record<Kind, [string, string]> = { nacht: ["schlaf", "erholung"], training: ["einheit", "vergleich"] };
const text = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const points = (x: unknown): x is Point[] => Array.isArray(x) && x.length > 0 && x.every((p: Point | null) => text(p?.stichwort) && text(p?.text));
const tidy = (list: Point[]) => list.slice(0, 2).map((p) => ({ stichwort: p.stichwort.trim().replace(/:$/, ""), text: p.text.trim() }));
export function parseReading(raw: string, kind: Kind): Reading | null {
  try {
    const m = JSON.parse(raw) as Record<string, unknown>, [a, b] = KEYS[kind], tips = m.tipps;
    return text(m.fazit) && points(m[a]) && points(m[b]) && points(tips) ? { fazit: m.fazit.trim(), teile: [tidy(m[a]), tidy(m[b])], tipps: tidy(tips) } : null;
  } catch { return null; }
}

const load = (): Pick<State, "stored" | "read"> => {
  try {
    const s = JSON.parse(localStorage.getItem(PLACE) ?? "null") as State | null, whole = Object.entries(s?.stored ?? {}).filter(([, x]) => text(x?.of) && text(x.reading?.fazit) && x.reading.teile?.length === 2 && x.reading.teile.every(points) && points(x.reading.tipps))
      // Der Rat für heute stammt noch aus der Zeit vor dem Abgleich und entsteht neu.
      .filter(([k, x]) => x.checked || k !== `nacht-${dayKey(Date.now() / 1000)}`);
    return { stored: Object.fromEntries(whole), read: Array.isArray(s?.read) ? s.read.filter(text) : [] };
  } catch { return { stored: {}, read: [] }; }
};
let state: State = { ...load(), busy: [], errors: {} }, demo = false, round = 0;
const listeners = new Set<() => void>(), set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach((f) => f()); };
export const useReadings = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);
/** Mit Beispieldaten bleibt alles nur im Arbeitsspeicher. */
const save = () => { if (!demo) try { localStorage.setItem(PLACE, JSON.stringify({ stored: state.stored, read: state.read })); } catch { /* gilt nur jetzt */ } };

export const nightId = (day: Day) => `nacht-${day.key}`;
/** Mit dem Status ändert sich der Rat, darum entsteht der Text dann neu. */
export const nightOf = (day: Day) => `${day.sleep?.night.end ?? 0}${day.status && day.status !== "aktiv" ? ` ${day.status}` : ""}`;
export const workoutId = ({ workout: w }: Item) => `training-${w.id}`;
export const workoutOf = ({ workout: w, stats: s }: Item) => [w.sport, w.end, w.sets?.length ?? 0, w.effort ?? 0, s.source ?? "ohne"].join("|");
/** Der Strap ergänzt eine Nacht noch. Erst wenn sie deutlich länger wurde, lohnt ein neuer Text. */
export const fits = (s: Stored | undefined, of: string) => !!s && (s.of === of || (!of.includes("|") && Math.abs(Number(s.of) - Number(of)) < 1200));

/** Die Nacht ist vorbei und nicht nur unterbrochen. */
export const nightOver = (day: Day, now = Date.now() / 1000) => !!day.sleep && now - day.sleep.night.end > 1200 && local(now).getHours() >= 4;
/** Zehn Minuten nach dem Ende hat sich der Puls meist erholt, das gehört in den Einblick. */
export const SETTLE = 600;
/** Lohnt einen Einblick von selbst: lang genug und mit Puls. */
export const worthwhile = ({ stats: s }: Item) => s.active >= 600 && s.strain !== null;

const list = { type: "array", items: { type: "object", additionalProperties: false, required: ["stichwort", "text"], properties: { stichwort: { type: "string" }, text: { type: "string" } } } };
const schema = (kind: Kind) => ({
  type: "object", additionalProperties: false, required: ["fazit", ...KEYS[kind], "tipps"],
  properties: { fazit: { type: "string" }, ...Object.fromEntries(KEYS[kind].map((k) => [k, list])), tipps: list },
});
const TASK: Record<Kind, string> = {
  nacht: `Schreib die Morgenanalyse zur letzten Nacht als JSON.
- fazit: ein Satz mit höchstens 12 Wörtern, das Wichtigste zuerst.
- schlaf: ein bis zwei Punkte. Was an der Nacht auffällt, verglichen mit dem Üblichen.
- erholung: ein bis zwei Punkte. Was Erholung, HRV und Ruhepuls erklärt, etwa die Belastung gestern oder das Tagebuch.
- tipps: genau zwei Punkte für heute, der erste zum Training und der zweite zum Schlaf heute Abend. Der Trainingstipp erfüllt die Zeile "TRAINING HEUTE" aus den Messwerten und nennt Art, Minuten und Zone. Ist der Tag nach den Messwerten schon vorbei, gelten sie für jetzt und morgen.
Jeder Punkt hat ein stichwort aus ein bis zwei Wörtern, etwa "Tiefschlaf", und einen text mit höchstens 14 Wörtern, der das Stichwort nicht wiederholt.
Dauer, Schlafwert, Erholung, HRV und Ruhepuls stehen schon daneben. Wiederhole sie nicht bloß, sondern ordne sie ein. Fehlt ein Wert, sag das kurz. Kein Markdown.`,
  training: `Schreib den Einblick zur genannten Aktivität als JSON.
- fazit: ein Satz mit höchstens 12 Wörtern, das Wichtigste zuerst.
- einheit: ein bis zwei Punkte. Was diese Einheit trainiert hat, nach Zonen und Verlauf.
- vergleich: ein bis zwei Punkte. Wie sie zu früheren derselben Sportart und zur Erholung an dem Tag passt. Gibt es keine früheren, sag das kurz.
- tipps: genau zwei Punkte, einer zur Erholung danach und einer zur nächsten Einheit. Richte beide nach der Uhrzeit in den Messwerten.
Jeder Punkt hat ein stichwort aus ein bis zwei Wörtern, etwa "Tiefschlaf", und einen text mit höchstens 14 Wörtern, der das Stichwort nicht wiederholt.
Dauer, Belastung, Puls und Pulserholung stehen schon daneben. Wiederhole sie nicht bloß, sondern ordne sie ein. Bei Kraft und Klettern zeigt der Puls nur einen Teil der Arbeit. Kein Markdown.`,
};

/** Einzelheiten zu einer Aktivität, ohne Orte. */
export function describeWorkout(item: Item, days: Map<string, Day>): string {
  const line = ({ workout: w, stats: s }: Item) => `${span(s.active / 60)}, Belastung ${s.strain === null ? "-" : num(s.strain, 1)}, Puls ${s.average ?? "-"} im Schnitt und ${s.peak ?? "-"} höchstens, Minuten in Zone 1 bis 5: ${s.zones.slice(1).map((z) => timer(Math.round(z * 60))).join(" / ")}, Pulserholung ${s.cooldown ? `${fallText(s.cooldown.drop[0]!)} Schläge in 1 min` : "-"}${w.distance ? `, ${num(w.distance / 1000, 2)} km` : ""}${s.ride?.average != null ? `, ${s.ride.average} Watt im Schnitt, ${s.ride.peak} Watt höchstens, Trittfrequenz ${s.ride.cadence ?? "-"}` : ""}`;
  const { workout: w, stats: s } = item, same = [...days.values()].flatMap((d) => d.workouts).filter((x) => x.workout.start < w.start && nameOf(x.workout) === nameOf(w)).slice(-5), day = [...days.values()].find((d) => w.start >= d.start && w.start < d.end);
  return [
    `Die Aktivität, um die es geht: ${nameOf(w)} am ${day?.key ?? "-"}. ${line(item)}.`,
    s.hard === null ? "" : `Anteil der Pulsbelastung in Zone 4 und 5: ${Math.round(s.hard * 100)} %.`,
    day?.recovery?.score != null ? `Erholung an dem Tag: ${day.recovery.score} %${day.sleep ? `, Schlaf davor ${hours(day.sleep.asleep)} h` : ""}.` : "",
    same.length ? `Frühere Einheiten derselben Sportart, älteste zuerst:\n${same.map((x) => `- ${line(x)}`).join("\n")}` : "Frühere Einheiten derselben Sportart: keine.",
  ].filter(Boolean).join("\n");
}

/** Einer nach dem anderen, sonst ist das Limit je Minute bei Groq sofort erreicht. */
let queue: Promise<void> = Promise.resolve();
export function write(kind: Kind, id: string, of: string, facts: () => string, /** Was das Ziel heute verlangt. */ demand: () => Demand | null = () => null) {
  if (state.busy.includes(id) || !loadCoachKey()) return;
  const mine = round, { [id]: _, ...errors } = state.errors;
  void _;
  set({ busy: [...state.busy, id], errors });
  const done = (change: Partial<State>) => { if (mine === round) set({ busy: state.busy.filter((x) => x !== id), ...change }); };
  queue = queue.then(async () => {
    if (mine !== round) return;
    try {
      let reading: Reading | null = null;
      // Selten liefert Groq trotz Vorgabe kein gültiges JSON. Dann hilft ein zweiter Versuch.
      for (let i = 0, hint = ""; i < 2; i++) {
        const next = parseReading(await complete(facts(), TASK[kind] + hint, schema(kind)), kind), want = demand(), soft = next?.tipps.filter((t) => tooSoft(t, want)) ?? [];
        if (next) reading = want && soft.length ? { ...next, tipps: next.tipps.map((t) => (t === soft[0] ? ownTip(want) : t)).filter((t) => !soft.includes(t)) } : next;
        if (next && !soft.length) break;
        if (soft.length) hint = `\nDein letzter Versuch war falsch: „${soft[0].text}“ ist zu leicht für das Ziel von ${want!.lo} bis ${want!.hi}. Schlag ein Training vor, das hineinführt.`;
      }
      if (!reading) return done({ errors: { ...state.errors, [id]: "Die Antwort war unvollständig." } });
      done({ stored: Object.fromEntries([...Object.entries(state.stored).filter(([k]) => k !== id), [id, { of, reading, checked: true as const }] as const].slice(-KEEP)) });
      if (mine === round) save();
    } catch (e) { done({ errors: { ...state.errors, [id]: reasonOf(e) } }); }
  });
}
/** Abgehakt: verschwindet von der Übersicht. */
export function tick(id: string) { set({ read: [...state.read.filter((x) => x !== id), id].slice(-KEEP * 2) }); save(); }
export function forgetReadings() { round++; set({ stored: {}, read: [], busy: [], errors: {} }); try { localStorage.removeItem(PLACE); } catch { /* nichts gespeichert */ } }
/** Nach einem neuen Schlüssel versucht es jede Ansicht noch einmal. */
export const clearErrors = () => set({ errors: {} });
/** Beim Wechsel zwischen Beispielen und eigenen Werten. */
export function switchReadings(on: boolean) { round++; demo = on; set({ ...(on ? { stored: {}, read: [] } : load()), busy: [], errors: {} }); }
