import { useSyncExternalStore } from "react";
import { complete, loadCoachKey, reasonOf } from "./coach";
import type { Day } from "./metrics";
import type { DayKey } from "./model";

/** Was die KI zur Nacht schreibt. Die Zahlen dazu zeigt die App aus den eigenen Werten. */
export type Morning = { fazit: string; schlaf: string; erholung: string; tipps: string[] };
type Stored = { day: DayKey; end: number; morning: Morning };
type State = { stored: Stored | null; busy: boolean; error: string };

const PLACE = "pulswerk.morgen";
const text = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
export function parseMorning(raw: string): Morning | null {
  try {
    const m = JSON.parse(raw) as Morning;
    return text(m.fazit) && text(m.schlaf) && text(m.erholung) && Array.isArray(m.tipps) && m.tipps.length > 0 && m.tipps.every(text) ? { fazit: m.fazit.trim(), schlaf: m.schlaf.trim(), erholung: m.erholung.trim(), tipps: m.tipps.slice(0, 2).map((t) => t.trim()) } : null;
  } catch { return null; }
}
const load = (): Stored | null => { try { const s = JSON.parse(localStorage.getItem(PLACE) ?? "null") as Stored | null; return s && parseMorning(JSON.stringify(s.morning)) ? s : null; } catch { return null; } };

let state: State = { stored: load(), busy: false, error: "" };
const listeners = new Set<() => void>(), set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach((f) => f()); };
export const useMorning = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);

/** Der Strap ergänzt eine Nacht noch. Erst wenn sie deutlich länger wurde, lohnt eine neue Analyse. */
export const fits = (s: Stored | null, day: Day) => !!s && !!day.sleep && s.day === day.key && Math.abs(s.end - day.sleep.night.end) < 1200;
/** Die Nacht ist vorbei und nicht nur unterbrochen. */
export const over = (day: Day, now = Date.now() / 1000) => !!day.sleep && now - day.sleep.night.end > 1200 && new Date(now * 1000).getHours() >= 4;

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["fazit", "schlaf", "erholung", "tipps"],
  properties: { fazit: { type: "string" }, schlaf: { type: "string" }, erholung: { type: "string" }, tipps: { type: "array", items: { type: "string" } } },
};
const TASK = `Schreib die Morgenanalyse zur letzten Nacht als JSON.
- fazit: ein Satz mit höchstens 12 Wörtern, das Wichtigste zuerst.
- schlaf: ein bis zwei kurze Sätze, zusammen höchstens 30 Wörter. Was an der Nacht auffällt, verglichen mit dem Üblichen.
- erholung: ein bis zwei kurze Sätze, zusammen höchstens 30 Wörter. Was Erholung, HRV und Ruhepuls erklärt, etwa die Belastung gestern oder das Tagebuch.
- tipps: genau zwei Tipps für heute, je höchstens 14 Wörter, einer zum Training und einer zum Schlaf heute Abend.
Dauer, Schlafwert, Erholung, HRV und Ruhepuls stehen schon daneben. Wiederhole sie nicht bloß, sondern ordne sie ein. Fehlt ein Wert, sag das kurz. Kein Markdown.`;

let task = 0;
export async function analyse(day: Day, facts: () => string, keep: boolean) {
  if (state.busy || !day.sleep || !loadCoachKey()) return;
  const id = ++task, end = day.sleep.night.end;
  set({ busy: true, error: "" });
  try {
    let morning: Morning | null = null;
    // Selten liefert Groq trotz Vorgabe kein gültiges JSON. Dann hilft ein zweiter Versuch.
    for (let i = 0; i < 2 && !morning; i++) morning = parseMorning(await complete(facts(), TASK, SCHEMA));
    if (id !== task) return;
    if (!morning) return set({ busy: false, error: "Die Antwort war unvollständig." });
    const stored = { day: day.key, end, morning };
    if (keep) try { localStorage.setItem(PLACE, JSON.stringify(stored)); } catch { /* gilt nur jetzt */ }
    set({ stored, busy: false });
  } catch (e) { if (id === task) set({ busy: false, error: reasonOf(e) }); }
}
export function forgetMorning() { task++; try { localStorage.removeItem(PLACE); } catch { /* nichts gespeichert */ } set({ stored: null, busy: false, error: "" }); }
/** Beim Wechsel zwischen Beispielen und eigenen Werten. */
export function resetMorning() { task++; set({ stored: load(), busy: false, error: "" }); }
