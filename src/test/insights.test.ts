import { describe, expect, it } from "vitest";
import { describe as facts, replay, validCoachKey } from "../lib/coach";
import { demoData } from "../lib/demo";
import { effects } from "../lib/habits";
import { buildDays, type Day } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE, emptyData, shiftDay, type Journal, type StrengthSet, type Workout } from "../lib/model";
import { muscleLoad, validSet } from "../lib/muscles";

const T = 1_790_000_000, DAY = 86400;
const lift = (id: string, start: number, sets?: StrengthSet[]): Workout => ({ id, sport: "strength", start, end: start + 3600, pauses: [], hr: [], track: [], distance: null, sets });
const bench = (weight: number, reps: number): StrengthSet => ({ exercise: "bench", weight, reps });

describe("Muskelbelastung", () => {
  it("zählt Sätze nahe am Maximum voll und leichte kaum", () => {
    // 100 kg mal 10 heißt Maximum 133 kg, also genau am Limit. Mit 50 kg wären 50 Wiederholungen möglich.
    const hard = lift("a", T, [bench(100, 10)]), easy = lift("b", T, [bench(100, 10), bench(50, 10)]);
    expect(muscleLoad(hard, [hard], null)!.load).toBeCloseTo(4);
    expect(muscleLoad(easy, [easy], null)!.load).toBeCloseTo(4.16);
    expect(muscleLoad(hard, [hard], null)).toMatchObject({ volume: 1000, sets: 1, groups: { Brust: 1, Arme: 0.5, Beine: 0 } });
  });
  it("vergleicht mit dem Besten der letzten 90 Tage, nicht mit später oder länger her", () => {
    const now = lift("n", T, [bench(60, 10)]), at = (days: number) => lift("x", T + days * DAY, [bench(100, 10)]);
    expect(muscleLoad(now, [now, at(-30)], null)!.load).toBeLessThan(1);
    expect(muscleLoad(now, [now, at(-100), at(5)], null)!.load).toBeCloseTo(4);
  });
  it("rechnet das Körpergewicht mit, überspringt Unbekanntes und prüft Eingaben", () => {
    const w = lift("a", T, [{ exercise: "pullup", weight: 0, reps: 8 }, { exercise: "gibtsnicht", weight: 5, reps: 5 }]);
    expect(muscleLoad(w, [w], 80)).toMatchObject({ volume: 640, sets: 1 });
    expect(muscleLoad(lift("a", T), [], 80)).toBeNull();
    expect([bench(50, 0), bench(-1, 5), bench(NaN, 5), bench(50, 5.5)].some(validSet)).toBe(false);
    expect(validSet(bench(0, 12))).toBe(true);
  });
  it("erhöht die Belastung des Tages, auch ohne Puls", () => {
    const sets = Array.from({ length: 15 }, () => bench(100, 8)), day = (s?: StrengthSet[]) => buildDays({ ...emptyData(), workouts: [lift("a", T, s)] }, DEFAULT_PROFILE, T + 7200).get(dayKey(T))!;
    expect(day().strain).toBeNull();
    expect(day(sets).strain).toBeGreaterThan(5);
  });
});

describe("Wirkung der Gewohnheiten", () => {
  const first = "2026-09-01", days = new Map<string, Day>(), journal: Journal = {};
  for (let i = 0; i <= 30; i++) {
    const key = shiftDay(first, i), drank = i > 0 && (i - 1) % 3 === 0;
    days.set(key, { key, recovery: { score: (drank ? 45 : 65) + (i % 4) }, sleep: null } as unknown as Day);
    if (i < 30) journal[key] = [...(i % 3 === 0 ? ["alkohol"] : []), ...(i % 2 ? ["lesen"] : []), ...(i < 2 ? ["krank"] : [])];
  }
  const list = effects(days, journal, shiftDay(first, 30)), of = (id: string) => list.find((e) => e.id === id)!;
  it("ordnet einen Eintrag dem nächsten Morgen zu", () => {
    expect(of("alkohol")).toMatchObject({ yes: 10, no: 20, clear: true });
    expect(of("alkohol").diff!.recovery).toBeCloseTo(-20, 0);
    expect(list[0].id).toBe("alkohol");
  });
  it("hält sich bei Zufall und zu wenigen Tagen zurück", () => {
    expect(of("lesen").clear).toBe(false);
    expect(of("krank")).toMatchObject({ yes: 2, diff: null, clear: false });
  });
});

describe("Coach", () => {
  it("nennt Werte, aber keine Orte und Kennungen", () => {
    const now = new Date(2026, 9, 14, 21).getTime() / 1000, data = demoData(now), days = buildDays(data, { ...DEFAULT_PROFILE, age: 30 }, now), text = facts(days, data, { ...DEFAULT_PROFILE, age: 30 }, dayKey(now), now);
    expect(text).toMatch(/Belastungsziel heute: \d+ bis \d+/);
    expect(text).toMatch(/Kraftsätze.*Brust [1-9]/);
    expect(text.split("\n").filter((l) => /^2026-/.test(l))).toHaveLength(30);
    const [, lat, lon] = data.workouts.find((w) => w.track.length)!.track[0];
    expect([String(lat).slice(0, 6), String(lon).slice(0, 6), "demo-", "undefined", "NaN"].filter((x) => text.includes(x))).toEqual([]);
  });
  it("nimmt nur passende Schlüssel und schickt Denkschritte vor einem Modellwechsel nicht zurück", () => {
    expect(["sk-ant-api03-" + "a".repeat(40), "sk-ant-admin01-" + "a".repeat(40), "abc", "00".repeat(16)].map(validCoachKey)).toEqual([true, false, false, false]);
    const content = [{ type: "thinking" }, { type: "text" }, { type: "fallback" }, { type: "thinking" }, { type: "text" }] as Parameters<typeof replay>[0];
    expect(replay(content).map((b) => b.type)).toEqual(["text", "fallback", "thinking", "text"]);
    expect(replay(content.slice(3))).toHaveLength(2);
  });
});
