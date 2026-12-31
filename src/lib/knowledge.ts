import { useSyncExternalStore } from "react";
import type { DayKey } from "./model";

/** Was der Coach sich über die Person gemerkt hat, aus Gesprächen oder von Hand eingetragen. */
export type Fact = { /** Kurze Kennung, mit der auch die KI den Eintrag nennt. */ id: string; text: string; day: DayKey; /** Von Hand eingetragen. */ own?: true };
/** `gone` hält Gelöschtes fest, damit es kein anderes Gerät zurückbringt. */
export type Knowledge = { facts: Fact[]; gone: string[] };

const PLACE = "pulswerk.wissen";
export const MOST_FACTS = 40, LONGEST_FACT = 160;
const isFact = (f: Partial<Fact> | null): f is Fact => typeof f?.id === "string" && /^[a-z0-9]{4,12}$/.test(f.id) && typeof f.text === "string" && f.text.trim().length > 0 && f.text.length <= LONGEST_FACT && typeof f.day === "string" && /^\d{4}-\d\d-\d\d$/.test(f.day);
/** Nimmt aus fremden Daten nur, was ein Eintrag sein kann. */
export function readKnowledge(raw: unknown): Knowledge {
  const { facts, gone } = (raw ?? {}) as { facts?: unknown; gone?: unknown };
  return { facts: Array.isArray(facts) ? facts.filter(isFact).map(({ id, text, day, own }) => ({ id, text, day, ...(own && { own: true as const }) })) : [], gone: Array.isArray(gone) ? gone.filter((x) => typeof x === "string").slice(-200) : [] };
}
let state: Knowledge = (() => { try { return readKnowledge(JSON.parse(localStorage.getItem(PLACE) ?? "null")); } catch { return { facts: [], gone: [] }; } })();
let edits = 0;
const listeners = new Set<() => void>();
function save(next: Knowledge) {
  // Ist es voll, weicht das Älteste aus Gesprächen. Eigene Einträge bleiben zuerst.
  const spare = [...next.facts].sort((a, b) => Number(!!a.own) - Number(!!b.own) || a.day.localeCompare(b.day)).slice(0, Math.max(0, next.facts.length - MOST_FACTS)).map((f) => f.id);
  state = { facts: next.facts.filter((f) => !spare.includes(f.id)), gone: [...new Set([...next.gone, ...spare])].slice(-200) };
  try { localStorage.setItem(PLACE, JSON.stringify(state)); } catch { /* gilt nur jetzt */ }
  listeners.forEach((f) => f());
}
export const knowledge = () => state;
export const useKnowledge = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);
/** Zählt Änderungen von Hand. Danach braucht ein laufendes Gespräch den neuen Stand. */
export const knowledgeEdits = () => edits;

const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Merkt sich Neues und gibt zurück, was wirklich dazukam. */
export function learn(texts: string[], day: DayKey, own = false): string[] {
  const added: Fact[] = [];
  for (const t of texts.map((x) => x.replace(/\s+/g, " ").trim().slice(0, LONGEST_FACT))) {
    if (plain(t).length < 4 || [...state.facts, ...added].some((f) => plain(f.text) === plain(t))) continue;
    added.push({ id: Array.from(crypto.getRandomValues(new Uint8Array(5)), (x) => "abcdefghkmnpqrstuvwxyz23456789"[x % 30]).join(""), text: t, day, ...(own && { own: true as const }) });
  }
  if (added.length) save({ ...state, facts: [...state.facts, ...added] });
  if (own) edits++;
  return added.map((f) => f.text);
}
export function forget(ids: string[], byHand = false) {
  const known = ids.filter((id) => state.facts.some((f) => f.id === id));
  if (known.length) save({ facts: state.facts.filter((f) => !known.includes(f.id)), gone: [...state.gone, ...known] });
  if (byHand) edits++;
}
/** Führt den Stand eines anderen Geräts oder einer Sicherung dazu. Gelöschtes bleibt auf beiden Seiten gelöscht. */
export function joinKnowledge(raw: unknown) {
  const there = readKnowledge(raw), gone = [...new Set([...there.gone, ...state.gone])], facts = [...new Map([...there.facts, ...state.facts].map((f) => [f.id, f])).values()].filter((f) => !gone.includes(f.id)).sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
  if (JSON.stringify({ facts, gone }) === JSON.stringify(state) || (!facts.length && !gone.length)) return;
  save({ facts, gone }); edits++;
}
/** Für die KI, mit Kennung und Tag, damit sie Veraltetes erkennt und streichen kann. */
export const knownText = () => (state.facts.length ? `Was du über die Person weißt, aus früheren Gesprächen oder von ihr eingetragen:\n${state.facts.map((f) => `[${f.id}] ${f.text} (seit ${f.day})`).join("\n")}` : "Du weißt über die Person noch nichts aus Gesprächen.");
