import { DEFAULT_PROFILE, type Profile } from "./model";

/** Fünf Untergrenzen, jede höher als die davor. */
export const validZones = (z: unknown): z is number[] => Array.isArray(z) && z.length === 5 && z.every((v, i) => Number.isInteger(v) && v >= 40 && v <= 230 && (!i || v > z[i - 1]));

const PLACE = "pulswerk.profil";
export function loadProfile(): Profile {
  try { const p = JSON.parse(localStorage.getItem(PLACE) ?? "{}"); return { ...DEFAULT_PROFILE, ...p, zones: validZones(p.zones) ? p.zones : null, plan: { ...DEFAULT_PROFILE.plan, ...p.plan } }; } catch { return DEFAULT_PROFILE; }
}
export const saveProfile = (p: Profile) => { try { localStorage.setItem(PLACE, JSON.stringify(p)); } catch { /* gilt dann nur bis zum Schließen */ } };
