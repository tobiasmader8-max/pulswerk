import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { addStrapExtras, deleteWorkout, getDeleted, getWorkoutIds, loadData, saveStrapWorkout, saveWorkout } from "../lib/db";
import { smallOf } from "../lib/activities";
import { trainingsOf } from "../lib/bridge";
import { buildDays } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE, Minutes, type Data, type Workout } from "../lib/model";
import { join, unite, withoutRunning } from "../lib/twins";

const noon = dayStart(dayKey(Date.now() / 1000), -1) + 12 * 3600, profile = { ...DEFAULT_PROFILE, age: 30, weight: 75, sex: "m" as const, maxHr: 190 };
const piece = (at: number, min: number, bpm = 100, o: Partial<Workout> = {}): Workout => ({ id: `s-${noon + at * 60}`, sport: "walk", name: "Gehen", start: noon + at * 60, end: noon + (at + min) * 60, pauses: [], hr: Array.from({ length: min * 60 }, (_, i) => [noon + at * 60 + i, bpm]), after: [], track: [], distance: 500, strap: { active: min * 60, kcal: 30 }, ...o });
const day = (workouts: Workout[]) => {
  const minutes = new Minutes(new Map());
  for (let t = noon - 6 * 3600; t < noon + 6 * 3600; t += 60) minutes.put(t, 60, 0, true);
  const data: Data = { minutes, nights: [], samples: [], workouts: join(workouts).sort((a, b) => b.start - a.start), journal: {}, weights: {} };
  const days = buildDays(data, profile);
  return { days, ...days.get(dayKey(noon))! };
};

it("klappt nur Kurzes und Lockeres vom Strap ein", () => {
  const ids = (w: Workout) => { const d = day([w]); return [d.workouts.length, d.small.length]; };
  expect(ids(piece(0, 8))).toEqual([0, 1]);
  expect(ids(piece(0, 14))).toEqual([0, 1]);
  expect(ids(piece(0, 16))).toEqual([1, 0]);
  expect(ids(piece(0, 10, 170))).toEqual([1, 0]);
  expect(ids(piece(0, 8, 100, { kept: true }))).toEqual([1, 0]);
  expect(ids(piece(0, 8, 100, { name: undefined }))).toEqual([1, 0]);
  expect(ids(piece(0, 8, 100, { strap: undefined }))).toEqual([1, 0]);
});
it("zählt Eingeklapptes voll zu Belastung, Verbrauch und Tagwaage", () => {
  const small = day([piece(0, 12)]), kept = day([piece(0, 12, 100, { kept: true })]);
  expect(small.load).toBeGreaterThan(0);
  expect([small.load, small.kcal, small.zones]).toEqual([kept.load, kept.kcal, kept.zones]);
  expect(trainingsOf(small.days.values(), { since: 0, walks: true })).toEqual(trainingsOf(kept.days.values(), { since: 0, walks: true }));
  expect(smallOf(small.days)).toHaveLength(1);
});
it("verbindet Stücke derselben Sportart mit kurzer Pause", () => {
  const [w, ...rest] = join([piece(20, 10), piece(0, 8), piece(12, 5)]);
  expect(rest).toEqual([]);
  expect(w).toMatchObject({ id: `s-${noon}`, start: noon, end: noon + 1800, distance: 1500, strap: { active: 23 * 60, kcal: 90 }, pauses: [[noon + 480, noon + 720], [noon + 1020, noon + 1200]] });
  expect(w.parts).toHaveLength(3);
  expect(day([piece(20, 10), piece(0, 8), piece(12, 5)]).workouts).toHaveLength(1);
  expect(join([piece(0, 8), piece(18, 8)])).toHaveLength(2);
  expect(join([piece(0, 8), piece(10, 8, 100, { sport: "run", name: "Laufen" })])).toHaveLength(2);
  expect(join([piece(0, 8), piece(10, 8, 100, { kept: true })])).toHaveLength(2);
  expect(join([piece(0, 8), piece(9, 1, 100, { id: "eigen", strap: undefined, sport: "strength" }), piece(11, 8)])).toHaveLength(3);
});
it("verliert beim Verbinden keine Belastung des Tages", () => {
  const joined = day([piece(0, 20), piece(25, 20)]).load, apart = day([piece(0, 20, 100, { kept: true }), piece(25, 20, 100, { kept: true })]).load;
  expect(joined).toBeCloseTo(apart, 1);
});
it("speichert und löscht verbundene Stücke zusammen, der Abruf holt nichts zurück", async () => {
  for (const w of [piece(0, 8), piece(12, 5), piece(60, 9), piece(70, 9)]) await saveStrapWorkout(w, [1, w.end]);
  const [late, first] = (await loadData()).workouts;
  await saveWorkout({ ...first, kept: true });
  expect((await getWorkoutIds()).sort()).toEqual([first.id, ...late.parts!].sort());
  expect(await getDeleted()).toEqual([first.parts![1]]);
  await saveStrapWorkout(piece(0, 8), [1, noon], true);
  await addStrapExtras(new Map([[first.id, { zones: { limits: [1], seconds: [1] } }]]));
  expect((await loadData()).workouts[1]).toMatchObject({ end: noon + 17 * 60, kept: true, strap: { active: 13 * 60 } });
  await deleteWorkout(late.id, late.parts);
  expect(await getWorkoutIds()).toEqual([first.id]);
  expect(await getDeleted()).toHaveLength(3);
});
it("zeigt Erkanntes nicht, das zur laufenden Aktivität gehört", () => {
  const before = piece(-60, 20), inside = piece(5, 20), ahead = piece(-3, 10), own = piece(5, 20, 100, { strap: undefined }), all = [before, inside, ahead, own], start = noon, now = noon + 30 * 60;
  expect(withoutRunning(all, start, now)).toEqual([before, own]);
  expect(withoutRunning(all, null, now)).toBe(all);
  // Nach dem Beenden bleibt eine Aktivität, mit dem Puls des Straps.
  const done = piece(0, 30, 100, { id: "eigen", strap: undefined, name: undefined, hr: [] }), list = unite([before, inside, ahead, done]);
  expect(list.map((w) => w.id)).toEqual([before.id, "eigen"]);
  expect(list[1].hr.length).toBeGreaterThan(0);
});
