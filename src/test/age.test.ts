import { describe, expect, it } from "vitest";
import { AGE_NIGHTS, bodyAge } from "../lib/age";
import type { Day } from "../lib/metrics";
import { dayStart, DEFAULT_PROFILE, shiftDay, type DayKey } from "../lib/model";

const END = "2026-12-20", profile = { ...DEFAULT_PROFILE, age: 40 };
type Habit = { asleep: number; steps: number; rhr: number; late?: number };
const good: Habit = { asleep: 465, steps: 11000, rhr: 50 }, bad: Habit = { asleep: 330, steps: 3000, rhr: 72, late: 90 };
function days(count: number, habit: (back: number) => Habit) {
  const out = new Map<DayKey, Day>();
  for (let back = count - 1; back >= 0; back--) {
    const key = shiftDay(END, -back), h = habit(back), start = dayStart(key) - 3600 + (back % 2 ? 60 : -60) * (h.late ?? 5);
    out.set(key, { key, rhythm: h.late ? 60 : 92, seen: 1300, steps: h.steps, zones: [0, 30, 10, 5, 6, 2], workouts: [], sleep: { asleep: h.asleep, rhr: h.rhr, night: { start, end: start + h.asleep * 60 } } } as unknown as Day);
  }
  return out;
}

describe("Körperalter", () => {
  it("wartet auf 21 Nächte und das eigene Alter", () => {
    expect(bodyAge(days(AGE_NIGHTS - 1, () => good), END, profile)).toMatchObject({ age: null, pace: null, nights: 20 });
    expect(bodyAge(days(60, () => good), END, DEFAULT_PROFILE).age).toBeNull();
    expect(bodyAge(days(AGE_NIGHTS, () => good), END, profile)).toMatchObject({ age: expect.any(Number), pace: null });
  });
  it("macht gute Gewohnheiten jünger und schlechte älter", () => {
    expect(bodyAge(days(180, () => good), END, profile).delta).toBeLessThan(-3);
    expect(bodyAge(days(180, () => bad), END, profile).delta).toBeGreaterThan(4);
  });
  it("zeigt mit dem Alterungsfaktor die Richtung", () => {
    expect(bodyAge(days(180, () => good), END, profile).pace).toBeCloseTo(1, 1);
    expect(bodyAge(days(180, (b) => (b < 30 ? good : bad)), END, profile).pace).toBe(-1);
    expect(bodyAge(days(180, (b) => (b < 30 ? bad : good)), END, profile).pace).toBe(3);
  });
  it("schätzt die VO₂max nur mit gemessenem Höchstpuls und hält Lücken nicht für Stillstand", () => {
    const of = (id: string, p = profile, d = days(60, () => good)) => bodyAge(d, END, p).factors.find((f) => f.id === id)!;
    expect(of("vo2max").long).toBeNull();
    expect(of("vo2max", { ...profile, maxHr: 185, sex: "m" }).long).toBeCloseTo(53.4, 1);
    // Der eigene Wert geht vor, danach der vom Strap.
    expect(of("vo2max", { ...profile, maxHr: 185, sex: "m", vo2max: 60 }).long).toBeCloseTo(60, 5);
    const run = days(60, () => good);
    run.get(END)!.workouts = [{ workout: { start: 1, vo2max: 57 } }] as never;
    expect(of("vo2max", { ...profile, sex: "m" }, run).long).toBeCloseTo(57, 5);
    const gaps = days(60, () => good);
    for (const d of gaps.values()) d.seen = 0;
    expect(of("steps", profile, gaps).years).toBeNull();
  });
});
