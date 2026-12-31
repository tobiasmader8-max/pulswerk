import { expect, it } from "vitest";
import type { Day } from "../lib/metrics";
import { pairsOf, placeText } from "../lib/pairs";

const past = [[60, 50], [70, 54], [65, 52], [75, 48], [55, 56], [65, 52], [65, 52]].map(([hrv, rhr], i) => ({ key: String(i), hrv, rhr }));
it("ordnet die Nacht nach HRV und Ruhepuls ein", () => {
  expect(placeText({ key: "x", hrv: 85, rhr: 45 }, past)).toBe("HRV höher als sonst, Ruhepuls niedriger als sonst. Das spricht für gute Erholung.");
  expect(placeText({ key: "x", hrv: 40, rhr: 60 }, past)).toContain("noch arbeitet");
  expect(placeText({ key: "x", hrv: 85, rhr: 60 }, past)).toBe("HRV und Ruhepuls sind beide höher als sonst. Das zeigt in keine klare Richtung.");
  expect(placeText({ key: "x", hrv: 65, rhr: 52 }, past)).toContain("normale Nacht");
});
it("nimmt nur Nächte mit beiden Werten", () => {
  const day = (key: string, hrv: number | null, rhr: number | null) => ({ key, sleep: { hrv, rhr } }) as unknown as Day;
  expect(pairsOf([day("a", 60, 50), day("b", null, 50), day("c", 60, null), { key: "d", sleep: null } as unknown as Day])).toEqual([{ key: "a", hrv: 60, rhr: 50 }]);
});
