import { expect, test } from "vitest";
import type { Day, Recovery, Vital } from "./metrics";
import { sleepVerdict, verdict } from "./verdict";

const r = (hrv: number, rhr: number) => ({ score: 60, nights: 20, contributors: [{ factor: "hrv", weight: 40, value: 43, usual: 46, score: hrv }, { factor: "rhr", weight: 20, value: 59, usual: 60, score: rhr }] }) as Recovery;
const vitals = [{ id: "hrv", value: 43, range: [44, 60], state: "warm" }] as unknown as Vital[];
test("nennt den Wert mit dem größten Ausschlag samt normaler Spanne", () => {
  expect(verdict(r(40, 80), vitals)).toBe("Deine HRV (43 ms) liegt unter deiner normalen Spanne von 44 ms bis 60 ms und drückt deine Erholung am stärksten.");
  expect(verdict(r(62, 95), vitals)).toBe("Dein Ruhepuls (59 bpm) steht neben üblichen 60 bpm und hebt deine Erholung am stärksten.");
});

test("nennt beim Schlaf das, was die Nacht am stärksten gebremst hat", () => {
  const night = (asleep: number, o: Partial<Day> = {}) => ({ sleep: { asleep, awake: 30, efficiency: 94, night: { minutes: { tief: 75, leicht: asleep - 185, rem: 110, wach: 30 } } }, need: 500, dip: 26, sleepScore: 85, rhythm: 90, nightStress: { niedrig: 80, mittel: 15, hoch: 5 }, ...o }) as unknown as Day;
  expect(sleepVerdict(night(400), 1335)).toMatchObject({ title: "Heute um 22:15 Uhr ins Bett" });
  expect(sleepVerdict(night(400), null)!.title).toBe("Zu kurz geschlafen");
  expect(sleepVerdict(night(490, { nightStress: { niedrig: 40, mittel: 30, hoch: 30 } }), 1335)!.text).toContain("(30 % der Nacht)");
  expect(sleepVerdict(night(500, { rhythm: 40 }), 5)!.title).toBe("Heute um 0:05 Uhr ins Bett, morgen wie üblich auf");
  expect(sleepVerdict(night(500), null)!.title).toBe("Guter Schlaf");
  expect(sleepVerdict(night(500, { dip: 11 }), null)!).toMatchObject({ title: "Puls blieb hoch" });
  expect(sleepVerdict(night(400, { dip: 15 }), null)!.text).not.toContain("Qualität");
  expect(sleepVerdict({ ...night(500), sleep: null }, null)).toBeNull();
});
