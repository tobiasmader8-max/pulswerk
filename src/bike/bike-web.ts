import { BIKE_NAMES, BIKE_SERVICES, BikeError, subscribe, within, type BikeLink, type ChosenBike, type Reading } from "./bike";

/** Das zuletzt angetippte Rad, bis die Seite neu lädt. */
let picked: BluetoothDevice | null = null;
/** Muss direkt aus einem Fingertipp kommen. Die Auswahl zeigt der Browser. */
export async function pickBike(): Promise<ChosenBike> {
  picked = await navigator.bluetooth.requestDevice({ filters: [...BIKE_SERVICES.map((s) => ({ services: [s] })), ...BIKE_NAMES.map((namePrefix) => ({ namePrefix }))], optionalServices: BIKE_SERVICES });
  return chosen(picked);
}
/** Nur ein selbst angetipptes Rad. Was `getDevices` zurückgibt, lässt sich in Bluefy nicht verbinden (Fehler 2). */
export async function recallBike(id: string): Promise<ChosenBike | null> {
  return picked?.id === id ? chosen(picked) : null;
}

const chosen = (device: BluetoothDevice): ChosenBike => ({ id: device.id, name: device.name ?? "Rad", open: (onReading, onLost) => open(device, onReading, onLost) });

const TRIES = 3, PAUSE = 1500;
/** Eine Absage kommt manchmal sofort, obwohl der nächste Versuch klappt. Nach Ablauf der Zeit ist dagegen Schluss, sonst liefen zwei Versuche nebeneinander. */
async function connect(gatt: BluetoothRemoteGATTServer): Promise<BluetoothRemoteGATTServer> {
  for (let n = 1; ; n++) {
    let late = false;
    const timer = setTimeout(() => { late = true; }, 24_500);
    try { return await within(gatt.connect(), 25_000); }
    catch (e) {
      if (late) gatt.disconnect();
      if (late || n >= TRIES) throw e;
      await new Promise((ok) => setTimeout(ok, PAUSE * n));
    } finally { clearTimeout(timer); }
  }
}

async function open(device: BluetoothDevice, onReading: (r: Reading) => void, onLost: () => void): Promise<BikeLink> {
  if (!device.gatt) throw new BikeError("verbinden", "Dieses Gerät lässt sich nicht verbinden");
  const gatt = device.gatt;
  let server: BluetoothRemoteGATTServer;
  try { server = await connect(gatt); } catch (e) { throw new BikeError("verbinden", e); }
  let closed = false;
  try {
    // Jeder Schritt hat seine eigene Frist: Manche Browser antworten auf die Frage nach einem fehlenden Dienst nie.
    await subscribe((service, id, fn) => within((async () => {
      const c = await (await server.getPrimaryService(service)).getCharacteristic(id);
      c.addEventListener("characteristicvaluechanged", () => { if (c.value) fn(c.value); });
      await c.startNotifications();
    })(), 8_000), onReading);
    device.addEventListener("gattserverdisconnected", () => { if (!closed) onLost(); }, { once: true });
    return { close: () => { closed = true; gatt.disconnect(); } };
  } catch (e) { gatt.disconnect(); throw new BikeError("daten", e); }
}
