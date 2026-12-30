import { bytes } from "./bytes";
import type { Emitter } from "./emitter";
import { Endpoint, type Log, type Session, type StrapLink } from "./session";

const huami = (id: string) => `0000${id}-0000-3512-2118-0009af100700`;
const sig = (id: string) => `0000${id}-0000-1000-8000-00805f9b34fb`;
export const MAIN = sig("fee0"), HEART = sig("180d"), INFO = sig("180a");
export const PULSE = sig("2a37"), FIRMWARE = sig("2a28");
export const NAMES = ["Amazfit Helio", "Helio", "Stuttgart"];
export const CHANNELS = [["0016", "control"], ["0017", "data"], ["0005", "history"]] as const;
export const channel = huami;

/** Offene Funkverbindung zum Strap, im Browser oder in der App. */
export interface StrapRadio extends StrapLink {
  history: Emitter<Uint8Array>;
  close(): void;
  firmware(): Promise<string>;
  /** Der Standarddienst für Puls, falls der eigene Kanal des Straps ablehnt. */
  standardHeartRate(fn: (bpm: number) => void): Promise<void>;
}

/** Ein gewählter Strap. Die Kennung gibt es nur in der App, sie erspart die nächste Auswahl. */
export interface Chosen {
  id?: string;
  open(log: Log, onLost: () => void): Promise<StrapRadio>;
}

export class DisconnectedError extends Error {
  constructor() { super("Verbindung getrennt"); }
}
export class RadioError extends Error {
  constructor(public readonly reason: "aus" | "verboten" | "fehlt" | "nichts gefunden" | "abgebrochen" | "neu wählen") { super(`Bluetooth: ${reason}`); }
}

type Properties = Partial<Record<"read" | "write" | "writeWithoutResponse" | "notify" | "indicate", boolean>>;
export const describeChannel = (id: string, p?: Properties) =>
  `Kanal ${id}: ${(["read", "write", "writeWithoutResponse", "notify", "indicate"] as const).filter((k) => p?.[k]).join(", ") || "keine Angabe"}`;

export function parsePulse(v: Uint8Array): number | null {
  const bpm = v[0] & 1 ? v[1] | (v[2] << 8) : v[1];
  return bpm >= 30 && bpm <= 220 ? bpm : null;
}
export const parseText = (v: DataView) => new TextDecoder().decode(v).replace(/\0+$/, "");

export async function readBattery(s: Session): Promise<number> {
  const p = await s.request(Endpoint.BATTERY, bytes(0x03), (r) => r[0] === 0x04 && r.length >= 3);
  return p[2];
}

/** Startet den Live-Puls und liefert den Stopp. */
export async function liveHeartRate(s: Session, link: Pick<StrapRadio, "standardHeartRate">, fn: (bpm: number) => void, log: Log): Promise<() => void> {
  if (!s.has(Endpoint.HEART_RATE) || !s.has(Endpoint.OPEN_APP)) {
    await link.standardHeartRate(fn);
    return () => {};
  }
  const off = s.on(Endpoint.HEART_RATE, (p) => { if (p[0] === 0x05 && p[1] >= 30 && p[1] <= 220) fn(p[1]); });
  const opened = await s.request(Endpoint.OPEN_APP, bytes(0x04, 0x01), (p) => p[0] === 0x05, 15_000);
  if (opened[1] !== 0) {
    off();
    log(`Live-Puls abgelehnt (Status ${opened[1]})`);
    await link.standardHeartRate(fn);
    return () => {};
  }
  await s.request(Endpoint.HEART_RATE, bytes(0x03, 0x01), (p) => p[0] === 0x04);
  const timer = setInterval(() => { s.send(Endpoint.OPEN_APP, bytes(0x04, 0x02)).catch(() => {}); }, 10_000);
  return () => {
    clearInterval(timer);
    off();
    s.send(Endpoint.OPEN_APP, bytes(0x04, 0x00)).then(() => s.send(Endpoint.HEART_RATE, bytes(0x03, 0x00))).catch(() => {});
  };
}
