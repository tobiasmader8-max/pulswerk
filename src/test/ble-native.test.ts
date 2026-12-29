import { beforeEach, describe, expect, it, vi } from "vitest";
import { channel, HEART, liveHeartRate, readBattery } from "../strap/ble";
import { chooseInApp } from "../strap/ble-native";
import { fromHex, toHex } from "../strap/bytes";
import { Session } from "../strap/session";
import { SimStrap, TEST_KEY } from "./sim-strap";

type Found = { device: { deviceId: string; name?: string }; localName?: string };
/** Das Plugin mit einem nachgebauten Strap dahinter. */
const fake = vi.hoisted(() => ({
  strap: null as unknown as SimStrap, calls: [] as string[], writes: [] as string[], lose: () => {},
  known: [] as Found["device"][], connected: [] as Found["device"][], nearby: [] as Found[],
  enabled: true, refuse: null as Error | null, noResponse: true,
}));
vi.mock("@capacitor-community/bluetooth-le", () => {
  const listeners = new Map<string, (v: DataView) => void>();
  const view = (b: Uint8Array) => new DataView(b.slice().buffer);
  const write = async (kind: string, c: string, v: DataView) => {
    const b = new Uint8Array(v.buffer);
    fake.writes.push(`${kind} ${c.slice(4, 8)} ${toHex(b)}`);
    if (c.startsWith("00000016")) await fake.strap.writeControl(b); else await fake.strap.writeData();
  };
  return { BleClient: {
    initialize: async () => { fake.calls.push("initialize"); if (fake.refuse) throw fake.refuse; },
    setDisplayStrings: async () => {},
    isEnabled: async () => fake.enabled,
    getDevices: async (ids: string[]) => fake.known.filter((d) => ids.includes(d.deviceId)),
    getConnectedDevices: async () => fake.connected,
    requestDevice: async () => { throw new Error("requestDevice cancelled."); },
    requestLEScan: async (_: unknown, fn: (r: Found) => void) => { fake.calls.push("scan"); fake.nearby.forEach(fn); },
    stopLEScan: async () => { fake.calls.push("stop"); },
    connect: async (id: string, lost: () => void) => {
      fake.calls.push(`connect ${id}`);
      fake.lose = lost;
      for (const [name, from] of [["0016", fake.strap.control], ["0017", fake.strap.data], ["0005", fake.strap.history]] as const) from.on((v) => listeners.get(channel(name))?.(view(v)));
    },
    disconnect: async () => { fake.calls.push("disconnect"); fake.lose(); },
    getServices: async () => [{ uuid: "0000fee0-0000-1000-8000-00805f9b34fb", characteristics: ["0016", "0017", "0005"].map((n) => ({ uuid: channel(n), descriptors: [], properties: { notify: true, write: true, writeWithoutResponse: fake.noResponse } })) }],
    startNotifications: async (_: string, s: string, c: string, fn: (v: DataView) => void) => { listeners.set(c, fn); if (s === HEART) fn(new DataView(Uint8Array.of(0, 71).buffer)); },
    write: (_: string, __: string, c: string, v: DataView) => write("mit", c, v),
    writeWithoutResponse: (_: string, __: string, c: string, v: DataView) => write("ohne", c, v),
    read: async () => view(new TextEncoder().encode("3.25.0.3\0")),
  } };
});

const HELIO = { deviceId: "A", name: "Amazfit Helio Strap" };
beforeEach(() => Object.assign(fake, { strap: new SimStrap(fromHex(TEST_KEY)), calls: [], writes: [], known: [], connected: [], nearby: [], enabled: true, refuse: null, noResponse: true }));

describe("Auswahl in der App", () => {
  // Zuerst, danach gilt Bluetooth als eingerichtet.
  it("meldet eine fehlende Freigabe und fragt beim nächsten Mal neu", async () => {
    fake.refuse = new Error("BLE permission denied");
    await expect(chooseInApp(false, null)).rejects.toMatchObject({ reason: "verboten" });
    fake.refuse = null;
    fake.connected = [HELIO];
    expect((await chooseInApp(false, null)).id).toBe("A");
    expect(fake.calls).toEqual(["initialize", "initialize"]);
  });
  it("nimmt den gemerkten Strap ohne Suche", async () => {
    fake.known = [{ deviceId: "B" }];
    fake.connected = [HELIO];
    expect((await chooseInApp(false, "B")).id).toBe("B");
    expect(fake.calls).not.toContain("scan");
  });
  it("sucht, übergeht Fremde und beendet die Suche", async () => {
    fake.connected = [{ deviceId: "W", name: "Amazfit Balance" }];
    fake.nearby = [{ device: { deviceId: "X" } }, { device: { deviceId: "Y", name: "TV" } }, { device: { deviceId: "Z" }, localName: "Helio Strap" }];
    expect((await chooseInApp(false, "weg")).id).toBe("Z");
    expect(fake.calls).toEqual(["scan", "stop"]);
  });
  it("gibt die Suche nach einer Weile auf", async () => {
    vi.useFakeTimers();
    const search = expect(chooseInApp(false, null)).rejects.toMatchObject({ reason: "nichts gefunden" });
    await vi.advanceTimersByTimeAsync(20_000);
    await search;
    vi.useRealTimers();
    expect(fake.calls).toEqual(["scan", "stop"]);
  });
  it("erkennt ausgeschaltetes Bluetooth und abgebrochene Auswahl", async () => {
    await expect(chooseInApp(true, null)).rejects.toMatchObject({ reason: "abgebrochen" });
    fake.enabled = false;
    await expect(chooseInApp(false, null)).rejects.toMatchObject({ reason: "aus" });
  });
});

describe("Verbindung in der App", () => {
  const open = async (onLost = () => {}) => { fake.connected = [HELIO]; return (await chooseInApp(false, null)).open(() => {}, onLost); };

  it("meldet sich an, liest Akku, Firmware und Puls", async () => {
    const radio = await open(), s = new Session(radio);
    await s.handshake(fromHex(TEST_KEY));
    expect(await readBattery(s)).toBe(77);
    expect(await radio.firmware()).toBe("3.25.0.3");
    fake.strap.refuseLive = true;
    const pulse: number[] = [];
    await liveHeartRate(s, radio, (b) => pulse.push(b), () => {});
    expect(pulse).toEqual([71]);
  });
  it("schreibt in Reihenfolge und wählt die passende Schreibart", async () => {
    const radio = await open();
    fake.strap.writeControl = async () => {};
    await Promise.all([1, 2, 3].map((n) => radio.writeControl(Uint8Array.of(n, 9))));
    expect(fake.writes).toEqual(["ohne 0016 0109", "ohne 0016 0209", "ohne 0016 0309"]);
    fake.noResponse = false;
    fake.writes = [];
    await (await open()).writeData(Uint8Array.of(4));
    expect(fake.writes).toEqual(["mit 0017 04"]);
  });
  it("meldet einen Abbruch genau einmal und verbindet danach neu", async () => {
    const lost = vi.fn(), radio = await open(lost);
    const waiting = radio.control.next(() => null, 5000, "nichts").promise;
    fake.lose();
    await expect(waiting).rejects.toThrow("Verbindung getrennt");
    await expect(radio.writeControl(Uint8Array.of(1))).rejects.toThrow("Verbindung getrennt");
    radio.close();
    await vi.waitFor(() => expect(fake.calls).toContain("disconnect"));
    expect(lost).toHaveBeenCalledOnce();
    fake.strap = new SimStrap(fromHex(TEST_KEY));
    await new Session(await open()).handshake(fromHex(TEST_KEY));
  });
});
