import { describe, expect, it } from "vitest";
import type { Day, WorkoutStats } from "../lib/metrics";
import type { Workout } from "../lib/model";
import { readyText, restAfter, restHours, waitText } from "../lib/rest";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime() / 1000;
const w = (o: Partial<Workout> = {}): Workout => ({ id: "a", sport: "run", start: at(10, 17), end: at(10, 18), pauses: [], hr: [], track: [], distance: null, ...o });
const s = (o: Partial<WorkoutStats> = {}) => ({ strain: 14, hard: 0.4, active: 3600, muscle: null, zones: [0, 0, 60, 0, 0, 0], ...o }) as WorkoutStats;
const days = (...list: { w: Workout; s: WorkoutStats; score?: number; woke?: number }[]) => new Map(list.map((x, i) => [String(i), { workouts: [{ workout: x.w, stats: x.s }], recovery: x.score === undefined ? null : { score: x.score }, sleep: x.woke === undefined ? null : { night: { end: x.woke } } } as unknown as Day]));

describe("Pause bis zur nächsten harten Einheit", () => {
  it("wächst mit Belastung und harten Zonen, leichte Einheiten brauchen keine", () => {
    expect(restHours(w(), s({ strain: 6, hard: 0 }))).toBe(0);
    expect(restHours(w(), s({ strain: null, hard: null }))).toBe(0);
    const list = [8, 10, 12, 14, 16, 18, 21].map((strain) => restHours(w(), s({ strain })));
    expect(list).toEqual([...list].sort((a, b) => a - b));
    expect(list.at(-1)).toBeLessThanOrEqual(80);
    expect(restHours(w(), s({ hard: 0.6 }))).toBeGreaterThan(restHours(w(), s({ hard: 0 })));
  });
  it("gibt kurzen, sehr harten Einheiten trotz kleiner Belastung Pause", () => {
    const of = (z4: number, z5: number) => restHours(w(), s({ strain: 7, zones: [0, 5, 0, 0, z4, z5] }));
    expect([of(1, 1), of(10, 10), of(20, 20), of(60, 60)]).toEqual([0, 24, 38, 48]);
  });
  it("rechnet Klettern nach Anstrengung und die Erholung am Morgen ein", () => {
    const climb = (effort: number) => restHours(w({ sport: "climb", effort }), s({ strain: 5 }));
    expect([1, 2, 3, 4].map(climb)).toEqual([12, 24, 36, 48]);
    expect(restHours(w(), s(), 20)).toBeGreaterThan(restHours(w(), s()));
    expect(restHours(w(), s(), 90)).toBeLessThan(restHours(w(), s()));
  });
  it("legt das Ende nie in die Nacht und nennt den Tag", () => {
    for (const strain of [8, 9, 10, 12, 14, 16, 18, 20]) {
      const r = restAfter(days({ w: w(), s: s({ strain }) }))!, h = new Date(r.ready * 1000).getHours();
      expect(h >= 7 && h < 22).toBe(true);
      expect(r.hours).toBe(Math.round((r.ready - r.end) / 3600));
    }
    expect([readyText(at(10, 18), at(10, 9)), readyText(at(11, 7), at(10, 9))]).toEqual(["heute ab 18:00 Uhr", "morgen ab 7:00 Uhr"]);
    expect(readyText(at(12, 7), at(10, 9))).toMatch(/^Sa\., 12\. Dezember ab 7:00 Uhr$/);
  });
  it("zählt eine noch offene Pause mit und vergisst sie nicht durch eine leichte Einheit", () => {
    const hard = { w: w(), s: s({ strain: 17 }) }, alone = restAfter(days(hard))!, easy = { w: w({ id: "b", start: at(11, 8), end: at(11, 9) }), s: s({ strain: 4, hard: 0 }) };
    expect(restAfter(days(hard, easy))!.ready).toBe(alone.ready);
    const second = { w: w({ id: "b", start: at(11, 17), end: at(11, 18) }), s: s() };
    expect(restAfter(days(hard, second))!.ready).toBeGreaterThan(restAfter(days(second))!.ready);
    expect(restAfter(new Map())).toBeNull();
    expect([30, 3600, 3601, 14 * 3600 - 5].map((t) => waitText(at(10, 9) + t, at(10, 9)))).toEqual(["1 Minute", "1 Stunde", "2 Stunden", "14 Stunden"]);
  });
});
