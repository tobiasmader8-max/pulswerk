import { DEFAULT_PROFILE, type Profile } from "./model";

/** Fünf Untergrenzen, jede höher als die davor. */
export const validZones = (z: unknown): z is number[] => Array.isArray(z) && z.length === 5 && z.every((v, i) => Number.isInteger(v) && v >= 40 && v <= 230 && (!i || v > z[i - 1]));

const PLACE = "pulswerk.profil";
/** Vorgaben, solange nichts anderes eingestellt ist. `version` merkt sich, dass sie schon übernommen sind, damit eigene Änderungen bleiben. */
const VERSION = 2, PRESET = { maxHr: 182, zones: [50, 113, 134, 151, 159] };
export function loadProfile(): Profile {
  try {
    const { version, ...p } = JSON.parse(localStorage.getItem(PLACE) ?? "{}"), known = version === VERSION;
    return { ...DEFAULT_PROFILE, ...p, maxHr: p.maxHr ?? (known ? null : PRESET.maxHr), zones: known ? (validZones(p.zones) ? p.zones : null) : PRESET.zones, plan: { ...DEFAULT_PROFILE.plan, ...p.plan } };
  } catch { return { ...DEFAULT_PROFILE, ...PRESET }; }
}
export const saveProfile = (p: Profile) => { try { localStorage.setItem(PLACE, JSON.stringify({ ...p, version: VERSION })); } catch { /* gilt dann nur bis zum Schließen */ } };
