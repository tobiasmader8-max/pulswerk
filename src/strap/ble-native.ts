import { BleClient, type BleDevice } from "@capacitor-community/bluetooth-le";
import { channel, CHANNELS, describeChannel, DisconnectedError, FIRMWARE, HEART, INFO, MAIN, NAMES, parsePulse, parseText, PULSE, RadioError, type Chosen, type StrapRadio } from "./ble";
import { Emitter } from "./emitter";
import type { Log } from "./session";

const SEARCH_MS = 20_000;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const isStrap = (name?: string) => !!name && NAMES.some((n) => name.startsWith(n));

let started: Promise<void> | null = null;
/** Fragt beim ersten Mal nach der Bluetooth-Freigabe. */
export async function ready() {
  started ??= (async () => {
    await BleClient.initialize();
    await BleClient.setDisplayStrings({ scanning: "Suche Geräte …", cancel: "Abbrechen", availableDevices: "Gefundene Geräte", noDeviceFound: "Nichts gefunden" });
  })();
  try {
    await started;
  } catch (e) {
    started = null;
    if (/denied/i.test(message(e))) throw new RadioError("verboten");
    if (/unsupported/i.test(message(e))) throw new RadioError("fehlt");
    throw e;
  }
  if (!(await BleClient.isEnabled())) throw new RadioError("aus");
}

async function search(): Promise<BleDevice> {
  let found!: (d: BleDevice) => void, missing!: (e: Error) => void;
  const result = new Promise<BleDevice>((ok, no) => { found = ok; missing = no; });
  const timer = setTimeout(() => missing(new RadioError("nichts gefunden")), SEARCH_MS);
  try {
    // allowDuplicates: Der Name kommt manchmal erst mit einer späteren Meldung.
    await BleClient.requestLEScan({ allowDuplicates: true }, (r) => { if (isStrap(r.localName) || isStrap(r.device.name)) found(r.device); });
    return await result;
  } finally {
    clearTimeout(timer);
    await BleClient.stopLEScan().catch(() => {});
  }
}

/** Nimmt den gemerkten Strap, sonst einen schon mit dem iPhone verbundenen, sonst sucht sie ihn. */
export async function chooseInApp(all: boolean, known: string | null): Promise<Chosen> {
  await ready();
  let device: BleDevice | undefined;
  if (all) {
    device = await BleClient.requestDevice().catch((e) => { throw /cancel/i.test(message(e)) ? new RadioError("abgebrochen") : e; });
  } else {
    if (known) [device] = await BleClient.getDevices([known]);
    // Ein verbundener Strap meldet sich bei der Suche nicht.
    device ??= (await BleClient.getConnectedDevices([MAIN])).find((d) => isStrap(d.name));
    device ??= await search();
  }
  const id = device.deviceId;
  return { id, open: (log, onLost) => NativeLink.open(id, log, onLost) };
}

class NativeLink implements StrapRadio {
  readonly control = new Emitter<Uint8Array>();
  readonly data = new Emitter<Uint8Array>();
  readonly history = new Emitter<Uint8Array>();
  private readonly silent = new Set<string>();
  private lost = false;

  private constructor(private readonly id: string, private readonly log: Log, private readonly onLost: () => void) {}

  static async open(id: string, log: Log, onLost: () => void): Promise<NativeLink> {
    const link = new NativeLink(id, log, onLost);
    try {
      await BleClient.connect(id, () => link.ended(), { timeout: 30_000, skipDescriptorDiscovery: true, services: [MAIN, HEART, INFO] });
      log("Funkverbindung steht");
      const main = (await BleClient.getServices(id)).find((s) => s.uuid.toLowerCase() === MAIN);
      for (const [name, to] of CHANNELS) {
        const p = main?.characteristics.find((c) => c.uuid.toLowerCase() === channel(name))?.properties;
        log(describeChannel(name, p));
        if (p?.writeWithoutResponse) link.silent.add(name);
        await BleClient.startNotifications(id, MAIN, channel(name), (v) => link[to].emit(copy(v)), { timeout: 15_000 });
      }
      log("Kanäle offen");
      return link;
    } catch (e) {
      const lost = link.lost;
      link.close();
      throw lost ? new DisconnectedError() : e;
    }
  }

  private ended() {
    if (this.lost) return;
    this.lost = true;
    const e = new DisconnectedError();
    for (const x of [this.control, this.data, this.history]) x.close(e);
    this.onLost();
  }

  close() { void BleClient.disconnect(this.id).catch(() => {}).then(() => this.ended()); }

  /** Das Plugin reiht die Funkbefehle selbst auf. */
  private write(name: string, data: Uint8Array) {
    if (this.lost) return Promise.reject(new DisconnectedError());
    const v = new DataView(data.slice().buffer);
    return this.silent.has(name)
      ? BleClient.writeWithoutResponse(this.id, MAIN, channel(name), v)
      : BleClient.write(this.id, MAIN, channel(name), v, { timeout: 10_000 });
  }
  writeControl(data: Uint8Array) { return this.write("0016", data); }
  writeData(data: Uint8Array) { return this.write("0017", data); }

  async firmware() { return parseText(await BleClient.read(this.id, INFO, FIRMWARE)); }

  async standardHeartRate(fn: (bpm: number) => void) {
    await BleClient.startNotifications(this.id, HEART, PULSE, (v) => {
      const bpm = parsePulse(copy(v));
      if (bpm !== null) fn(bpm);
    });
    this.log("Puls über den Standarddienst");
  }
}

const copy = (v: DataView) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
