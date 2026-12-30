import { describe, expect, it } from "vitest";
import type { Day } from "../lib/metrics";
import { DEFAULT_PROFILE, type Workout } from "../lib/model";
import { vo2Of, vo2OfWorkout } from "../lib/vo2max";

const REST = 53, MAX = 195, KG = 75, deg = 1 / 111_195;
/** Puls, den jemand mit dieser VO₂max bei diesem Bedarf hätte. */
const pulseFor = (need: number, vo2: number) => REST + (0.972 * ((need - 3.5) / (vo2 - 3.5)) + 0.0886) * (MAX - REST);
const base = { id: "x", start: 0, end: 1800, pauses: [], track: [], distance: null } as unknown as Workout;
/** Lauf mit träge steigendem Puls und etwas Rauschen in Ort und Puls. */
function run(vo2: number, speed: (s: number) => number, climb = 0): Workout {
  const track: Workout["track"] = [], hr: Workout["hr"] = []; let far = 0, pulse = 90;
  for (let s = 0; s <= 1800; s++) {
    far += speed(s); pulse += (pulseFor(3.5 + 12 * speed(s) + 0.9 * 60 * speed(s) * climb, vo2) - pulse) / 40;
    hr.push([s, Math.round(pulse + Math.sin(s) * 1.5)]);
    if (s % 4 === 0) track.push([s, 47 + (far + Math.sin(s * 7) * 1.5) * deg, 11, 500 + far * climb, 5]);
  }
  return { ...base, sport: "run", track, hr };
}
const ride = (vo2: number, watt: (s: number) => number): Workout => {
  const hr: Workout["hr"] = [], list: NonNullable<Workout["ride"]> = []; let pulse = 90;
  for (let s = 0; s < 1800; s++) { pulse += (pulseFor(7 + (10.8 * watt(s)) / KG, vo2) - pulse) / 40; hr.push([s, Math.round(pulse)]); list.push([s, watt(s) + Math.sin(s * 3) * 12, 8, 85]); }
  return { ...base, sport: "spin", hr, ride: list };
};
const of = (w: Workout) => vo2OfWorkout(w, REST, MAX, KG);

describe("VO₂max aus Einheiten", () => {
  it("findet aus Tempo und Puls eines gleichmäßigen Laufs den richtigen Wert", () => {
    for (const v of [45, 60]) expect(Math.abs(of(run(v, () => (v === 60 ? 3.3 : 2.6)))! - v)).toBeLessThan(2);
    // Leichte Steigung ist eingerechnet, eine starke zählt nicht.
    expect(Math.abs(of(run(60, () => 3, 0.015))! - 60)).toBeLessThan(2);
    expect(of(run(60, () => 2.6, 0.05))).toBeNull();
  });
  it("findet ihn auch aus Watt, Gewicht und Puls", () => {
    expect(Math.abs(of(ride(55, () => 210))! - 55)).toBeLessThan(2);
    expect(vo2OfWorkout(ride(55, () => 210), REST, MAX, null)).toBeNull();
  });
  it("sagt nichts bei Intervallen, Gehen, zu wenig Anstrengung und zu kurzen Einheiten", () => {
    expect(of(run(60, (s) => (s % 120 < 60 ? 4.5 : 2.3)))).toBeNull();
    expect(of(run(60, () => 1.5))).toBeNull();
    expect(of(ride(60, () => 70))).toBeNull();
    expect(of({ ...run(60, () => 3.3), end: 360 })).toBeNull();
  });
  it("nimmt zuerst das Profil, dann den Strap, dann Läufe, dann Fahrten", () => {
    const list = Array.from({ length: 10 }, (_, i) => ({ key: `2026-12-${10 + i}`, vo2max: i === 3 ? 58 : i === 6 ? 59 : null, sleep: { rhr: REST - 3 }, workouts: i === 5 ? [{ workout: run(61, () => 3.3) }, { workout: ride(56, () => 210) }] : i === 7 ? [{ workout: run(61, () => 3.1) }] : [] })) as unknown as Day[];
    const p = { ...DEFAULT_PROFILE, maxHr: MAX, weight: KG }, all = vo2Of(list, { ...p, vo2max: 60 });
    expect(all.map((v) => [v.source, v.count])).toEqual([["profil", 0], ["strap", 0], ["lauf", 2], ["rad", 1], ["puls", 0]]);
    expect(all[1].value).toBe(59);
    expect(vo2Of(list.map((d) => ({ ...d, vo2max: null })), p)[0].source).toBe("lauf");
  });
});
