import { beforeEach, describe, expect, it, vi } from "vitest";
import { BikeError, FITNESS, POWER, subscribe, type FoundBike, type Reading } from "../bike/bike";

const fake = vi.hoisted(() => ({ connected: [] as { deviceId: string; name?: string }[], scan: null as null | ((r: object) => void), options: null as null | Record<string, unknown>, fail: {} as Record<string, string>, calls: [] as string[] }));
vi.mock("@capacitor-community/bluetooth-le", () => ({ BleClient: {
  initialize: async () => {}, setDisplayStrings: async () => {}, isEnabled: async () => true,
  getConnectedDevices: async () => fake.connected,
  requestLEScan: async (_: unknown, fn: (r: object) => void) => { fake.scan = fn; },
  stopLEScan: async () => { fake.calls.push("stop"); },
  connect: async (_: string, __: unknown, o: Record<string, unknown>) => { fake.options = o; if (fake.fail.connect) throw new Error(fake.fail.connect); },
  disconnect: async () => { fake.calls.push("disconnect"); },
  startNotifications: async (_: string, s: string) => { if (fake.fail[s]) throw new Error(fake.fail[s]); },
} }));
import { reason } from "../bike/trainer";
import { pickBike } from "../bike/bike-native";

const adv = (deviceId: string, name?: string, uuids: string[] = []) => fake.scan!({ device: { deviceId, name }, localName: name, uuids });
beforeEach(() => { fake.connected = []; fake.fail = {}; fake.calls = []; fake.options = null; fake.scan = null; });

describe("Rad in der App", () => {
  it("findet Räder über Dienst, Namen und bestehende Verbindungen, sonst nichts", async () => {
    fake.connected = [{ deviceId: "c", name: "KICKR BIKE 1" }];
    let list: FoundBike[] = [], pick!: (id: string | null) => void;
    const job = pickBike((l, p) => { list = l; pick = p; });
    await vi.waitFor(() => expect(fake.scan).not.toBeNull());
    adv("k", "Kopfhörer"); adv("n", "KICKR BIKE PRO 7"); adv("s", undefined, [POWER.toUpperCase()]); adv("s", "Studio 4", [FITNESS]); adv("n", "KICKR BIKE PRO 7");
    expect(list).toEqual([{ id: "c", name: "KICKR BIKE 1" }, { id: "n", name: "KICKR BIKE PRO 7" }, { id: "s", name: "Studio 4" }]);
    pick("n");
    const bike = await job;
    expect([bike.name, fake.calls]).toEqual(["KICKR BIKE PRO 7", ["stop"]]);
    await bike.open(() => {}, () => {});
    expect(fake.options).toMatchObject({ skipDescriptorDiscovery: true, services: [FITNESS, POWER] });
  });
  it("bricht ab und sagt, woran es lag", async () => {
    const stop = pickBike((_, p) => p(null));
    await expect(stop).rejects.toThrow("abgebrochen");
    const bike = async () => { fake.connected = [{ deviceId: "c", name: "KICKR" }]; return pickBike((l, p) => { if (l.length) p("c"); }); };
    fake.fail = { connect: "Connection timeout" };
    await expect((await bike()).open(() => {}, () => {})).rejects.toMatchObject({ stage: "verbinden", detail: "Connection timeout" });
    fake.fail = { [FITNESS]: "a", [POWER]: "b" };
    await expect((await bike()).open(() => {}, () => {})).rejects.toMatchObject({ stage: "daten", detail: "Fitness: a, Leistung: b" });
    expect(fake.calls).toContain("disconnect");
  });
});
it("erklärt eine veraltete Kopplung", () => expect(reason(new BikeError("verbinden", new Error("Peer removed pairing information")))).toContain("Dieses Gerät ignorieren"));
describe("Beide Dienste", () => {
  const ride = new DataView(Uint8Array.of(0x44, 0, 0, 0, 0, 0, 200, 0).buffer), power = new DataView(Uint8Array.of(0, 0, 150, 0).buffer);
  const setup = async (missing: string[] = []) => {
    const on: Record<string, (v: DataView) => void> = {}, got: Reading[] = [];
    await subscribe(async (s, _, fn) => { if (missing.includes(s)) throw new Error("fehlt"); on[s] = fn; }, (r) => got.push(r));
    await vi.waitFor(() => expect(Object.keys(on)).toHaveLength(2 - missing.length));
    return { on, got };
  };
  it("nimmt die Leistung, solange der Fitnessdienst schweigt, und mischt dann nicht", async () => {
    const { on, got } = await setup();
    on[POWER](power); on[FITNESS](ride); on[POWER](power);
    expect(got.map((r) => r.watt)).toEqual([150, 200]);
  });
  it("kommt mit einem Dienst aus", async () => {
    const { on, got } = await setup([FITNESS]);
    on[POWER](power);
    expect(got.map((r) => r.watt)).toEqual([150]);
  });
});

it("erklärt die bloße Zahl aus Bluefy", () => expect(reason(new BikeError("verbinden", 2))).toContain("30 Sekunden"));
