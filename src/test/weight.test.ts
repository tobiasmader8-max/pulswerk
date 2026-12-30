import { describe, expect, it } from "vitest";
import { weightsOf } from "../lib/bridge";
import { validWeights, wayOf, weightTrend } from "../lib/weight";
import { shiftDay, type Weights } from "../lib/model";

const END = "2026-12-30", line = (perDay: number, count = 15, step = 2): Weights => Object.fromEntries(Array.from({ length: count }, (_, i) => [shiftDay(END, -i * step), 80 - i * step * perDay]));
describe("Gewicht", () => {
  it("findet die Richtung in Kilogramm je Woche", () => {
    expect(weightTrend(line(0.05), END)).toBeCloseTo(0.35, 5);
    expect(weightTrend(line(-0.05), END)).toBeCloseTo(-0.35, 5);
    expect([0.35, -0.35, 0.05].map(wayOf)).toEqual(["aufwärts", "abwärts", "stabil"]);
  });
  it("lässt sich von einem schweren Tag nicht kippen", () => expect(weightTrend({ ...line(-0.05), [END]: 81 }, END)).toBeLessThan(0));
  it("schweigt bei zu wenig oder zu alten Einträgen", () => {
    expect(weightTrend({}, END)).toBeNull();
    expect(weightTrend(line(0.1, 3, 1), END)).toBeNull();
    expect(weightTrend(line(0.1), "2027-03-01")).toBeNull();
  });
  it("prüft Sicherungen und schickt nur das letzte Jahr", () => {
    expect([{ [END]: 80 }, {}, { [END]: 20 }, { [END]: "80" }, { heute: 80 }, [80], null].map(validWeights)).toEqual([true, true, false, false, false, false, false]);
    expect(weightsOf({ "2025-01-01": 90, "2026-12-01": 81, [END]: 80, "2027-01-01": 70 }, END)).toEqual([{ date: "2026-12-01", kg: 81 }, { date: END, kg: 80 }]);
  });
});
