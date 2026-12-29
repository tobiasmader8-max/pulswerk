import { describe, expect, it } from "vitest";
import { applyFilter, byWeek, NO_FILTER, slots, sportsOf, totals, type Item } from "../lib/activities";
import { dayStart } from "../lib/model";

const TODAY = "2026-12-29";
const item = (day: string, sport: string, minutes: number, o: { name?: string; track?: number; strain?: number | null } = {}): Item => ({ day, workout: { sport, name: o.name, start: dayStart(day) + 3600, track: Array(o.track ?? 0).fill(0), distance: o.track ? 5000 : null }, stats: { active: minutes * 60, strain: o.strain === undefined ? 10 : o.strain } }) as unknown as Item;
const items = [item("2026-12-29", "run", 40, { track: 9 }), item("2026-12-28", "other", 120, { name: "Freies Training", strain: null }), item("2026-12-20", "run", 30, { strain: 6 }), item("2026-11-05", "other", 60, { name: "Tanzen" })];

describe("Aktivitäten", () => {
  it("filtert nach Sportart, Zeitraum und Strecke", () => {
    const of = (f: Partial<typeof NO_FILTER>) => applyFilter(items, { ...NO_FILTER, ...f }, TODAY).map((i) => i.day);
    expect(of({})).toHaveLength(4);
    expect(of({ sport: "Laufen" })).toEqual(["2026-12-29", "2026-12-20"]);
    expect(of({ sport: "Tanzen" })).toEqual(["2026-11-05"]);
    expect(of({ span: 7 })).toEqual(["2026-12-29", "2026-12-28"]);
    expect(of({ route: true })).toEqual(["2026-12-29"]);
    expect(of({ span: 7, sport: "Tanzen" })).toEqual([]);
  });
  it("zählt Sportarten und Summen", () => {
    expect(sportsOf(items, items.slice(0, 2)).map((s) => [s.name, s.all, s.shown])).toEqual([["Laufen", 2, 1], ["Freies Training", 1, 1], ["Tanzen", 1, 0]]);
    expect(totals(items)).toEqual({ count: 4, minutes: 250, meters: 5000, strain: 26 / 3 });
    expect(totals([]).strain).toBeNull();
  });
  it("gruppiert nach Wochen und füllt leere Abschnitte im Diagramm", () => {
    expect(byWeek(items).map((g) => [g.week, g.items.length])).toEqual([["2026-12-28", 2], ["2026-12-14", 1], ["2026-11-02", 1]]);
    const week = slots(applyFilter(items, { ...NO_FILTER, span: 7 }, TODAY), 7, TODAY);
    expect([week.length, week.at(-1)!.minutes, week[0].minutes]).toEqual([7, 40, 0]);
    const all = slots(items, null, TODAY);
    expect([all.length, all[0].key, all.at(-1)!.minutes]).toEqual([9, "2026-11-02", 160]);
    expect(slots([...items, item("2026-01-10", "run", 20)], null, TODAY)).toHaveLength(12);
  });
});
