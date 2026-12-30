import { describe, expect, it } from "vitest";
import { answerOf, behavior, BEHAVIORS, FIRST, isBehavior, ownId, withAnswer, yesOf } from "../lib/behaviors";
import { effects } from "../lib/habits";
import type { Day } from "../lib/metrics";
import { shiftDay, type Journal } from "../lib/model";

describe("Tagebuch", () => {
  it("kennt jede Kennung nur einmal", () => {
    expect(new Set(BEHAVIORS.map((b) => b.id)).size).toBe(BEHAVIORS.length);
    expect(FIRST.every(isBehavior)).toBe(true);
  });
  it("liest alte Einträge weiter und trennt Nein von offen", () => {
    expect([answerOf(["alkohol"], "alkohol"), answerOf(["alkohol"], "lesen"), answerOf(["alkohol"], "sauna"), answerOf(undefined, "lesen")]).toEqual([true, false, null, null]);
    const next = withAnswer(["alkohol"], "sauna", true);
    expect([answerOf(next, "alkohol"), answerOf(next, "lesen"), answerOf(next, "sauna"), answerOf(next, "zink")]).toEqual([true, false, true, null]);
    const fresh = withAnswer(undefined, "sauna", false);
    expect([answerOf(fresh, "sauna"), answerOf(fresh, "lesen"), yesOf(fresh)]).toEqual([false, null, []]);
    expect(answerOf(withAnswer(withAnswer(undefined, "sauna", true), "sauna", null), "sauna")).toBeNull();
  });
  it("trägt eigene Namen in der Kennung", () => {
    const id = ownId("  Kakao:  am Abend ", "nacht");
    expect(behavior(id)).toMatchObject({ name: "Kakao: am Abend", question: "Kakao: am Abend?", when: "nacht" });
    expect([isBehavior(id), isBehavior("eigen:tag:"), isBehavior("quatsch"), isBehavior(3)]).toEqual([true, false, false, false]);
  });
  it("prüft Erholung, Schlaf und Belastung und zählt offene Tage nicht mit", () => {
    const first = "2026-09-01", days = new Map<string, Day>(), journal: Journal = {}, id = ownId("Kakao", "tag");
    for (let i = 0; i <= 40; i++) {
      const key = shiftDay(first, i), on = i % 2 === 0, after = i > 0 && !on;
      days.set(key, { key, recovery: { score: 60 + (i % 3) }, sleep: null, sleepScore: (after ? 82 : 70) + (i % 3), strain: (on ? 13 : 9) + (i % 3) / 10 } as unknown as Day);
      if (i < 40) journal[key] = i < 30 ? withAnswer(undefined, id, on) : ["!"];
    }
    const e = effects(days, journal, shiftDay(first, 40)).find((x) => x.id === id)!;
    expect(e).toMatchObject({ name: "Kakao", yes: 15, no: 15, clear: false, sure: { recovery: false, sleep: true, strain: true } });
    expect(e.diff!.sleep).toBeCloseTo(12, 0);
    expect(e.diff!.strain).toBeCloseTo(4, 0);
  });
});
