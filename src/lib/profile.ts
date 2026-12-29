import { DEFAULT_PROFILE, type Profile } from "./model";

const PLACE = "pulswerk.profil";
export function loadProfile(): Profile {
  try { const p = JSON.parse(localStorage.getItem(PLACE) ?? "{}"); return { ...DEFAULT_PROFILE, ...p, plan: { ...DEFAULT_PROFILE.plan, ...p.plan } }; } catch { return DEFAULT_PROFILE; }
}
export const saveProfile = (p: Profile) => { try { localStorage.setItem(PLACE, JSON.stringify(p)); } catch { /* gilt dann nur bis zum Schließen */ } };
