import { describe, expect, it } from "vitest";
import { cooldown } from "../lib/cooldown";
import { Minutes, type Workout } from "../lib/model";

const T = 1_790_000_040 - (1_790_000_040 % 60), END = T + 1800;
const workout = (after: [number, number][], last = 160): Workout => ({ id: "1", sport: "run", start: T, end: END, pauses: [], hr: Array.from({ length: 1800 }, (_, i) => [T + i, last]), after, track: [], distance: null });
/** Fällt je Sekunde um 0,2 Schläge bis 80. */
const falling = (count: number) => Array.from({ length: count }, (_, s): [number, number] => [END + s, Math.round(Math.max(80, 160 - s / 5))]);

describe("Pulserholung", () => {
  it("misst bis zur Grenze und den Abfall nach einer und zwei Minuten", () => {
    // Ruhepuls 50, Höchstpuls 180: Grenze 89.
    expect(cooldown(workout(falling(600)), new Minutes(), 50, 180)).toMatchObject({ from: 160, target: 89, seconds: 353, drop: [12, 24] });
  });
  it("zählt kurzes Absinken nicht als erholt", () => {
    const dip = falling(900).map(([t, v]): [number, number] => [t, t > END + 100 && t < END + 120 ? 85 : v]);
    expect(cooldown(workout(dip), new Minutes(), 50, 180)!.seconds).toBe(353);
  });
  it("lässt sich von einem einzelnen Ausreißer nicht zurücksetzen", () => {
    const spike = falling(900).map(([t, v]): [number, number] => [t, t === END + 380 ? 100 : v]);
    expect(cooldown(workout(spike), new Minutes(), 50, 180)!.seconds).toBe(353);
  });
  it("zählt auf dem Rad ab dem letzten Tritt, auch wenn er nach dem Ende liegt", () => {
    const ride = (stop: number): Workout["ride"] => Array.from({ length: 2400 }, (_, i) => [T + i, T + i <= stop ? 200 : 0, 8, T + i <= stop ? 85 : 0]);
    const late = Array.from({ length: 1200 }, (_, s): [number, number] => [END + s, Math.round(Math.max(80, 160 - Math.max(0, s - 300) / 5))]);
    expect(cooldown({ ...workout(late), ride: ride(END + 300) }, new Minutes(), 50, 180)).toMatchObject({ end: END + 300, pedal: true, from: 160, seconds: 353, drop: [12, 24] });
    const early: Workout = { ...workout(falling(900)), ride: ride(END - 300) };
    expect(cooldown(early, new Minutes(), 50, 180)!.seconds).toBe(653);
    expect(cooldown({ ...workout(falling(600)), ride: [[T, null, 8, null]] }, new Minutes(), 50, 180)).toMatchObject({ end: END, pedal: false });
  });
  it("macht mit Minutenwerten weiter und sagt, wenn die Messung nicht reicht", () => {
    expect(cooldown(workout(falling(180)), new Minutes(), 50, 180)).toMatchObject({ seconds: null, seen: 179 });
    const m = new Minutes();
    for (let i = 0; i < 20; i++) m.put(END + i * 60, i < 8 ? 110 : 85, 0, true);
    expect(cooldown(workout(falling(180)), m, 50, 180)!.seconds).toBe(480);
    expect(cooldown(workout([]), m, 50, 180)).toMatchObject({ seconds: 480, drop: [null, null] });
    expect(cooldown(workout(falling(180)), m, 50, 180, END + 300)!.seconds).toBeNull();
  });
  it("lässt es weg, wenn der Puls schon niedrig war oder nichts gemessen ist", () => {
    expect(cooldown(workout(falling(600), 85), new Minutes(), 50, 180)).toBeNull();
    expect(cooldown(workout([]), new Minutes(), 50, 180)).toBeNull();
  });
});
