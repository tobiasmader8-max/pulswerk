import { chooseInBrowser, recallInBrowser } from "./strap/ble-web";

/** Steht beim Bauen fest. So enthält die Website den App-Teil nicht. */
export const IN_APP = import.meta.env.MODE === "app";
export const hasBluetooth = () => IN_APP || !!navigator.bluetooth;

/** Browser fürs iPhone, der Bluetooth kann. */
export const BLUEFY = "https://apps.apple.com/de/app/id1492822055";

const PLACE = "pulswerk.strap";
export const knownStrap = () => { try { return localStorage.getItem(PLACE); } catch { return null; } };
export const rememberStrap = (id?: string) => { try { if (id) localStorage.setItem(PLACE, id); } catch { /* dann eben neu suchen */ } };
export const forgetStrap = () => { try { localStorage.removeItem(PLACE); } catch { /* nichts gespeichert */ } };

/** Im Browser ohne Umweg: Nach einem Nachladen gälte der Fingertipp nicht mehr. */
export const chooseStrap = (all: boolean) =>
  (IN_APP ? import("./strap/ble-native").then((m) => m.chooseInApp(all, knownStrap())) : chooseInBrowser(all));
/** Der zuletzt verbundene Strap, ohne Auswahl. Ein Text sagt, warum es nicht geht. */
export const recallStrap = async () => {
  const id = knownStrap();
  if (!IN_APP) return recallInBrowser(id);
  return id ? (await import("./strap/ble-native")).chooseInApp(false, id) : "Noch kein Strap gewählt";
};
