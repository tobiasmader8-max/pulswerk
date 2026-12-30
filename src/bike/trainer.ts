import { useSyncExternalStore } from "react";
import { recorder } from "../lib/recorder";
import type { RideSample } from "../lib/model";
import { IN_APP } from "../platform";
import { BikeError, sampler, type BikeLink, type ChosenBike, type FoundBike, type ShowBikes } from "./bike";

export type Trainer = { phase: "aus" | "verbindet" | "an" | "weg"; name: string; error: string; /** Meldungen des Geräts, wörtlich, für die Fehlersuche. */ log: string[]; /** Nur in der App und nur beim Suchen. */ found: FoundBike[] | null; /** Letzter Wert, auch schon vor dem Start. */ now: RideSample | null };
const PLACE = "pulswerk.rad", RETRY = 4000;
const radio = () => (IN_APP ? import("./bike-native") : import("./bike-web"));
const known = (): { id: string; name: string } | null => { try { const k = JSON.parse(localStorage.getItem(PLACE) ?? "null"); return typeof k?.id === "string" && typeof k.name === "string" ? k : null; } catch { return null; } };

let state: Trainer = { phase: "aus", name: known()?.name ?? "", error: "", log: [], found: null, now: null }, link: BikeLink | null = null, round = 0;
const listeners = new Set<() => void>(), set = (s: Partial<Trainer>) => { state = { ...state, ...s }; listeners.forEach((f) => f()); };
export const useTrainer = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);

export function reason(e: unknown): string {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/aus$|not enabled|adapter/i.test(text)) return "Bluetooth ist aus. Schalte es ein und versuche es noch einmal.";
  if (/verboten|denied/i.test(text)) return "Bluetooth ist nicht erlaubt. Erlaube es in den iPhone-Einstellungen.";
  // Das iPhone hat die Kopplung noch, das Rad nicht mehr. Lösen kann sie nur, wer das iPhone bedient.
  if (/removed pairing|pairing information/i.test(text)) return "Das Rad hat die alte Kopplung vergessen, dein iPhone nicht. Öffne in den iPhone-Einstellungen Bluetooth, tippe beim Rad auf das i und dann auf „Dieses Gerät ignorieren“. Danach verbinde es hier neu.";
  // Bluefy meldet jede Absage des iPhones nur als „2“. Das Rad ist dann da, die alte Kopplung oder eine volle Verbindungsliste steht im Weg.
  if (e instanceof BikeError && e.stage === "verbinden" && /^\d+$/.test(e.detail)) return "Das iPhone lehnt die Verbindung zum Rad ab, meist wegen einer alten Kopplung. Öffne in den iPhone-Einstellungen Bluetooth, tippe beim KICKR auf das i und auf „Dieses Gerät ignorieren“. Zieh dann den Stecker vom Rad für 30 Sekunden, beende andere Rad-Apps und verbinde hier neu.";
  if (e instanceof BikeError && e.stage === "suche") return "Kein Rad gefunden. Tritt ein paar Sekunden, damit es aufwacht, und schließ andere Apps und Geräte, die damit verbunden sind.";
  if (e instanceof BikeError && e.stage === "daten") return "Das Rad ist da, schickt aber keine Leistung. Zieh kurz seinen Stecker und versuche es noch einmal.";
  return "Das Rad ließ sich nicht verbinden. Tritt ein paar Sekunden, damit es aufwacht, und schließ andere Apps und Geräte, die damit verbunden sind.";
}
const detailOf = (e: unknown) => (e instanceof BikeError ? `${e.stage}: ${e.detail}` : e instanceof Error ? e.message || e.name : String(e));
const line = (text: string) => [...state.log.slice(-49), `${new Date().toTimeString().slice(0, 8)} Rad, ${text}`], noted = (e: unknown) => line(detailOf(e));
let choose: ((id: string | null) => void) | null = null;
export const chooseBike = (id: string | null) => choose?.(id);

async function join(bike: ChosenBike, mine: number): Promise<void> {
  const take = sampler((s) => { if (mine === round) { set({ now: s }); recorder.ride(s); } });
  const next = await bike.open(take, () => { if (mine === round) { link = null; set({ phase: "weg", now: null }); void again(bike, mine); } });
  if (mine !== round) return next.close();
  link = next;
  set({ phase: "an", error: "", log: line("verbunden") });
}
/** Verbindet nach einem Abbruch weiter, bis das Rad freigegeben wird. */
async function again(bike: ChosenBike, mine: number) {
  while (mine === round) {
    await new Promise((ok) => setTimeout(ok, RETRY));
    if (mine !== round) return;
    try { return await join(bike, mine); } catch (e) { set({ log: noted(e) }); /* gleich noch einmal */ }
  }
}

/** Aus einem Fingertipp: Auswahl zeigen und verbinden. */
export async function connectTrainer() {
  const mine = ++round, old = state;
  choose?.(null);
  link?.close(); link = null;
  set({ phase: "verbindet", error: "", now: null });
  const show: ShowBikes = (found, pick) => { if (mine === round) { choose = pick; set({ found }); } else pick(null); };
  try {
    const bike = await (await radio()).pickBike(show);
    if (mine !== round) return;
    set({ name: bike.name, found: null, log: line("ausgewählt") });
    await join(bike, mine);
    try { localStorage.setItem(PLACE, JSON.stringify({ id: bike.id, name: bike.name })); } catch { /* gilt nur jetzt */ }
  } catch (e) {
    if (mine !== round) return;
    const cancelled = /abgebrochen|NotFoundError|cancel/i.test(e instanceof Error ? `${e.name} ${e.message}` : String(e));
    set({ phase: "aus", name: old.name, found: null, error: cancelled ? "" : reason(e), ...(cancelled ? {} : { log: noted(e) }) });
  }
}
/** Zu Beginn einer Fahrt: das zuletzt benutzte Rad, ohne Auswahl. */
export async function resumeTrainer() {
  const k = known();
  if (!k || state.phase !== "aus") return;
  const mine = ++round;
  set({ phase: "verbindet", error: "" });
  try {
    const bike = await (await radio()).recallBike(k.id, k.name);
    if (mine !== round) return;
    if (!bike) return set({ phase: "aus" });
    await join(bike, mine);
  } catch (e) { if (mine === round) set({ phase: "aus", error: reason(e), log: noted(e) }); }
}
export function releaseTrainer() { round++; choose?.(null); link?.close(); link = null; set({ phase: "aus", error: "", found: null, now: null }); }
/** Beim nächsten Mal wird wieder gefragt, welches Rad es sein soll. */
export function forgetTrainer() { releaseTrainer(); try { localStorage.removeItem(PLACE); } catch { /* war nicht gemerkt */ } set({ name: "" }); }
