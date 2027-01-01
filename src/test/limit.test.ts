import { describe, expect, it } from "vitest";
import { answerOf, BEHAVIORS, FIRST, isBehavior, withAnswer } from "../lib/behaviors";
import { briefing } from "../lib/briefing";
import { describe as facts } from "../lib/coach";
import { nightOf } from "../lib/readings";
import { statusOn, validStatus, withStatus } from "../lib/status";
import { demoData } from "../lib/demo";
import { buildDays, type Day, type WorkoutStats } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE, shiftDay, type Workout } from "../lib/model";
import { adviceFor, counsel, restHours, restLines, targetOf } from "../lib/rest";

const noon = new Date(2026, 11, 30, 12).getTime() / 1000, today = dayKey(noon), p = { ...DEFAULT_PROFILE, age: 30, weight: 78 }, data = demoData(noon, 90);
const score = (d: Day, v: number | null, strain = 1): Day => ({ ...d, strain, recovery: v === null ? null : { score: v, nights: 60, contributors: [] } });

describe("Krank und Warnzeichen", () => {
  it("merkt sich den Status je Tag und lässt ihn ablaufen", () => {
    const a = withStatus(undefined, "2027-01-03", "krank", "2027-01-05"), at = (l: typeof a, d: string) => statusOn(l, d)?.kind ?? "aktiv";
    expect(["2027-01-02", "2027-01-03", "2027-01-05", "2027-01-06"].map((d) => at(a, d))).toEqual(["aktiv", "krank", "krank", "aktiv"]);
    // Verlängern behält den Beginn, gesund melden lässt die Tage davor stehen.
    const b = withStatus(a, "2027-01-04", "krank"); expect(b).toEqual([{ from: "2027-01-03", kind: "krank" }]);
    const c = withStatus(b, "2027-01-08", "aktiv"); expect([at(c, "2027-01-07"), at(c, "2027-01-08")]).toEqual(["krank", "aktiv"]);
    const d = withStatus(c, "2027-01-08", "verletzt"); expect(d).toHaveLength(2); expect(validStatus(d)).toBe(true);
    // Ein Versehen am selben Tag hinterlässt nichts.
    expect(withStatus(withStatus(undefined, "2027-01-03", "pausiert"), "2027-01-03", "aktiv")).toEqual([]);
    expect([validStatus([{ from: "x", kind: "krank" }]), validStatus([{ from: "2027-01-03", kind: "müde" }]), validStatus([{ from: "2027-01-03", kind: "krank", until: "2027-01-01" }])]).toEqual([false, false, false]);
  });
  it("fragt im Tagebuch nicht mehr nach Krankheit, alte Antworten bleiben", () => {
    expect([FIRST.includes("krank"), BEHAVIORS.some((b) => b.id === "krank"), isBehavior("krank")]).toEqual([false, false, true]);
    expect([answerOf(["krank"], "krank"), answerOf(["alkohol"], "krank"), withAnswer(["alkohol"], "lesen", true).includes("!krank")]).toEqual([true, false, true]);
  });
  it("richtet Ziel, Rat, Fragen und Coach nach dem Status, egal wie gut die Erholung ist", () => {
    for (const [kind, title, hi] of [["krank", "Heute Pause", 4], ["verletzt", "Verletzung schonen", 8], ["pausiert", "Auszeit vom Training", 8]] as const) {
      const q = { ...p, status: withStatus(undefined, today, kind) }, days = buildDays(data, q, noon), day = score(days.get(today)!, 95);
      for (const d of [day, score(day, null), score(day, 95, 9)]) { const a = adviceFor(d, days, noon); expect(a).toMatchObject({ limit: kind, target: [0, hi], wait: null, title }); expect(`${a.title} ${a.text}`).not.toMatch(/fehlen noch|passt heute/); expect(counsel(d, days, noon, [])!.title).toBe(title); }
      expect(restLines({ hours: 0, ready: noon - 9, end: noon - 99 }, 95, noon, kind)).toMatchObject({ title, go: false });
      expect(facts(days, data, q, today, noon)).toContain(`STATUS, von der Person selbst eingestellt: ${kind} seit ${today}`);
      expect(briefing(days, data, q, today, noon).questions.join()).not.toContain("Welches Training passt heute");
      expect(nightOf(day)).not.toBe(nightOf({ ...day, status: undefined }));
      expect(days.get(shiftDay(today, -1))!.status).toBeUndefined();
    }
    expect(facts(buildDays(data, p, noon), data, p, today, noon)).toContain("Status: aktiv");
  });
  it("deckelt das Ziel, wenn mehrere Werte zwei Nächte abweichen, und hebt ein niedriges nie an", () => {
    const days = new Map(buildDays(data, p, noon));
    for (const k of [today, shiftDay(today, -1)]) { const d = days.get(k)!; days.set(k, { ...d, sleep: { ...d.sleep!, hrv: 15, rhr: 90 } }); }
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
