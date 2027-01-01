import { describe, expect, it } from "vitest";
import { AGE_NIGHTS, bodyAge, limits, weekAge, yearsOf } from "../lib/age";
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
  it("zählt, was für einen Wert noch fehlt", () => {
    const of = (id: string) => bodyAge(days(3, () => good), END, profile).factors.find((f) => f.id === id)!;
    expect([of("sleep").count, of("easy").count, of("strength").count, of("vo2max").count]).toEqual([{ have: 3, need: 7 }, { have: 3, need: 7 }, { have: 3, need: 14 }, null]);
  });
  it("macht gute Gewohnheiten jünger und schlechte älter", () => {
    expect(bodyAge(days(180, () => good), END, profile).delta).toBeLessThan(-3);
    expect(bodyAge(days(180, () => bad), END, profile).delta).toBeGreaterThan(2.5);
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
  it("rechnet Risiken aus Studien in Jahre um", () => {
    // 9 % mehr Risiko sind rund ein Jahr, es zählt zur Hälfte.
    expect(yearsOf("rhr", 70, profile)).toBeCloseTo((Math.log(1.09) / Math.log(2)) * 4, 5);
    for (const [id, usual] of [["sleep", 390], ["rhythm", 80], ["steps", 6000], ["easy", 150], ["hard", 10], ["strength", 10], ["rhr", 60]] as const) expect(yearsOf(id, usual, profile)).toBeCloseTo(0, 1);
    expect(yearsOf("steps", 2000, profile) - yearsOf("steps", 7000, profile)).toBeCloseTo((-Math.log(0.53) / Math.log(2)) * 4, 5);
    expect(limits("vo2max")[0]).toBeCloseTo(-2.6, 1);
  });
  it("ändert sich nur montags", () => {
    // Der 20.12.2026 ist ein Sonntag, die Woche beginnt am 14.
    const list = days(180, (b) => (b < 7 ? bad : good)), week = Array.from({ length: 7 }, (_, i) => weekAge(list, shiftDay(END, -i), profile));
    expect(new Set(week.map((a) => a.age)).size).toBe(1);
    expect(week[0]).toMatchObject({ until: "2026-12-13", next: "2026-12-21" });
    // Fehlt einem Teil noch etwas, zählt er bis heute, nicht nur bis Sonntag.
    const late = new Map([...days(60, () => good)].map(([k, d]) => [k, k > shiftDay(END, -4) ? d : { ...d, seen: 0 }])), easy = weekAge(late, END, profile).factors.find((f) => f.id === "easy")!;
    expect([easy.long, easy.count]).toEqual([null, { have: 4, need: 7 }]);
    expect(weekAge(list, shiftDay(END, -7), profile).until).toBe("2026-12-06");
    // Der erste Wert erscheint, sobald genug Nächte da sind, und bleibt dann ebenso stehen.
    const first = days(AGE_NIGHTS + 2, () => good);
    expect([weekAge(first, END, profile).until, weekAge(first, shiftDay(END, -3), profile).age]).toEqual([shiftDay(END, -2), null]);
  });
});
