import { describe, expect, it } from "vitest";
import { accepts, climb, meters, project, splits, trackDistance } from "../lib/geo";
import type { TrackPoint } from "../lib/model";

const at = (t: number, north: number, acc = 5, alt: number | null = null): TrackPoint => [t, 47 + north / 111_195, 11, alt, acc];

describe("GPS", () => {
  it("misst Strecken", () => expect(meters(at(0, 0), at(1, 1000))).toBeCloseTo(1000, 0));
  it("verwirft Ungenaues, Rauschen im Stand und Sprünge", () => {
    const last = at(0, 0);
    expect(accepts(undefined, at(0, 0, 80), 12)).toBe(false);
    expect(accepts(undefined, at(0, 0, NaN), 12)).toBe(false);
    expect(accepts(last, at(3, 2), 12)).toBe(false);
    expect(accepts(last, at(3, 9, 30), 12)).toBe(false);
    expect(accepts(last, at(3, 500), 12)).toBe(false);
    expect(accepts(last, at(-1, 9), 12)).toBe(false);
    expect(accepts(last, at(3, 9), 12)).toBe(true);
  });
  it("lässt Pausen aus Strecke, Zeiten und Zeichnung", () => {
    const track = [at(0, 0), at(10, 30), at(100, 530), at(110, 560)], pauses: [number, number][] = [[12, 95]];
    expect(trackDistance(track, pauses)).toBeCloseTo(60, 0);
    expect(trackDistance(track, [])).toBeCloseTo(560, 0);
    expect(splits(track, pauses)[0].seconds).toBe(20);
    expect(project(track, pauses, 100, 100, 10)).toHaveLength(2);
  });
  it("teilt genau an den Kilometern", () => {
    const track = Array.from({ length: 84 }, (_, i) => at(i * 10, i * 30)), s = splits(track, []);
    expect(s.map((x) => x.km)).toEqual([1, 2, 3]);
    expect(s[0].seconds).toBeCloseTo(333.3, 0);
    expect(s[2].meters).toBeCloseTo(490, 0);
  });
  it("zählt nur echten Aufstieg", () => {
    expect(climb(Array.from({ length: 40 }, (_, i) => at(i, i * 5, 5, 500 + (i % 2) * 2)))).toBe(0);
    expect(climb(Array.from({ length: 40 }, (_, i) => at(i, i * 5, 5, 500 + i)))).toBeGreaterThan(30);
    expect(climb([at(0, 0)])).toBeNull();
  });
});
