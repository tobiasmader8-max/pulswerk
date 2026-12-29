import { DEFAULT_PROFILE, type Profile } from "./model";

const PLACE = "pulswerk.profil";
export function loadProfile(): Profile {
  try { return { ...DEFAULT_PROFILE, ...JSON.parse(localStorage.getItem(PLACE) ?? "{}") }; } catch { return DEFAULT_PROFILE; }
}
export const saveProfile = (p: Profile) => { try { localStorage.setItem(PLACE, JSON.stringify(p)); } catch { /* gilt dann nur bis zum Schließen */ } };
