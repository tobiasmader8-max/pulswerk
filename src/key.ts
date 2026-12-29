import { fromHex, toHex } from "./strap/bytes";

/** Der Schlüssel bleibt im Speicher dieses Browsers. Er kommt weder ins Protokoll noch ins Netz. */
const PLACE = "pulswerk.key";

/** Liefert die 16 Byte oder null, wenn der Text kein Schlüssel ist. */
export function parseKey(text: string): Uint8Array | null {
  try {
    const key = fromHex(text);
    return key.length === 16 ? key : null;
  } catch {
    return null;
  }
}

export const loadKey = () => { try { return localStorage.getItem(PLACE) ?? ""; } catch { return ""; } };
export const saveKey = (key: Uint8Array) => { try { localStorage.setItem(PLACE, toHex(key)); return true; } catch { return false; } };
export const forgetKey = () => { try { localStorage.removeItem(PLACE); } catch { /* nichts gespeichert */ } };
