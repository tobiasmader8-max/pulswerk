import { describe, expect, it } from "vitest";
import { cooldown, fallText } from "../lib/cooldown";
import { Minutes, type Workout } from "../lib/model";

const T = 1_790_000_040 - (1_790_000_040 % 60), END = T + 1800;
const workout = (after: [number, number][], last = 160): Workout => ({ id: "1", sport: "run", start: T, end: END, pauses: [], hr: Array.from({ length: 1800 }, (_, i) => [T + i, last]), after, track: [], distance: null });
/** Fällt je Sekunde um 0,2 Schläge bis 80. */
const falling = (count: number) => Array.from({ length: count }, (_, s): [number, number] => [END + s, Math.round(Math.max(80, 160 - s / 5))]);

describe("Pulserholung", () => {
  it("misst den Abfall nach einer und zwei Minuten und den halben Weg", () => {
    // Ruhepuls 50: Der halbe Weg von 160 liegt bei 105.
    expect(cooldown(workout(falling(600)), new Minutes(), 50, 180)).toMatchObject({ from: 160, drop: [12, 24], rough: false, half: { bpm: 105, seconds: 273 } });
  });
  it("lässt sich von kurzem Absinken und einzelnen Ausreißern nicht täuschen", () => {
    const dip = falling(900).map(([t, v]): [number, number] => [t, t > END + 100 && t < END + 115 ? 95 : t === END + 300 ? 125 : v]);
    expect(cooldown(workout(dip), new Minutes(), 50, 180)!.half.seconds).toBe(273);
  });
  it("sucht nur zehn Minuten lang, danach ist es Alltag", () => {
    const busy = Array.from({ length: 5400 }, (_, s): [number, number] => [END + s, s < 5000 ? 120 : 80]), c = cooldown(workout(busy), new Minutes(), 50, 180)!;
    expect(c).toMatchObject({ drop: [40, 40], half: { seconds: null } });
    expect(c.points.at(-1)![0]).toBeLessThanOrEqual(END + 600);
  });
  it("zählt auf dem Rad ab dem letzten Tritt, auch wenn er nach dem Ende liegt", () => {
    const ride = (stop: number): Workout["ride"] => Array.from({ length: 2400 }, (_, i) => [T + i, T + i <= stop ? 200 : 0, 8, T + i <= stop ? 85 : 0]);
    const late = Array.from({ length: 1200 }, (_, s): [number, number] => [END + s, Math.round(Math.max(80, 160 - Math.max(0, s - 300) / 5))]);
    expect(cooldown({ ...workout(late), ride: ride(END + 300) }, new Minutes(), 50, 180)).toMatchObject({ end: END + 300, pedal: true, from: 160, drop: [12, 24] });
    expect(cooldown({ ...workout(falling(600)), ride: [[T, null, 8, null]] }, new Minutes(), 50, 180)).toMatchObject({ end: END, pedal: false });
  });
  it("schätzt den Abfall aus Minutenwerten, wenn es nichts Genaueres gibt", () => {
    const m = new Minutes();
    for (let i = 1; i < 20; i++) m.put(END + i * 60, Math.max(80, 160 - i * 15), 0, true);
    expect(cooldown(workout([]), m, 50, 180)).toMatchObject({ drop: [15, 30], rough: true, half: { seconds: 240 } });
    expect(cooldown(workout([]), m, 50, 180, END + 90)).toMatchObject({ drop: [15, null] });
  });
  it("nennt einen steigenden Puls beim Namen", () => {
    const up = cooldown(workout(Array.from({ length: 300 }, (_, s): [number, number] => [END + s, 165])), new Minutes(), 50, 180)!;
    expect([up.drop[0], ...[32, -5, 0].map(fallText)]).toEqual([-5, "−32", "+5", "0"]);
  });
  it("lässt es weg, wenn der Puls schon niedrig war oder zu wenig gemessen ist", () => {
    expect(cooldown(workout(falling(600), 85), new Minutes(), 50, 180)).toBeNull();
    expect(cooldown(workout([]), new Minutes(), 50, 180)).toBeNull();
    expect(cooldown(workout(falling(40)), new Minutes(), 50, 180)).toBeNull();
  });
});
