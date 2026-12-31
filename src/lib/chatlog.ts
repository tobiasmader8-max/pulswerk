import { useSyncExternalStore } from "react";
import type { Turn } from "./coach";
import { dateShort } from "./format";
import { dayKey } from "./model";

/** Frühere Gespräche mit dem Coach. Sie bleiben auf dem Gerät und sind weder im Abgleich noch in der Sicherung. */
export type Saved = { id: string; /** Letzte Antwort, in Sekunden. */ at: number; turns: Turn[]; /** Aus den Beispieldaten, bleibt nur bis zum Neuladen. */ demo?: true };

const PLACE = "pulswerk.gespraeche";
export const MOST_CHATS = 40;
const isTurn = (t: Partial<Turn> | null) => (t?.who === "du" || t?.who === "coach") && typeof t.text === "string";
export function readLog(raw: unknown): Saved[] {
  return Array.isArray(raw) ? (raw as (Partial<Saved> | null)[]).filter((c): c is Saved => typeof c?.id === "string" && Number.isFinite(c.at) && Array.isArray(c.turns) && c.turns.length > 0 && c.turns.every(isTurn)) : [];
}
let state: Saved[] = (() => { try { return readLog(JSON.parse(localStorage.getItem(PLACE) ?? "null")); } catch { return []; } })();
const listeners = new Set<() => void>();
function save(next: Saved[]) {
  state = next;
  // Reicht der Platz nicht, weichen die ältesten.
  for (let own = next.filter((c) => !c.demo); ; own = own.slice(0, Math.floor(own.length / 2))) try { localStorage.setItem(PLACE, JSON.stringify(own)); break; } catch { if (!own.length) break; }
  listeners.forEach((f) => f());
}
/** Neueste zuerst. */
export const chatLog = () => state;
export const useChatLog = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);
export const keepInLog = (c: Saved) => save([c, ...state.filter((x) => x.id !== c.id)].sort((a, b) => b.at - a.at).slice(0, MOST_CHATS));
export const clearLog = () => save([]);

export const titleOf = (c: Saved) => c.turns.find((t) => t.who === "du")?.text.replace(/\s+/g, " ").trim() || "Gespräch";
export function agoOf(at: number, now = Date.now() / 1000) {
  const min = Math.floor((now - at) / 60);
  return min < 1 ? "Gerade eben" : min < 60 ? `Vor ${min} min` : min < 1440 ? `Vor ${Math.floor(min / 60)} h` : dateShort(dayKey(at));
}
