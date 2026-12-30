import { BleClient } from "@capacitor-community/bluetooth-le";
import { RadioError } from "../strap/ble";
import { ready } from "../strap/ble-native";
import { BIKE_SERVICES, BikeError, isBike, subscribe, within, type BikeLink, type ChosenBike, type FoundBike, type Reading, type ShowBikes } from "./bike";

const SEARCH_MS = 30_000;
/**
 * Sucht selbst statt über die Auswahl des Plugins: Die fände nur Räder, die ihre Dienste schon beim Suchen nennen,
 * und keine, die gerade mit einer anderen App auf diesem iPhone verbunden sind.
 */
export async function pickBike(show: ShowBikes): Promise<ChosenBike> {
  await ready();
  const found = new Map<string, FoundBike>();
  let pick!: (id: string | null) => void;
  const picked = new Promise<string | null>((ok) => { pick = ok; });
  const add = (b: FoundBike) => { const old = found.get(b.id); if (old && old.name === b.name) return; found.set(b.id, b); show([...found.values()], pick); };
  show([], pick);
  for (const d of await BleClient.getConnectedDevices(BIKE_SERVICES).catch(() => [])) add({ id: d.deviceId, name: d.name ?? "Rad" });
  const timer = setTimeout(() => { if (!found.size) pick("nichts"); else void BleClient.stopLEScan().catch(() => {}); }, SEARCH_MS);
  try {
    // allowDuplicates: Name und Dienste kommen manchmal erst mit einer späteren Meldung.
    await BleClient.requestLEScan({ allowDuplicates: true }, (r) => { const name = r.localName ?? r.device.name; if (isBike(name, r.uuids)) add({ id: r.device.deviceId, name: name ?? found.get(r.device.deviceId)?.name ?? "Rad" }); });
    const id = await picked;
    if (id === null) throw new RadioError("abgebrochen");
    const bike = found.get(id);
    if (!bike) throw new BikeError("suche", "Kein Gerät mit Leistungsdaten in 30 Sekunden");
    return chosen(bike.id, bike.name);
  } finally {
    clearTimeout(timer);
    await BleClient.stopLEScan().catch(() => {});
  }
}
export async function recallBike(id: string, name: string): Promise<ChosenBike | null> {
  await ready();
  return (await BleClient.getDevices([id])).length ? chosen(id, name) : null;
}

const chosen = (id: string, name: string): ChosenBike => ({ id, name, open: (onReading, onLost) => open(id, onReading, onLost) });

async function open(id: string, onReading: (r: Reading) => void, onLost: () => void): Promise<BikeLink> {
  let up = false, closed = false, stage: "verbinden" | "daten" = "verbinden";
  try {
    // Nur die beiden Dienste und ohne deren Untereinträge. Alles abzufragen dauert bei Rädern mit vielen Diensten zu lange, und ein einziger Fehler dabei ließ das Verbinden nie enden.
    await BleClient.connect(id, () => { if (up && !closed) onLost(); }, { timeout: 25_000, skipDescriptorDiscovery: true, services: BIKE_SERVICES });
    stage = "daten";
    await subscribe((service, c, fn) => within(BleClient.startNotifications(id, service, c, fn, { timeout: 8_000 }), 9_000), onReading);
    up = true;
    return { close: () => { closed = true; void BleClient.disconnect(id).catch(() => {}); } };
  } catch (e) { void BleClient.disconnect(id).catch(() => {}); throw new BikeError(stage, e); }
}
