import { expect, it, vi } from "vitest";
vi.mock("../lib/db", () => ({ getMeta: async () => undefined, setMeta: async () => {} }));
import { recorder } from "../lib/recorder";
import { rideMeters } from "../lib/ride";

it("zählt die Strecke vom Rad während der Fahrt so wie danach", () => {
  vi.useFakeTimers({ now: 1_700_000_000_000 });
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
  recorder.start("spin");
  const drive = (n: number) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(1000); recorder.ride([Date.now() / 1000, 200, 10, 90]); } };
  drive(61);
  expect(recorder.get()!.distance).toBeCloseTo(600);
  recorder.pause(); drive(30); recorder.resume(); drive(31);
  const { draft, distance } = recorder.get()!;
  expect(Math.abs(distance - rideMeters(draft.ride!, draft.pauses))).toBeLessThanOrEqual(50);
  expect(distance).toBeGreaterThan(890);
  const w = recorder.finish()!;
  expect([w.ride!.length, w.distance! > 890, recorder.get()]).toEqual([92, true, null]);
  recorder.start("run"); recorder.ride([Date.now() / 1000, 200, 10, 90]);
  expect(recorder.finish()!.ride).toBeUndefined();
  vi.useRealTimers();
});
