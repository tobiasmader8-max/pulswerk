import { expect, test } from "vitest";
import type { Recovery, Vital } from "./metrics";
import { verdict } from "./verdict";

const r = (hrv: number, rhr: number) => ({ score: 60, nights: 20, contributors: [{ factor: "hrv", weight: 40, value: 43, usual: 46, score: hrv }, { factor: "rhr", weight: 20, value: 59, usual: 60, score: rhr }] }) as Recovery;
const vitals = [{ id: "hrv", value: 43, range: [44, 60], state: "warm" }] as unknown as Vital[];
test("nennt den Wert mit dem größten Ausschlag samt normaler Spanne", () => {
  expect(verdict(r(40, 80), vitals)).toBe("Deine HRV (43 ms) liegt unter deiner normalen Spanne von 44 ms bis 60 ms und drückt deine Erholung am stärksten.");
  expect(verdict(r(80, 95), vitals)).toBe("Dein Ruhepuls (59 bpm) steht neben üblichen 60 bpm und hebt deine Erholung am stärksten.");
});
