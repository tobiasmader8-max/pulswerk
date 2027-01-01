import { describe, expect, it } from "vitest";
import { countingOf, isIll } from "../lib/behaviors";
import { demoData } from "../lib/demo";
import { buildDays, type Day, type WorkoutStats } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE, shiftDay, type Workout } from "../lib/model";
import { adviceFor, counsel, restHours, restLines, targetOf } from "../lib/rest";

const noon = new Date(2026, 11, 30, 12).getTime() / 1000, today = dayKey(noon), p = { ...DEFAULT_PROFILE, age: 30, weight: 78 }, data = demoData(noon, 90);
const score = (d: Day, v: number | null, strain = 1): Day => ({ ...d, strain, recovery: v === null ? null : { score: v, nights: 60, contributors: [] } });

describe("Krank und Warnzeichen", () => {
  it("liest die Antwort von heute, sonst die von gestern", () => {
    expect([isIll(["!", "krank"], undefined), isIll(undefined, ["!", "fieber"]), isIll(["!", "!krank"], ["!", "krank"]), isIll(["!"], ["!", "erkaeltung"]), isIll(undefined, undefined), isIll(["!", "alkohol"], ["!"])]).toEqual([true, true, false, true, false, false]);
  });
  it("gibt der Tagesberechnung nur Krankheit und Schlaf am Tag weiter", () => {
    expect([countingOf(["!", "krank", "lesen"]), countingOf(["!", "!krank", "alkohol"]), countingOf(["!", "lesen"]), countingOf(undefined)]).toEqual([["!", "krank"], ["!", "!krank"], null, null]);
  });
  it("rät krank überall zur Pause, egal wie gut die Erholung ist", () => {
    const days = buildDays({ ...data, journal: { ...data.journal, [today]: ["!", "krank"] } }, p, noon), day = score(days.get(today)!, 95);
    expect(day.ill).toBe(true);
    for (const d of [day, score(day, null), score(day, 95, 9)]) { const a = adviceFor(d, days, noon); expect(a).toMatchObject({ limit: "krank", target: [0, 4], wait: null, title: "Heute Pause" }); expect(`${a.title} ${a.text}`).not.toMatch(/fehlen noch|passt heute/); expect(counsel(d, days, noon, [])!.title).toBe("Heute Pause"); }
    expect(restLines({ hours: 0, ready: noon - 9, end: noon - 99 }, 95, noon, "krank")).toMatchObject({ title: "Heute Pause", go: false });
    expect(adviceFor(day, days, noon + 10 * 3600).text).toContain("wenn es dir besser geht");
  });
  it("deckelt das Ziel, wenn mehrere Werte zwei Nächte abweichen, und hebt ein niedriges nie an", () => {
    const days = new Map(buildDays(data, p, noon));
    for (const k of [today, shiftDay(today, -1)]) { const d = days.get(k)!; days.set(k, { ...d, ill: false, sleep: { ...d.sleep!, hrv: 15, rhr: 90 } }); }
    const at = (v: number) => targetOf(score(days.get(today)!, v), days)!;
    expect(at(95)).toEqual([4, 8]); expect(at(5)[1]).toBeLessThanOrEqual(8);
    expect(adviceFor(score(days.get(today)!, 95), days, noon)).toMatchObject({ limit: "zeichen", title: "Heute höchstens locker" });
  });
});

describe("Pause", () => {
  const w = (sport: string) => ({ sport }) as Workout, s = (strain: number) => ({ strain, hard: 0.5, active: 3600, zones: [0, 0, 20, 20, 15, 0] }) as unknown as WorkoutStats;
  it("ändert sich je Punkt Erholung nur wenig", () => { for (let v = 0; v < 100; v++) { const step = restHours(w("run"), s(14), v) - restHours(w("run"), s(14), v + 1); expect(step).toBeGreaterThanOrEqual(0); expect(step).toBeLessThan(0.6); } });
  it("kürzt die Mindestpause fürs Klettern und für Kraft nie", () => { for (const v of [null, 10, 50, 100]) for (const habit of [1, 0.55]) { expect(restHours(w("climb"), s(6), v, habit)).toBeGreaterThanOrEqual(18); expect(restHours(w("strength"), s(6), v, habit)).toBeGreaterThanOrEqual(24); } });
});
