import { BIKE_NAMES, BIKE_SERVICES, BikeError, subscribe, within, type BikeLink, type ChosenBike, type Reading } from "./bike";

/** Muss direkt aus einem Fingertipp kommen. Die Auswahl zeigt der Browser. */
export async function pickBike(): Promise<ChosenBike> {
  return chosen(await navigator.bluetooth.requestDevice({ filters: [...BIKE_SERVICES.map((s) => ({ services: [s] })), ...BIKE_NAMES.map((namePrefix) => ({ namePrefix }))], optionalServices: BIKE_SERVICES }));
}
export async function recallBike(id: string, name: string): Promise<ChosenBike | null> {
  const list = (await navigator.bluetooth?.getDevices?.()) ?? [], d = list.find((x) => x.id === id) ?? list.find((x) => name && x.name === name);
  return d ? chosen(d) : null;
}

const chosen = (device: BluetoothDevice): ChosenBike => ({ id: device.id, name: device.name ?? "Rad", open: (onReading, onLost) => open(device, onReading, onLost) });

async function open(device: BluetoothDevice, onReading: (r: Reading) => void, onLost: () => void): Promise<BikeLink> {
  if (!device.gatt) throw new BikeError("verbinden", "Dieses Gerät lässt sich nicht verbinden");
  const gatt = device.gatt;
  let closed = false, stage: "verbinden" | "daten" = "verbinden";
  try {
    const server = await within(gatt.connect(), 25_000);
    stage = "daten";
    // Jeder Schritt hat seine eigene Frist: Manche Browser antworten auf die Frage nach einem fehlenden Dienst nie.
    await subscribe((service, id, fn) => within((async () => {
      const c = await (await server.getPrimaryService(service)).getCharacteristic(id);
      c.addEventListener("characteristicvaluechanged", () => { if (c.value) fn(c.value); });
      await c.startNotifications();
    })(), 8_000), onReading);
    device.addEventListener("gattserverdisconnected", () => { if (!closed) onLost(); }, { once: true });
    return { close: () => { closed = true; gatt.disconnect(); } };
  } catch (e) { gatt.disconnect(); throw new BikeError(stage, e); }
}
