import { km, num, speed, speedUnit } from "./format";
import { zoneOf } from "./metrics";
import type { TrackPoint } from "./model";
import { activeSeconds, recorder, type Recording } from "./recorder";
import { sportOf } from "./sports";

/** Live-Aktivität auf dem Sperrbildschirm und in der Dynamic Island. Gezeichnet wird sie in `ios/App/Live`. */
export type Live = { id: string; name: string; symbol: string; /** Beginn ohne die Pausen, Sekunden. */ start: number; /** Gelaufene Sekunden, nur in einer Pause. */ paused?: number; bpm?: number; zone: number; facts: { label: string; value: string; unit: string }[] };

const SYMBOLS: Record<string, string> = { run: "figure.run", walk: "figure.walk", bike: "figure.outdoor.cycle", spin: "figure.indoor.cycle", hike: "figure.hiking", strength: "dumbbell.fill", climb: "figure.climbing", hiit: "figure.highintensity.intervaltraining", treadmill: "figure.run", row: "figure.rower", yoga: "figure.yoga", ball: "sportscourt.fill", swim: "figure.pool.swim", other: "figure.mixed.cardio" };

/** Tempo der letzten halben Minute. */
export function currentSpeed(track: TrackPoint[], now: number, kind: "pace" | "kmh") {
  let from = track.length;
  while (from > 0 && track[from - 1][0] > now - 30) from--;
  const recent = track.slice(from);
  if (recent.length < 2) return "–";
  let m = 0;
  for (let i = 1; i < recent.length; i++) m += Math.hypot((recent[i][1] - recent[i - 1][1]) * 111_195, (recent[i][2] - recent[i - 1][2]) * 111_195 * Math.cos((recent[i][1] * Math.PI) / 180));
  return speed(m, recent.at(-1)![0] - recent[0][0], kind);
}

export function liveOf({ draft: d, distance }: Recording, bounds: number[], now: number): Live {
  const sport = sportOf(d.sport), paused = d.pausedSince !== null, active = activeSeconds(d, now), last = d.hr.at(-1), bpm = !paused && last && now - last[0] < 10 ? last[1] : undefined;
  const facts: Live["facts"] = [];
  if (sport.gps) {
    const kind = sport.speed ?? "kmh";
    facts.push({ label: "Strecke", value: km(distance), unit: "km" }, { label: "Tempo", value: paused ? "–" : currentSpeed(d.track, now, kind), unit: speedUnit(kind) });
  } else if (d.ride?.length) {
    const watts = paused ? [] : d.ride.slice(-3).flatMap((x) => (now - x[0] < 5 && x[1] !== null ? x[1] : []));
    facts.push({ label: "Strecke", value: km(distance), unit: "km" }, { label: "Leistung", value: watts.length ? num(watts.reduce((a, b) => a + b, 0) / watts.length) : "–", unit: "W" });
  } else if (d.hr.length) {
    let sum = 0, top = 0;
    for (const [, v] of d.hr) { sum += v; top = Math.max(top, v); }
    facts.push({ label: "Schnitt", value: num(sum / d.hr.length), unit: "bpm" }, { label: "Höchster", value: num(top), unit: "bpm" });
  }
  return { id: d.id, name: sport.name, symbol: SYMBOLS[sport.id] ?? SYMBOLS.other, start: now - active, ...(paused && { paused: active }), ...(bpm !== undefined && { bpm }), zone: bpm === undefined ? 0 : zoneOf(bpm, bounds), facts };
}

/** So oft wechseln die Werte höchstens, sonst kostet es nur Akku. Start, Pause und Ende erscheinen sofort. */
const PAUSE = 4;
/** Hängt an den Messungen statt an einem Zeitgeber, denn der ruht bei gesperrtem iPhone. */
export function followRecording(bounds: () => number[], show: (l: Live) => Promise<unknown>, end: () => Promise<unknown>): () => void {
  let key = "", at = 0, queue: Promise<unknown> = Promise.resolve(), waiting = false;
  const add = (job: () => Promise<unknown>) => { queue = queue.then(job).catch(() => {}); };
  return recorder.follow(() => {
    const s = recorder.get(), now = Date.now() / 1000;
    if (!s) { if (key) { key = ""; add(end); } return; }
    const k = `${s.draft.id} ${s.draft.pausedSince}`;
    if ((k === key && now - at < PAUSE) || waiting) return;
    key = k; at = now; waiting = true;
    // Erst beim Senden rechnen, dann gilt immer der neueste Stand.
    add(() => { waiting = false; const r = recorder.get(); return r ? show(liveOf(r, bounds(), Date.now() / 1000)) : Promise.resolve(); });
  });
}
