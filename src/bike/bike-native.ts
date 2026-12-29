import { BleClient } from "@capacitor-community/bluetooth-le";
import { RadioError } from "../strap/ble";
import { ready } from "../strap/ble-native";
import { BIKE_SERVICES, FITNESS, parseRide, POWER, POWER_DATA, powerParser, RIDE_DATA, type BikeLink, type ChosenBike, type Reading } from "./bike";

/** Zeigt eine Auswahl, denn im Studio stehen mehrere Räder. */
export async function pickBike(): Promise<ChosenBike> {
  await ready();
  const d = await BleClient.requestDevice({ services: BIKE_SERVICES }).catch((e) => { throw /cancel/i.test(String(e?.message ?? e)) ? new RadioError("abgebrochen") : e; });
  return chosen(d.deviceId, d.name ?? "Rad");
}
export async function recallBike(id: string, name: string): Promise<ChosenBike | null> {
  await ready();
  return (await BleClient.getDevices([id])).length ? chosen(id, name) : null;
}

const chosen = (id: string, name: string): ChosenBike => ({ id, name, open: (onReading, onLost) => open(id, onReading, onLost) });

async function open(id: string, onReading: (r: Reading) => void, onLost: () => void): Promise<BikeLink> {
  let up = false, closed = false;
  try {
    await BleClient.connect(id, () => { if (up && !closed) onLost(); }, { timeout: 20_000 });
    const listen = (service: string, c: string, parse: (v: DataView) => Reading) => BleClient.startNotifications(id, service, c, (v) => onReading(parse(v)), { timeout: 15_000 });
    await listen(FITNESS, RIDE_DATA, parseRide).catch(() => listen(POWER, POWER_DATA, powerParser()));
    up = true;
    return { close: () => { closed = true; void BleClient.disconnect(id).catch(() => {}); } };
  } catch (e) { void BleClient.disconnect(id).catch(() => {}); throw e; }
}
