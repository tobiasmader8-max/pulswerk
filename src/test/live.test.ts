import { expect, it, vi } from "vitest";
vi.mock("../lib/db", () => ({ getMeta: async () => undefined, setMeta: async () => {} }));
import { followRecording, liveOf, type Live } from "../lib/live";
import { recorder } from "../lib/recorder";

const BOUNDS = [90, 110, 130, 150, 170];
it("hält die Live-Aktivität aktuell, ohne jeden Pulswert zu schicken", async () => {
  vi.useFakeTimers({ now: 1_700_000_000_000 });
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
  const shown: Live[] = [], end = vi.fn(async () => {}), stop = followRecording(() => BOUNDS, async (l) => { shown.push(l); }, end), tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  await tick(0);
  expect([shown.length, end.mock.calls.length]).toEqual([0, 0]);
  recorder.start("climb");
  await tick(0);
  expect(shown).toEqual([expect.objectContaining({ name: "Klettern", symbol: "figure.climbing", start: 1_700_000_000, zone: 0, facts: [] })]);
  for (let i = 0; i < 20; i++) { await tick(1000); recorder.pulse(140 + i); }
  await tick(0);
  expect(shown.length).toBeGreaterThan(3);
  expect(shown.length).toBeLessThan(8);
  expect(shown.at(-1)).toMatchObject({ zone: 4, facts: [{ label: "Schnitt", unit: "bpm" }, { label: "Höchster", unit: "bpm" }] });
  // Pause sofort, danach zählt die Uhr ohne die Pause weiter.
  recorder.pause(); await tick(0);
  expect(shown.at(-1)).toMatchObject({ paused: 20 });
  expect(shown.at(-1)!.bpm).toBeUndefined();
  await tick(60_000); recorder.resume(); await tick(0);
  expect(shown.at(-1)).toMatchObject({ start: 1_700_000_060 });
  expect(shown.at(-1)!.paused).toBeUndefined();
  // Ein alter Puls verschwindet.
  recorder.pulse(150);
  expect(liveOf(recorder.get()!, BOUNDS, Date.now() / 1000 + 30).bpm).toBeUndefined();
  recorder.finish(); await tick(0);
  expect(end).toHaveBeenCalledTimes(1);
  stop();
  vi.useRealTimers();
});
it("zeigt Strecke und Tempo, am Rad drinnen Leistung", () => {
  const now = 1_700_000_100, base = { id: "x", start: now - 100, pauses: [], hr: [], track: [], pausedSince: null, saved: now }, rec = (draft: object) => ({ draft: { ...base, ...draft }, distance: 1234, gps: "gut", awake: false, gaps: 0 }) as unknown as Parameters<typeof liveOf>[0];
  expect(liveOf(rec({ sport: "run", track: [[now - 20, 47, 11, null, 5], [now, 47.0005, 11, null, 5]] }), BOUNDS, now).facts).toEqual([{ label: "Strecke", value: "1,23", unit: "km" }, { label: "Tempo", value: "6:00", unit: "min/km" }]);
  expect(liveOf(rec({ sport: "spin", ride: [[now - 1, 200, 9, 80], [now, 210, 9, 80]] }), BOUNDS, now).facts[1]).toEqual({ label: "Leistung", value: "205", unit: "W" });
});
