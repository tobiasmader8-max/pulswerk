import { BIKE_NAMES, BIKE_SERVICES, FITNESS, parseRide, POWER, POWER_DATA, powerParser, RIDE_DATA, type BikeLink, type ChosenBike, type Reading } from "./bike";

/** Muss direkt aus einem Fingertipp kommen. */
export async function pickBike(): Promise<ChosenBike> {
  return chosen(await navigator.bluetooth.requestDevice({ filters: [...BIKE_SERVICES.map((s) => ({ services: [s] })), ...BIKE_NAMES.map((namePrefix) => ({ namePrefix }))], optionalServices: BIKE_SERVICES }));
}
export async function recallBike(id: string, name: string): Promise<ChosenBike | null> {
  const list = (await navigator.bluetooth?.getDevices?.()) ?? [], d = list.find((x) => x.id === id) ?? list.find((x) => name && x.name === name);
  return d ? chosen(d) : null;
}

const chosen = (device: BluetoothDevice): ChosenBike => ({ id: device.id, name: device.name ?? "Rad", open: (onReading, onLost) => open(device, onReading, onLost) });

async function open(device: BluetoothDevice, onReading: (r: Reading) => void, onLost: () => void): Promise<BikeLink> {
  if (!device.gatt) throw new Error("Dieses Gerät lässt sich nicht verbinden");
  const gatt = device.gatt;
  let timer: ReturnType<typeof setTimeout> | undefined, closed = false;
  try {
    return await Promise.race([
      new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("Zeit abgelaufen")), 20_000); }),
      (async () => {
        const server = await gatt.connect(), listen = async (service: string, id: string, parse: (v: DataView) => Reading) => {
          const c = await (await server.getPrimaryService(service)).getCharacteristic(id);
          c.addEventListener("characteristicvaluechanged", () => { if (c.value) onReading(parse(c.value)); });
          await c.startNotifications();
        };
        await listen(FITNESS, RIDE_DATA, parseRide).catch(() => listen(POWER, POWER_DATA, powerParser()));
        device.addEventListener("gattserverdisconnected", () => { if (!closed) onLost(); }, { once: true });
        return { close: () => { closed = true; gatt.disconnect(); } };
      })(),
    ]);
  } catch (e) { gatt.disconnect(); throw e; } finally { clearTimeout(timer); }
}
