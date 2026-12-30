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
it("lässt den Bildschirm nur an, solange es gewünscht ist", async () => {
  const locks: { released: boolean }[] = [], on = () => locks.filter((l) => !l.released).length, settle = () => new Promise((ok) => setTimeout(ok));
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
  vi.stubGlobal("navigator", { wakeLock: { request: async () => { const l = Object.assign(new EventTarget(), { released: false, release: async () => { l.released = true; l.dispatchEvent(new Event("release")); } }); locks.push(l); return l; } } });
  recorder.start("strength"); await settle();
  expect(on()).toBe(0);
  recorder.keepScreen(true); await settle();
  expect([on(), recorder.get()!.awake]).toEqual([1, true]);
  // Schnell hin und her lässt nichts hängen.
  recorder.keepScreen(false); recorder.keepScreen(true); recorder.keepScreen(false); await settle();
  expect([on(), recorder.get()!.awake]).toEqual([0, false]);
  recorder.keepScreen(true); await settle();
  recorder.finish(); await settle();
  expect(on()).toBe(0);
  recorder.keepScreen(false);
});
