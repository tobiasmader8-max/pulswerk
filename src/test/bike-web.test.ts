import { afterEach, beforeEach, expect, it, vi } from "vitest";

const code = 2;
function device(id: string, connect: () => Promise<unknown>) {
  const d = new EventTarget() as unknown as BluetoothDevice & { gatt: { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> } };
  Object.assign(d, { id, name: "KICKR BIKE PRO", gatt: { connect: vi.fn(connect), disconnect: vi.fn() } });
  return d;
}
const server = { disconnect: vi.fn(), getPrimaryService: async () => ({ getCharacteristic: async () => Object.assign(new EventTarget(), { startNotifications: async () => {} }) }) };
const offer = (bt: object) => vi.stubGlobal("navigator", { bluetooth: bt });
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); const kept = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("verbindet nur ein angetipptes Rad und fragt nie nach gemerkten", async () => {
  const d = device("rad", async () => server), getDevices = vi.fn(async () => [d]);
  offer({ requestDevice: async () => d, getDevices });
  const web = await import("../bike/bike-web");
  expect(await web.recallBike("rad")).toBeNull();
  await (await web.pickBike()).open(() => {}, () => {});
  expect((await web.recallBike("rad"))?.id).toBe("rad");
  expect(getDevices).not.toHaveBeenCalled();
});
it("versucht es nach einer sofortigen Absage noch zweimal", async () => {
  let n = 0;
  const d = device("rad", async () => { if (++n < 3) throw code; return server; });
  offer({ requestDevice: async () => d });
  const open = (await (await import("../bike/bike-web")).pickBike()).open(() => {}, () => {});
  await vi.advanceTimersByTimeAsync(5000);
  await open;
  expect(n).toBe(3);
});
it("gibt nach drei Absagen auf und nennt den Schritt", async () => {
  const d = device("rad", async () => { throw code; });
  offer({ requestDevice: async () => d });
  const open = (await (await import("../bike/bike-web")).pickBike()).open(() => {}, () => {}), failed = expect(open).rejects.toMatchObject({ stage: "verbinden", detail: "2" });
  await vi.advanceTimersByTimeAsync(5000);
  await failed;
  expect(d.gatt.connect).toHaveBeenCalledTimes(3);
});
it("lässt gemerkte Straps sein, wenn der Browser sie nur mit einer Zahl abweist", async () => {
  const d = device("strap", async () => { throw code; });
  Object.assign(d, { name: "Amazfit Helio Strap" });
  const getDevices = vi.fn(async () => [d]);
  offer({ getDevices });
  const web = await import("../strap/ble-web"), found = await web.recallInBrowser("strap");
  if (typeof found === "string") throw new Error(found);
  await expect(found.open(() => {}, () => {})).rejects.toMatchObject({ reason: "neu wählen" });
  expect(await web.recallInBrowser("strap")).toContain("nicht");
  expect(getDevices).toHaveBeenCalledTimes(1);
});
