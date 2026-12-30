import { describe, expect, it } from "vitest";
import { answerOf, idsOf, napOf, withNap, yesOf } from "../lib/behaviors";
import { isQuiet, remindersOf } from "../lib/care";
import { buildDays, sleepPlan, type Day } from "../lib/metrics";
import { demoData } from "../lib/demo";
import { DEFAULT_PROFILE, dayKey, shiftDay, type DayKey, type Workout } from "../lib/model";
import { progressOf } from "../lib/progress";

describe("Schlaf am Tag", () => {
  it("steht im Eintrag, ohne als Frage zu erscheinen", () => {
    const tags = withNap(["alkohol", "!lesen"], 45);
    expect([napOf(tags), answerOf(tags, "mittagsschlaf"), napOf(undefined)]).toEqual([45, true, 0]);
    expect(yesOf(tags).sort()).toEqual(["alkohol", "mittagsschlaf"]);
    expect(idsOf(tags).sort()).toEqual(["alkohol", "lesen", "mittagsschlaf"]);
    expect(withNap(withNap(tags, 20), 0).sort()).toEqual(["!lesen", "alkohol"]);
    expect(napOf(["schlafdauer:unsinn"])).toBe(0);
  });
  it("senkt den Bedarf der Nacht danach und den Plan für heute", () => {
    const now = new Date(2026, 9, 16, 20).getTime() / 1000, today = dayKey(now), data = demoData(now, 45), base = buildDays(data, DEFAULT_PROFILE, now), key = shiftDay(today, -5);
    const days = buildDays({ ...data, journal: { [shiftDay(key, -1)]: withNap([], 60) } }, DEFAULT_PROFILE, now);
    expect(days.get(key)!.needs.nap).toBe(60);
    expect(days.get(key)!.need).toBeLessThan(base.get(key)!.need);
    expect(sleepPlan(base, DEFAULT_PROFILE, { [today]: withNap([], 45) }, today)!.need.total).toBe(sleepPlan(base, DEFAULT_PROFILE, {}, today)!.need.total - 45);
  });
});

describe("Erinnerungen", () => {
  const H = 3600, now = 1e9, of = (o: object) => remindersOf({ now, stand: now - H, backup: now - H, cloud: false, nights: 20, ...o }).map((r) => r.title);
  it("kommen nur, wenn etwas verloren gehen könnte", () => {
    expect(of({})).toEqual([]);
    expect(of({ stand: now - 31 * H })).toEqual(["Strap abrufen"]);
    expect(of({ stand: null, nights: 0, backup: null })).toEqual([]);
    expect(of({ backup: null })).toEqual(["Daten sichern"]);
    expect(of({ backup: now - 40 * 24 * H, cloud: true })).toEqual([]);
  });
  it("bleiben abgehakt eine Weile still", () => {
    const week = Array.from({ length: 7 }, (_, i) => shiftDay("2026-10-16", -i)), read = { "2026-10-13": ["Daten sichern", "Strap abrufen"] };
    expect([isQuiet(read, week, "Daten sichern"), isQuiet(read, week, "Strap abrufen")]).toEqual([true, false]);
  });
});

describe("Fortschritt bei gleichem Puls", () => {
  const ride = (month: number, day: number, watts: number, pulse: number): Workout => { const start = new Date(2026, month, day, 17).getTime() / 1000, end = start + 1800, every = (f: number) => Array.from({ length: 1800 / f }, (_, i) => start + i * f); return { id: `${month}-${day}`, sport: "spin", start, end, pauses: [], track: [], hr: every(5).map((t) => [t, pulse]), ride: every(2).map((t) => [t, watts, 30, 90]) } as unknown as Workout; };
  const days = (list: Workout[]) => new Map<DayKey, Day>(list.map((w) => [dayKey(w.start), { key: dayKey(w.start), workouts: [{ workout: w, stats: {} }] } as unknown as Day]));
  it("vergleicht die Watt je Monat bei demselben Puls", () => {
    const [p] = progressOf(days([ride(7, 5, 180, 140), ride(8, 5, 200, 140), ride(9, 5, 210, 145)]), "2026-10-16", 50);
    expect([p.kind, p.pulse]).toEqual(["rad", 140]);
    expect(p.months.map((m) => m.key).at(-1)).toBe("2026-10");
    const v = p.months.map((m) => m.value && Math.round(m.value));
    expect(v.slice(0, 3)).toEqual([null, null, null]);
    expect([v[3], v[4]]).toEqual([180, 200]);
    // Bei 145 Schlägen erbracht, auf 140 zurückgerechnet.
    expect(v[5]).toBe(Math.round((210 * 90) / 95));
  });
  it("sagt ohne gleichmäßige Einheiten nichts", () => expect(progressOf(days([]), "2026-10-16", 50)).toEqual([]));
});
