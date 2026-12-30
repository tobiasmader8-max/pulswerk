import { channel, CHANNELS, describeChannel, DisconnectedError, FIRMWARE, HEART, INFO, MAIN, NAMES, parsePulse, parseText, PULSE, RadioError, type Chosen, type StrapRadio } from "./ble";
import { Emitter } from "./emitter";
import type { Log } from "./session";

/** Der zuletzt angetippte Strap, bis die Seite neu lädt. */
let picked: BluetoothDevice | null = null;
/** Bluefy nennt gemerkte Geräte, weist das Verbinden mit ihnen aber mit einer bloßen Zahl ab. Dann hilft nur die Auswahl. */
const USELESS = "pulswerk.gemerkt-geht-nicht";
const bareNumber = (e: unknown) => /^\d+$/.test(String(e));

/** Muss direkt aus einem Fingertipp kommen, sonst verweigert der Browser die Auswahl. */
export async function chooseInBrowser(all: boolean): Promise<Chosen> {
  const optionalServices = [MAIN, HEART, INFO];
  picked = await navigator.bluetooth.requestDevice(
    all ? { acceptAllDevices: true, optionalServices } : { filters: NAMES.map((namePrefix) => ({ namePrefix })), optionalServices });
  return chosen(picked);
}
const chosen = (device: BluetoothDevice): Chosen => ({ id: device.id, open: (log, onLost) => WebLink.open(device, log, onLost) });

/**
 * Ein früher erlaubter Strap, ohne Fingertipp. Nicht jeder Browser merkt sich Geräte, manche vergeben auch jedes Mal eine neue Kennung,
 * darum zählt sonst der Name. Der Text sagt fürs Protokoll, woran es lag.
 */
export async function recallInBrowser(id: string | null): Promise<Chosen | string> {
  if (picked && picked.id === id) return chosen(picked);
  if (localStorage.getItem(USELESS)) return "Dieser Browser verbindet gemerkte Geräte nicht";
  if (typeof navigator.bluetooth?.getDevices !== "function") return "Dieser Browser merkt sich keine Geräte";
  const list = await withTimeout(navigator.bluetooth.getDevices(), 5_000, "Gemerkte Geräte");
  const device = list.find((d) => d.id === id) ?? list.find((d) => NAMES.some((n) => d.name?.startsWith(n)));
  return device ? remembered(device) : `Kein gemerkter Strap, ${list.length} andere Geräte`;
}

const remembered = (device: BluetoothDevice): Chosen => ({ id: device.id, open: async (log, onLost) => {
  try { return await WebLink.open(device, log, onLost); } catch (e) {
    if (!bareNumber(e)) throw e;
    localStorage.setItem(USELESS, "1");
    throw new RadioError("neu wählen");
  }
} });

const withTimeout = <T,>(p: Promise<T>, ms: number, what: string) => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`Zeit abgelaufen: ${what}`)), ms); })])
    .finally(() => clearTimeout(timer));
};

class WebLink implements StrapRadio {
  readonly control = new Emitter<Uint8Array>();
  readonly data = new Emitter<Uint8Array>();
  readonly history = new Emitter<Uint8Array>();
  private queue: Promise<unknown> = Promise.resolve();
  private chars = new Map<string, BluetoothRemoteGATTCharacteristic>();

  private constructor(private readonly server: BluetoothRemoteGATTServer, private readonly log: Log) {}

  static async open(device: BluetoothDevice, log: Log, onLost: () => void): Promise<WebLink> {
    if (!device.gatt) throw new Error("Dieses Gerät lässt sich nicht verbinden");
    // Nach Ablauf der Zeit abbrechen, sonst hinge der alte Versuch neben dem nächsten.
    const server = await withTimeout(device.gatt.connect(), 30_000, "Verbinden").catch((e) => { device.gatt?.disconnect(); throw e; });
    log("Funkverbindung steht");
    const link = new WebLink(server, log);
    device.addEventListener("gattserverdisconnected", () => {
      const e = new DisconnectedError();
      for (const x of [link.control, link.data, link.history]) x.close(e);
      onLost();
    }, { once: true });
    try {
      const main = await withTimeout(server.getPrimaryService(MAIN), 15_000, "Hauptdienst");
      for (const [id, to] of CHANNELS) {
        const c = await main.getCharacteristic(channel(id));
        link.chars.set(id, c);
        log(describeChannel(id, c.properties));
        await link.subscribe(c, (v) => link[to].emit(v));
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
    const c = await (await this.server.getPrimaryService(INFO)).getCharacteristic(FIRMWARE);
    return parseText(await this.lane(() => c.readValue()));
  }

  async standardHeartRate(fn: (bpm: number) => void) {
    const c = await (await this.server.getPrimaryService(HEART)).getCharacteristic(PULSE);
    await this.subscribe(c, (v) => {
      const bpm = parsePulse(v);
      if (bpm !== null) fn(bpm);
    });
    this.log("Puls über den Standarddienst");
  }
}
