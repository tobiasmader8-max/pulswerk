import { bytes } from "./bytes";
import { Emitter } from "./emitter";
import { Endpoint, type Log, type Session, type StrapLink } from "./session";

const huami = (id: string) => `0000${id}-0000-3512-2118-0009af100700`;
const sig = (id: string) => `0000${id}-0000-1000-8000-00805f9b34fb`;
const MAIN = sig("fee0"), HEART = sig("180d"), INFO = sig("180a");
const NAMES = ["Amazfit Helio", "Helio", "Stuttgart"];

export class DisconnectedError extends Error {
  constructor() { super("Verbindung getrennt"); }
}

/** Muss direkt aus einem Fingertipp kommen, sonst verweigert der Browser die Auswahl. */
export function chooseStrap(all: boolean): Promise<BluetoothDevice> {
  const optionalServices = [MAIN, HEART, INFO];
  return navigator.bluetooth.requestDevice(
    all ? { acceptAllDevices: true, optionalServices } : { filters: NAMES.map((namePrefix) => ({ namePrefix })), optionalServices });
}

const withTimeout = <T,>(p: Promise<T>, ms: number, what: string) => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`Zeit abgelaufen: ${what}`)), ms); })])
    .finally(() => clearTimeout(timer));
};

export class BleLink implements StrapLink {
  readonly control = new Emitter<Uint8Array>();
  readonly data = new Emitter<Uint8Array>();
  readonly history = new Emitter<Uint8Array>();
  private queue: Promise<unknown> = Promise.resolve();
  private chars = new Map<string, BluetoothRemoteGATTCharacteristic>();

  private constructor(private readonly server: BluetoothRemoteGATTServer, private readonly log: Log) {}

  static async open(device: BluetoothDevice, log: Log, onLost: () => void): Promise<BleLink> {
    if (!device.gatt) throw new Error("Dieses Gerät lässt sich nicht verbinden");
    const server = await withTimeout(device.gatt.connect(), 30_000, "Verbinden");
    log("Funkverbindung steht");
    const link = new BleLink(server, log);
    device.addEventListener("gattserverdisconnected", () => {
      const e = new DisconnectedError();
      for (const x of [link.control, link.data, link.history]) x.close(e);
      onLost();
    }, { once: true });
    try {
      const main = await withTimeout(server.getPrimaryService(MAIN), 15_000, "Hauptdienst");
      for (const [id, to] of [["0016", link.control], ["0017", link.data], ["0005", link.history]] as const) {
        const c = await main.getCharacteristic(huami(id));
        link.chars.set(id, c);
        log(`Kanal ${id}: ${(["read", "write", "writeWithoutResponse", "notify", "indicate"] as const).filter((k) => c.properties?.[k]).join(", ") || "keine Angabe"}`);
        await link.subscribe(c, (v) => to.emit(v));
      }
      log("Kanäle offen");
      return link;
    } catch (e) {
      server.disconnect();
      throw e;
    }
  }

  close() { this.server.disconnect(); }

  /** Der Browser verträgt nur einen Funkbefehl gleichzeitig. */
  private lane<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job);
    this.queue = run.catch(() => {});
    return run;
  }

  private subscribe(c: BluetoothRemoteGATTCharacteristic, fn: (v: Uint8Array) => void) {
    c.addEventListener("characteristicvaluechanged", () => {
      const v = c.value;
      // Kopieren: Manche Browser verwenden denselben Speicher für die nächste Meldung.
      if (v) fn(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
    });
    return this.lane(() => withTimeout(c.startNotifications(), 15_000, "Meldungen einschalten"));
  }

  private write(id: string, data: Uint8Array) {
    const c = this.chars.get(id)!, value = data as Uint8Array<ArrayBuffer>;
    return this.lane(() => withTimeout(
      c.properties?.writeWithoutResponse && typeof c.writeValueWithoutResponse === "function" ? c.writeValueWithoutResponse(value)
        : typeof c.writeValueWithResponse === "function" ? c.writeValueWithResponse(value) : c.writeValue(value),
      10_000, "Schreiben"));
  }
  writeControl(data: Uint8Array) { return this.write("0016", data); }
  writeData(data: Uint8Array) { return this.write("0017", data); }

  async firmware(): Promise<string> {
    const c = await (await this.server.getPrimaryService(INFO)).getCharacteristic(sig("2a28"));
    const v = await this.lane(() => c.readValue());
    return new TextDecoder().decode(v).replace(/\0+$/, "");
  }

  /** Der Standarddienst für Puls, falls der eigene Kanal des Straps ablehnt. */
  async standardHeartRate(fn: (bpm: number) => void) {
    const c = await (await this.server.getPrimaryService(HEART)).getCharacteristic(sig("2a37"));
    await this.subscribe(c, (v) => {
      const bpm = v[0] & 1 ? v[1] | (v[2] << 8) : v[1];
      if (bpm >= 30 && bpm <= 220) fn(bpm);
    });
    this.log("Puls über den Standarddienst");
  }
}

export async function readBattery(s: Session): Promise<number> {
  const p = await s.request(Endpoint.BATTERY, bytes(0x03), (r) => r[0] === 0x04 && r.length >= 3);
  return p[2];
}

/** Startet den Live-Puls und liefert den Stopp. */
export async function liveHeartRate(s: Session, link: Pick<BleLink, "standardHeartRate">, fn: (bpm: number) => void, log: Log): Promise<() => void> {
  if (!s.has(Endpoint.HEART_RATE) || !s.has(Endpoint.OPEN_APP)) {
    await link.standardHeartRate(fn);
    return () => {};
  }
  const off = s.on(Endpoint.HEART_RATE, (p) => { if (p[0] === 0x05 && p[1] >= 30 && p[1] <= 220) fn(p[1]); });
  const opened = await s.request(Endpoint.OPEN_APP, bytes(0x04, 0x01), (p) => p[0] === 0x05, 15_000);
  if (opened[1] !== 0) {
    off();
    log(`Live-Puls abgelehnt (Status ${opened[1]})`);
    await link.standardHeartRate(fn);
    return () => {};
  }
  await s.request(Endpoint.HEART_RATE, bytes(0x03, 0x01), (p) => p[0] === 0x04);
  const timer = setInterval(() => { s.send(Endpoint.OPEN_APP, bytes(0x04, 0x02)).catch(() => {}); }, 10_000);
  return () => {
    clearInterval(timer);
    off();
    s.send(Endpoint.OPEN_APP, bytes(0x04, 0x00)).then(() => s.send(Endpoint.HEART_RATE, bytes(0x03, 0x00))).catch(() => {});
  };
}
