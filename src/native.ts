import { LocalNotifications } from "@capacitor/local-notifications";
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { fitFromText } from "./lib/fit";
import type { HealthSample, HealthState } from "./lib/apple-health";
import type { Live } from "./lib/live";
import type { TrackPoint } from "./lib/model";
import { SCHEDULED, type Notice } from "./lib/notices";

/** Nur in der App. Gegenstück zu `ios/App/App/PulswerkPlugin.swift`. */
type Point = { time: number; lat: number; lon: number; alt?: number; accuracy: number };
type Points = { running: boolean; state: "sucht" | "verboten"; points: Point[] };
interface Plugin {
  gpsStart(): Promise<{ state: Points["state"] }>;
  gpsStop(): Promise<void>;
  gpsPoints(o: { after: number }): Promise<Points>;
  setRefresh(o: { on: boolean }): Promise<void>;
  refreshDone(o: { ok: boolean }): Promise<void>;
  info(): Promise<{ refresh: boolean; expires?: number }>;
  openSettings(): Promise<void>;
  bar(o: { items: { title: string; symbol: string }[]; selected: number; hidden: boolean; action: { symbol: string; label: string } }): Promise<{ glass: boolean }>;
  live(o: Live): Promise<void>;
  liveEnd(): Promise<void>;
  /** Base64. Leer, wenn nichts geteilt wurde. */
  takeFile(): Promise<{ data?: string }>;
  pasteFile(): Promise<{ data?: string }>;
  healthOpen(): Promise<{ state: HealthState; text?: string }>;
  healthRead(): Promise<{ samples: HealthSample[] }>;
  /** Zeiten in Unix-Sekunden, `from` bis `to` ist der Tag. Ohne `kg` wird der eigene Eintrag gelöscht. */
  healthWrite(o: { from: number; to: number; kg?: number; time?: number }): Promise<void>;
  awake(options: { on: boolean }): Promise<void>;
  addListener(name: "gps" | "refresh" | "file", fn: () => void): Promise<PluginListenerHandle>;
  addListener(name: "bar", fn: (e: { index: number }) => void): Promise<PluginListenerHandle>;
}
const plugin = registerPlugin<Plugin>("Pulswerk");

export const gpsRunning = () => plugin.gpsPoints({ after: Date.now() / 1000 }).then((p) => p.running, () => false);

/** Misst auch bei gesperrtem iPhone. Das iPhone hebt die Punkte auf, hier werden sie abgeholt, sobald die Oberfläche wach ist. */
export async function watchGps(after: number, onPoint: (p: TrackPoint) => void, onState: (s: Points["state"]) => void): Promise<() => void> {
  let last = after, busy = false, more = false, stopped = false;
  const pull = async () => {
    if (busy) { more = true; return; }
    busy = true;
    try {
      do {
        more = false;
        const { state, points } = await plugin.gpsPoints({ after: last });
        if (stopped) return;
        if (state === "verboten") onState(state);
        for (const p of points) { last = Math.max(last, p.time); onPoint([p.time, p.lat, p.lon, p.alt ?? null, p.accuracy]); }
      } while (more);
    } catch { /* der nächste Punkt meldet sich wieder */ } finally { busy = false; }
  };
  const listener = await plugin.addListener("gps", () => void pull()), wake = () => void pull();
  document.addEventListener("visibilitychange", wake);
  onState((await plugin.gpsStart()).state);
  void pull();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", wake);
    void listener.remove();
    void plugin.gpsStop();
  };
}

/** iOS weckt die App ab und zu für etwa 30 Sekunden. Ohne Rückmeldung bekäme sie seltener Gelegenheit. */
export async function onRefresh(job: () => Promise<unknown>): Promise<() => void> {
  const l = await plugin.addListener("refresh", () => {
    void Promise.race([job().then(() => true, () => false), new Promise<boolean>((r) => setTimeout(r, 25_000, false))]).then((ok) => plugin.refreshDone({ ok })).catch(() => {});
  });
  return () => void l.remove();
}
export const setRefresh = (on: boolean) => plugin.setRefresh({ on });
export const appInfo = () => plugin.info().catch(() => ({ refresh: true, expires: undefined }));
export const openSettings = () => plugin.openSettings();

/** Gibt zurück, ob das iPhone die Leiste zeichnet. */
export const showBar = (o: Parameters<Plugin["bar"]>[0]) => plugin.bar(o).then((r) => r.glass);
/** `index` -1 ist der runde Knopf daneben. */
export async function onBarTap(tap: (index: number) => void): Promise<() => void> {
  const l = await plugin.addListener("bar", (e) => tap(e.index));
  return () => void l.remove();
}

export const showLive = (l: Live) => plugin.live(l);
/** Hält den Bildschirm an. Nach dem Neuladen der Oberfläche gilt wieder die Einstellung des iPhones. */
export const keepAwake = (on: boolean) => plugin.awake({ on });
export const endLive = () => plugin.liveEnd();

export const pasteFit = async () => fitFromText((await plugin.pasteFile()).data ?? "");
/** Dateien, die eine andere App mit Pulswerk geteilt hat, auch die, mit der die App gerade gestartet ist. */
export async function onSharedFile(fn: (file: ArrayBuffer) => void): Promise<() => void> {
  const take = async () => { const { data } = await plugin.takeFile(); if (data !== undefined) fn(fitFromText(data) ?? new ArrayBuffer(0)); };
  const l = await plugin.addListener("file", () => void take());
  await take();
  return () => void l.remove();
}

export const openHealth = () => plugin.healthOpen();
export const readHealth = async () => (await plugin.healthRead()).samples;
export const writeHealth = (day: { from: number; to: number }, entry?: { kg: number; time: number }) => plugin.healthWrite({ ...day, ...entry });
/** Text aus der Zwischenablage. Die App bekommt ihn als Base64. */
export const pasteText = async () => { const { data } = await plugin.pasteFile(); return data ? new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))) : ""; };

export const mayNotify = async () => (await LocalNotifications.checkPermissions()).display === "granted";
export const askNotify = async () => (await LocalNotifications.requestPermissions()).display === "granted";
/** Geplante werden jedes Mal ersetzt, sofortige kommen dazu. */
export async function deliver(list: Notice[]) {
  await LocalNotifications.cancel({ notifications: SCHEDULED.map((id) => ({ id })) });
  if (list.length && (await mayNotify())) await LocalNotifications.schedule({ notifications: list.map(({ id, title, body, to, at }) => ({ id, title, body, extra: { to }, ...(at === null ? {} : { schedule: { at: new Date(at * 1000) } }) })) });
}
export async function onNoticeTap(go: (to: string) => void): Promise<() => void> {
  const l = await LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => { const to: unknown = notification.extra?.to; if (typeof to === "string") go(to); });
  return () => void l.remove();
}
