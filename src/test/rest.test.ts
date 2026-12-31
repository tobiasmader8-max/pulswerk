import { describe, expect, it } from "vitest";
import type { Day, WorkoutStats } from "../lib/metrics";
import type { Workout } from "../lib/model";
import { adviceFor, habitOf, readyText, restAfter, restHours, waitText } from "../lib/rest";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime() / 1000;
const w = (o: Partial<Workout> = {}): Workout => ({ id: "a", sport: "run", start: at(10, 17), end: at(10, 18), pauses: [], hr: [], track: [], distance: null, ...o });
const s = (o: Partial<WorkoutStats> = {}) => ({ strain: 14, hard: 0.4, active: 3600, zones: [0, 0, 60, 0, 0, 0], ...o }) as WorkoutStats;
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
  it("gibt Klettern und Kraft eine Mindestpause und rechnet die Erholung am Morgen ein", () => {
    expect(["climb", "strength", "walk"].map((sport) => restHours(w({ sport }), s({ strain: 5 })))).toEqual([18, 24, 0]);
    expect(restHours(w(), s(), 20)).toBeGreaterThan(restHours(w(), s()));
    expect(restHours(w(), s(), 90)).toBeLessThan(restHours(w(), s()));
  });
  it("gibt bei fast täglichem Training keine zwei Tage Pause und ein brauchbares Ziel", () => {
    const list = Array.from({ length: 28 }, (_, i) => { const key = `2026-12-${String(i + 1).padStart(2, "0")}`, trained = i % 7 !== 6; return [key, { key, load: 90, strain: 11, seen: 1300, sleep: { night: { end: at(i + 1, 7) } }, recovery: { score: 70 }, workouts: trained ? [{ workout: w({ id: key, start: at(i + 1, 16), end: at(i + 1, 17) }), stats: s({ strain: 9 }) }] : [] }] as [string, Day]; });
    const all = new Map(list), put = (key: string, sport: string, strain: number, hour: number) => { const d = all.get(key)!; d.workouts = [{ workout: w({ id: key, sport, start: at(+key.slice(8), hour - 1), end: at(+key.slice(8), hour) }), stats: s({ strain }) }]; };
    // Vorgestern hart, gestern Rad, heute Kraft: so sah es bei einem echten Nutzer aus und ergab 45 Stunden.
    put("2026-12-24", "run", 15, 18); put("2026-12-25", "ride", 12, 17); put("2026-12-26", "strength", 7, 12);
    for (const k of ["2026-12-27", "2026-12-28"]) all.delete(k);
    all.get("2026-12-26")!.recovery = { score: 76 } as Day["recovery"];
    expect(habitOf(all)).toBeLessThan(0.7);
    expect(restAfter(all)!.hours).toBeLessThanOrEqual(24);
    const [lo, hi] = adviceFor(all.get("2026-12-26")!, all, at(26, 13)).target!;
    expect(lo).toBeGreaterThanOrEqual(9); expect(hi).toBeGreaterThanOrEqual(13);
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
  it("rät auf allen Seiten dasselbe: Das Ziel folgt der Erholung, auch wenn die Pause noch läuft", () => {
    const today = (strain: number, score: number | null) => ({ key: "2026-10-11", strain, recovery: score === null ? null : { score }, workouts: [] }) as unknown as Day, hard = days({ w: w(), s: s({ strain: 17 }) }), none = new Map<string, Day>();
    const wait = adviceFor(today(2, 90), hard, at(11, 9));
    expect([wait.target, wait.title]).toEqual([[14, 18], "Unter dem Ziel"]);
    expect(wait.text).toContain(`Sehr hart wieder ${wait.wait}`);
    expect(adviceFor(today(15, 90), hard, at(10, 19)).title).toBe("Im Zielbereich");
    expect(adviceFor(today(2, null), hard, at(11, 9))).toMatchObject({ target: null, title: "Noch kein Ziel" });
    const later = adviceFor(today(2, 90), days({ w: w({ start: at(11, 6), end: at(11, 7) }), s: s({ strain: 8, hard: 0.5 }) }), at(11, 9));
    expect([later.target, later.title]).toEqual([[14, 18], "Unter dem Ziel"]);
    expect([[2, 90], [15, 90], [20, 90], [2, 20]].map(([v, r]) => adviceFor(today(v, r), none, at(11, 9)).title)).toEqual(["Unter dem Ziel", "Im Zielbereich", "Über dem Ziel", "Unter dem Ziel"]);
    // Abends und nachts kein Training mehr für heute.
    for (const h of [21, 22, 23, 25]) for (const list of [none, hard]) for (const v of [0, 2, 15]) { const a = adviceFor(today(v, 90), list, at(11, h)); expect(`${a.title} ${a.text}`).not.toMatch(/fehlen noch|passt heute|Lockeres/); }
    expect([adviceFor(today(2, 90), none, at(11, 22)).title, adviceFor(today(0, null), none, at(12, 1)).title, adviceFor(today(2, 90), none, at(11, 20)).title]).toEqual(["Genug für heute", "Zeit zu schlafen", "Unter dem Ziel"]);
    expect(adviceFor(today(2, null), none, at(11, 9))).toMatchObject({ target: null, wait: null, title: "Noch kein Ziel" });
  });
});
