import { isBehavior } from "./behaviors";
import { DEFAULT_PROFILE, type Plan, type Profile } from "./model";
import { validStatus } from "./status";
import { setMoves, validMoves } from "./zone";

/** Fünf Untergrenzen, jede höher als die davor. */
export const validZones = (z: unknown): z is number[] => Array.isArray(z) && z.length === 5 && z.every((v, i) => Number.isInteger(v) && v >= 40 && v <= 230 && (!i || v > z[i - 1]));

const PLACE = "pulswerk.profil";
/** Vorgaben, solange nichts anderes eingestellt ist. `version` merkt sich, dass sie schon übernommen sind, damit eigene Änderungen bleiben. */
const VERSION = 3, PRESET = { maxHr: 182, zones: [50, 113, 134, 151, 159] };
export function loadProfile(): Profile {
  try {
    const { version, ...p } = JSON.parse(localStorage.getItem(PLACE) ?? "{}"), known = version >= 2, plan = { ...DEFAULT_PROFILE.plan, ...p.plan };
    // Sieben Stunden waren die frühere Vorgabe und nicht selbst gewählt. Jetzt folgt das Wochenziel dem Schlafziel.
    if (!(version >= 3) && plan.sleep === 420) plan.sleep = null;
    setMoves(p.trips);
    return { ...DEFAULT_PROFILE, ...p, trips: validMoves(p.trips) ? p.trips : undefined, status: validStatus(p.status) ? p.status : undefined, maxHr: p.maxHr ?? (known ? null : PRESET.maxHr), zones: known ? (validZones(p.zones) ? p.zones : null) : PRESET.zones, plan };
  } catch { return { ...DEFAULT_PROFILE, ...PRESET }; }
}
export const saveProfile = (p: Profile) => { setMoves(p.trips); try { localStorage.setItem(PLACE, JSON.stringify({ ...p, version: VERSION })); } catch { /* gilt dann nur bis zum Schließen */ } };
/** Ob hier schon einmal etwas eingestellt wurde. */
export const hasProfile = () => { try { return localStorage.getItem(PLACE) !== null; } catch { return false; } };
/** Prüft ein Profil aus einer Sicherung. */
export function validProfile(x: unknown): x is Profile {
  const p = x as Profile, within = (v: unknown, lo: number, hi: number) => typeof v === "number" && v >= lo && v <= hi, or = (v: unknown, lo: number, hi: number) => v === null || within(v, lo, hi), plan = p?.plan as Plan | undefined;
  return !!p && typeof p === "object" && or(p.age, 12, 100) && or(p.weight, 30, 250) && or(p.maxHr, 120, 230) && (p.vo2max === undefined || or(p.vo2max, 20, 90)) && [null, "w", "m"].includes(p.sex) && within(p.sleepGoal, 240, 720) && or(p.wake, 0, 1439) && (p.habits === undefined || (Array.isArray(p.habits) && p.habits.every(isBehavior))) && (p.zones === null || validZones(p.zones)) && (p.sleepFixed === undefined || typeof p.sleepFixed === "boolean") && (p.trips === undefined || validMoves(p.trips)) && (p.status === undefined || validStatus(p.status))
    && (p.past === undefined || (Array.isArray(p.past) && p.past.length <= 40 && p.past.every((x, i, all) => !!x && /^\d{4}-\d\d-\d\d$/.test(x.until) && within(x.maxHr, 100, 230) && validZones(x.zones) && (!i || x.until > all[i - 1].until))))
    && !!plan && within(plan.steps, 1, 100_000) && or(plan.sleep, 60, 900) && within(plan.zone, 1, 3000) && within(plan.strength, 1, 14);
}
