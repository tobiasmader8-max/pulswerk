import { useSyncExternalStore } from "react";
import { getMeta, setMeta } from "./db";
import { accepts, GAP, pausedSeconds, trackDistance } from "./geo";
import type { RideSample, TrackPoint, Workout } from "./model";
import { rideMeters } from "./ride";
import { sportOf } from "./sports";
import { IN_APP } from "../platform";
import { feel } from "./haptics";

export type GpsState = "aus" | "sucht" | "gut" | "schwach" | "verboten" | "fehlt";
export type Draft = Omit<Workout, "end" | "distance"> & { pausedSince: number | null; saved: number };
export type Recording = { draft: Draft; distance: number; gps: GpsState; awake: boolean; gaps: number };

const DRAFT = "draft";
const seconds = () => Date.now() / 1000;

/** Läuft unabhängig von der Ansicht weiter und sichert sich alle paar Sekunden. */
class Recorder {
  private state: Recording | null = null;
  private listeners = new Set<() => void>();
  private unwatch: (() => void) | null = null;
  private lock: WakeLockSentinel | null = null;
  /** Ob der Bildschirm anbleiben soll. */
  private keep = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  readonly subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  readonly get = () => this.state;
  private followers = new Set<() => void>();
  /** Wie `subscribe`, aber auch bei jedem Pulswert. */
  readonly follow = (fn: () => void) => { this.followers.add(fn); fn(); return () => { this.followers.delete(fn); }; };
  private tell() { this.followers.forEach((fn) => fn()); }
  private set(change: Partial<Recording>) {
    if (!this.state) return;
    this.state = { ...this.state, ...change };
    this.listeners.forEach((fn) => fn());
    this.tell();
  }

  start(sport: string) {
    const start = seconds();
    this.run({ id: String(Math.round(start * 1000)), sport, start, pauses: [], hr: [], track: [], pausedSince: null, saved: start });
  }
  /** Nur in der App: Die Oberfläche wurde neu geladen, während das iPhone weiter gemessen hat. */
  adopt(draft: Draft) { this.run(draft); }
  /** Setzt eine unterbrochene Aufzeichnung fort. Die Zeit dazwischen gilt als Pause. */
  continue(draft: Draft) {
    const from = draft.pausedSince ?? draft.saved;
    this.run({ ...draft, pauses: [...draft.pauses, [from, seconds()]], pausedSince: null });
  }

  private run(draft: Draft) {
    this.state = { draft, distance: draft.ride ? rideMeters(draft.ride, draft.pauses) : trackDistance(draft.track, draft.pauses), gps: sportOf(draft.sport).gps ? "sucht" : "aus", awake: false, gaps: 0 };
    this.listeners.forEach((fn) => fn());
    this.tell();
    if (sportOf(draft.sport).gps) this.locate();
    if (this.keep) void this.stayAwake();
    document.addEventListener("visibilitychange", this.visible);
    this.timer = setInterval(() => void this.save(), 5000);
    void this.save();
  }

  private locate() {
    if (IN_APP) {
      const { id, track, start } = this.state!.draft, mine = () => this.state?.draft.id === id;
      void import("../native").then((n) => n.watchGps(track.at(-1)?.[0] ?? start, (p) => { if (mine()) this.point(p); }, (gps) => { if (mine() && !(gps === "sucht" && this.state!.gps !== "verboten")) this.set({ gps }); }))
        .then((end) => { if (mine()) this.unwatch = end; else end(); }, () => { if (mine()) this.set({ gps: "fehlt" }); });
      return;
    }
    if (!navigator.geolocation) return this.set({ gps: "fehlt" });
    const watch = navigator.geolocation.watchPosition(
      ({ coords: c, timestamp }) => this.point([timestamp / 1000, c.latitude, c.longitude, c.altitude, c.accuracy]),
      (e) => this.set({ gps: e.code === e.PERMISSION_DENIED ? "verboten" : "sucht" }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    this.unwatch = () => navigator.geolocation.clearWatch(watch);
  }

  private point(p: TrackPoint) {
    const s = this.state;
    if (!s || s.draft.pausedSince !== null || p[0] < s.draft.start - 5) return;
    const gps = p[4] <= 20 ? "gut" : "schwach", { track, pauses } = s.draft, last = track.at(-1);
    if (!accepts(last, p, sportOf(s.draft.sport).maxSpeed)) { if (gps !== s.gps) this.set({ gps }); return; }
    const next = [...track, p], distance = trackDistance(next, pauses);
    if (Math.floor(distance / 1000) > Math.floor(s.distance / 1000)) feel("erfolg");
    this.set({ gps, draft: { ...s.draft, track: next }, distance, gaps: s.gaps + (last && p[0] - last[0] > GAP && !pausedSeconds(last[0], p[0], pauses) ? 1 : 0) });
    // Im Hintergrund ruht der Zeitgeber, die Punkte kommen trotzdem.
    if (seconds() - s.draft.saved > 5) void this.save();
  }

  pulse(bpm: number) {
    const s = this.state;
    if (!s || s.draft.pausedSince !== null) return;
    s.draft.hr.push([seconds(), bpm]);
    this.tell();
    if (seconds() - s.draft.saved > 5) void this.save();
  }

  /** Vom Rad im Zimmer. Nur dort, denn draußen misst das GPS die Strecke. */
  ride(sample: RideSample) {
    const s = this.state;
    if (!s || s.draft.pausedSince !== null || s.draft.sport !== "spin") return;
    const ride = (s.draft.ride ??= []);
    ride.push(sample);
    const distance = s.distance + rideMeters([...ride.slice(-2, -1), sample], s.draft.pauses, sample[0]);
    if (Math.floor(distance / 1000) > Math.floor(s.distance / 1000)) feel("erfolg");
    this.set({ distance });
    if (seconds() - s.draft.saved > 5) void this.save();
  }

  pause() { if (this.state && this.state.draft.pausedSince === null) { this.set({ draft: { ...this.state.draft, pausedSince: seconds() } }); void this.save(); } }
  resume() {
    const d = this.state?.draft;
    if (!d || d.pausedSince === null) return;
    this.set({ draft: { ...d, pauses: [...d.pauses, [d.pausedSince, seconds()]], pausedSince: null } });
    void this.save();
  }

  /** Beendet die Aufnahme. Der Entwurf bleibt liegen, bis das Training wirklich gespeichert ist. */
  finish(): Workout | null {
    const s = this.state;
    if (!s) return null;
    const w = toWorkout(s.draft, s.draft.pausedSince ?? seconds());
    this.stop();
    return w;
  }
  discard() { this.stop(); return setMeta(DRAFT, undefined); }

  private stop() {
    this.unwatch?.();
    this.unwatch = null;
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.visible);
    this.sleep();
    this.state = null;
    this.listeners.forEach((fn) => fn());
    this.tell();
  }

  private save() {
    const d = this.state?.draft;
    if (!d) return;
    d.saved = seconds();
    return setMeta(DRAFT, d).catch(() => {});
  }

  private readonly visible = () => { if (document.visibilityState === "visible") { if (this.keep) void this.stayAwake(); } else void this.save(); };
  /** Gilt sofort, auch mitten in einer Aktivität. */
  keepScreen(on: boolean) {
    if (on === this.keep) return;
    this.keep = on;
    if (!this.state) return;
    if (on) void this.stayAwake(); else this.sleep();
  }
  private sleep() {
    if (IN_APP) { if (this.state?.awake) void import("../native").then((n) => n.keepAwake(false)).catch(() => {}); }
    else { void this.lock?.release().catch(() => {}); this.lock = null; }
    if (this.state?.awake) this.set({ awake: false });
  }
  /** GPS läuft im Browser nur, solange die Seite sichtbar ist. In der App ist es Geschmackssache. */
  private async stayAwake() {
    if (IN_APP) {
      this.set({ awake: true });
      return void import("../native").then((n) => n.keepAwake(!!this.state?.awake)).catch(() => {});
    }
    if (this.lock && !this.lock.released) return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!this.state || !this.keep) return void lock.release();
      this.lock = lock;
      this.set({ awake: true });
      lock.addEventListener("release", () => { if (this.lock === lock) this.set({ awake: false }); });
    } catch {
      this.set({ awake: false });
    }
  }
}

export function toWorkout(d: Draft, end: number): Workout {
  const track = d.track.filter((p) => p[0] <= end + 5);
  const ride = d.ride?.filter((s) => s[0] <= end), rode = ride?.length ? Math.round(rideMeters(ride, d.pauses, end)) : 0;
  return { id: d.id, sport: d.sport, start: d.start, end, pauses: d.pauses, hr: d.hr, track, ...(ride?.length ? { ride } : {}), distance: rode ? rode : track.length > 1 ? Math.round(trackDistance(track, d.pauses)) : null };
}
export const loadDraft = () => getMeta<Draft>(DRAFT);
export const clearDraft = () => setMeta(DRAFT, undefined);

export const recorder = new Recorder();
export const useRecording = () => useSyncExternalStore(recorder.subscribe, recorder.get);
export const activeSeconds = (d: Draft, now: number) => Math.max(0, (d.pausedSince ?? now) - d.start - pausedSeconds(d.start, now, d.pauses));
