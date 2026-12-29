import { expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ points: [] as { time: number; lat: number; lon: number; accuracy: number }[], state: "sucht", on: {} as Record<string, () => void>, calls: [] as string[] }));
vi.mock("@capacitor/core", () => ({ registerPlugin: () => ({
  gpsStart: async () => { phone.calls.push("start"); return { state: phone.state }; },
  gpsStop: async () => { phone.calls.push("stop"); },
  gpsPoints: async ({ after }: { after: number }) => ({ running: true, state: phone.state, points: phone.points.filter((p) => p.time > after) }),
  refreshDone: async ({ ok }: { ok: boolean }) => { phone.calls.push(`fertig ${ok}`); },
  addListener: async (name: string, fn: () => void) => { phone.on[name] = fn; return { remove: async () => { delete phone.on[name]; } }; },
}) }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {} }));
import { onRefresh, watchGps } from "../native";

it("holt alle Punkte nach, die im Schlaf der Oberfläche entstanden sind", async () => {
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {} });
  const got: number[] = [], p = (time: number) => ({ time, lat: 47, lon: 11, accuracy: 5 });
  phone.points = [p(5), p(11)];
  const end = await watchGps(10, (x) => got.push(x[0]), () => {});
  await vi.waitFor(() => expect(got).toEqual([11]));
  phone.points.push(p(12), p(13), p(400));
  phone.on.gps(); phone.on.gps();
  await vi.waitFor(() => expect(got).toEqual([11, 12, 13, 400]));
  end();
  expect(phone.calls).toEqual(["start", "stop"]);
  expect(phone.on.gps).toBeUndefined();
});
it("meldet iOS nach dem Abruf immer das Ende, auch nach einem Fehler", async () => {
  phone.calls = [];
  await onRefresh(async () => { throw new Error("weg"); });
  phone.on.refresh();
  await vi.waitFor(() => expect(phone.calls).toEqual(["fertig false"]));
});
