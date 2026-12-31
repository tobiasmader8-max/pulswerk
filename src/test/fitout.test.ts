import { expect, it } from "vitest";
import { readFit } from "../lib/fit";
import { crc, fitName, writeFit } from "../lib/fitout";
import { workoutStats } from "../lib/metrics";
import { DEFAULT_PROFILE, Minutes, type Workout } from "../lib/model";

const START = 1_800_000_000, base: Workout = { id: "s-1", sport: "bike", start: START, end: START + 600, pauses: [[START + 200, START + 260]], hr: [], track: [], distance: null };
const file = (w: Workout) => writeFit(w, workoutStats(w, new Minutes(), DEFAULT_PROFILE, 50));
const count = (n: number) => Array.from({ length: n }, (_, i) => START + i);

it("schreibt Puls, Strecke, Leistung und Pausen so, dass sie sich wieder lesen lassen", () => {
  const w: Workout = { ...base, hr: count(601).map((t, i) => [t, 100 + (i % 40)]), track: count(601).map((t, i) => [t, 48 + i * 1e-5, -11.5, 500 + i / 100, 5]), ride: count(601).map((t, i) => [t, i < 5 ? null : 200, 8, 85]), distance: 4000 };
  const out = file(w), f = readFit(out.buffer);
  expect(f).toMatchObject({ sport: "bike", start: START, end: START + 600, active: 540, pauses: [[START + 200, START + 260]], distance: 4000 });
  expect(f.hr[7]).toEqual([START + 7, 107]);
  expect(f.track[9]).toEqual([START + 9, expect.closeTo(48.00009, 6), expect.closeTo(-11.5, 6), expect.closeTo(500, 0), 5]);
  expect([f.ride[0], f.ride[9]]).toEqual([[START, null, 8, 85], [START + 9, 200, 8, 85]]);
  expect(f.hr.some(([t]) => t > START + 200 && t < START + 260)).toBe(false);
  expect(crc(out)).toBe(0);
});
it("nimmt Minutenwerte, wo Sekunden fehlen, und kommt auch ohne Puls aus", () => {
  const w: Workout = { ...base, sport: "strength", pauses: [], hr: count(60).map((t) => [t, 120]) }, s = { ...workoutStats(w, new Minutes(), DEFAULT_PROFILE, 50), hr: [90, 101, 102, ...Array(7).fill(null)] };
  const f = readFit(writeFit(w, s).buffer);
  expect(f.hr).toHaveLength(62);
  expect(f.hr.slice(-2)).toEqual([[START + 60, 101], [START + 120, 102]]);
  expect(crc(file({ ...base, sport: "climb" }))).toBe(0);
  expect(crc(file({ ...base, sport: "ball", hr: [[START + 1, 90]] }))).toBe(0);
});
it("nennt Datei nach Tag, Uhrzeit und Sportart", () => {
  expect(fitName("Rückenübung / Gehen", new Date(2026, 11, 31, 9, 5).getTime() / 1000)).toBe("2026-12-31-0905-rueckenuebung-gehen.fit");
});
