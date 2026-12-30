import { describe, expect, it } from "vitest";
import { demoData } from "../lib/demo";
import { daysCsv } from "../lib/export";
import { influences } from "../lib/habits";
import { buildDays, type Day } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE, emptyData, shiftDay } from "../lib/model";
import { recoveryBySteps, stepDay, stepsUntil } from "../lib/steps";
import { LOOKS, pagesOf, tilesFor, tilesOf } from "../lib/tiles";

const T = new Date(2026, 5, 15).getTime() / 1000, KEY = dayKey(T);
const fake = (key: string, steps: number, score: number | null): [string, Day] => [key, { key, start: 0, end: 0, steps, seen: 900, strain: 5, zones: [0, 0, 0, 0, 0, 0], workouts: [], sleep: score === null ? null : { hrv: score, rhr: 50, night: { start: dayStart(key) - 3600, end: dayStart(key) + 25200 }, asleep: 450 }, recovery: score === null ? null : { score, contributors: [], nights: 20 } } as unknown as Day];

describe("Einfluss auf die Erholung", () => {
  // Nach jedem Tag mit vielen Schritten ist die Erholung am nächsten Morgen zehn Punkte niedriger.
  const list = Array.from({ length: 30 }, (_, i) => { const many = (n: number) => n % 3 === 0; return fake(shiftDay(KEY, i - 30), many(i) ? 13000 : 6000, (many(i - 1) ? 60 : 70) + (i % 2)); });
  it("vergleicht den Tag mit dem Morgen danach", () => {
    const e = influences(new Map(list), emptyData(), KEY).find((x) => x.id === "schritte")!;
    expect(e.name).toBe("Ab 10.000 Schritten");
    expect(e.clear).toBe(true);
    expect(e.diff!.recovery).toBeCloseTo(-10, 0);
    expect(e.mean![0]).toBeCloseTo(60.5, 0);
  });
  it("sagt bei zu wenigen Tagen nichts und zählt Tage ohne Strap nicht", () => {
    expect(influences(new Map(list.slice(-6)), emptyData(), KEY).every((x) => x.diff === null)).toBe(true);
    const loose = new Map(list.map(([k, d]) => [k, { ...d, seen: 100 }]));
    expect(influences(loose, emptyData(), KEY).find((x) => x.id === "schritte")).toMatchObject({ yes: 0, no: 0 });
  });
  it("nimmt eine niedrigere Grenze, wenn 10.000 nie erreicht wird", () => {
    const less = new Map(list.map(([k, d]) => [k, { ...d, steps: d.steps! - 4500 }]));
    expect(influences(less, emptyData(), KEY).find((x) => x.id === "schritte")!.name).toBe("Ab 8.000 Schritten");
  });
});

describe("Schritte", () => {
  it("zählt Stunden, Bewegung und die längste Ruhezeit", () => {
    const data = emptyData(), day = { start: T, end: T + 86400 } as Day;
    for (let i = 0; i < 180; i++) data.minutes.put(T + 8 * 3600 + i * 60, 60, i < 30 ? 110 : i < 40 ? 70 : i === 100 ? 30 : 0, true);
    const s = stepDay(day, data);
    expect([s.hours[8], s.moving, s.brisk]).toEqual([30 * 110 + 10 * 70, 40, 30]);
    expect(s.still).toEqual({ minutes: 79, from: T + 8 * 3600 + 101 * 60 });
    expect(stepsUntil(day, data, 8 * 3600 + 600)).toBe(1100);
  });
  it("lässt Gruppen unter drei Tagen weg", () => {
    expect(recoveryBySteps([4000, 4100, 4200, 11000].map((steps) => ({ steps, next: 60 })))).toEqual([{ from: 0, to: 5000, days: 3, recovery: 60 }]);
  });
});

describe("Kacheln und Tabelle", () => {
  it("bietet nur, was die Sportart messen kann", () => {
    const ids = (s: string) => tilesFor(s).map((t) => t.id);
    expect(ids("run")).toContain("karte"); expect(ids("run")).not.toContain("watt");
    expect(ids("spin")).toContain("wattverlauf"); expect(ids("spin")).not.toContain("karte");
    expect(ids("yoga")).not.toContain("strecke");
    expect(tilesOf({ run: ["karte", "watt", "gibtsnicht", "puls"] }, "run")).toEqual(["karte", "puls"]);
    expect(tilesOf({ run: [] }, "run")).toEqual([]);
    for (const s of ["run", "spin", "yoga"]) for (const [, look] of LOOKS) expect(look(s).length).toBeGreaterThan(0);
  });
  it("verteilt die Kacheln auf Seiten, die nie höher sind als der Platz", () => {
    const small = (id: string) => ({ id, wide: false, height: 80 }), wide = (id: string) => ({ id, wide: true, height: 150 });
    const names = (room: number) => pagesOf([wide("a"), small("b"), wide("c"), small("d"), small("e")], room, 8).map((p) => p.map((r) => r.map((b) => b.id).join("")));
    expect(names(500)).toEqual([["a", "bd", "c", "e"]]);
    expect(names(240)).toEqual([["a", "bd"], ["c", "e"]]);
    expect(names(100)).toEqual([["a"], ["bd"], ["c"], ["e"]]);
  });
  it("schreibt jeden Tag mit gleich vielen Spalten", () => {
    const lines = daysCsv(buildDays(demoData(T, 10), DEFAULT_PROFILE, T)).trim().split("\r\n"), columns = new Set(lines.map((l) => l.split(";").length));
    expect(columns.size).toBe(1); expect(lines.length).toBeGreaterThan(9);
  });
});
