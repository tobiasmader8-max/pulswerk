import { dayKey, dayStart, type DayKey, type Weights } from "./model";
import { validKg } from "./weight";

/** Eine Messung aus Apple Health. `own` heißt: Pulswerk hat sie selbst eingetragen. */
export type HealthSample = { time: number; kg: number; own: boolean };
/** fehlt: Die Installation hat keinen Zugriff auf Health, etwa weil die Signatur ihn nicht enthält. */
export type HealthState = "an" | "verboten" | "fehlt" | "fehler";
/** `agreed` ist je Tag der Wert, bei dem beide Seiten zuletzt gleich waren. So ist klar, welche sich seither geändert hat. */
export type HealthLink = { on: boolean; agreed: Weights };
export type HealthPlan = { pull: Weights; push: { day: DayKey; kg: number; time: number }[]; remove: DayKey[]; agreed: Weights };

const KEY = "pulswerk.health";
const tenth = (kg: number) => Math.round(kg * 10) / 10;

/**
 * Wer sich geändert hat, gewinnt, haben es beide, gilt Pulswerk. Fehlt ein Wert in Health, wird hier nie etwas gelöscht:
 * Ohne Leserecht meldet das iPhone nämlich einfach „keine Messungen“.
 */
export function planHealth(weights: Weights, samples: HealthSample[], before: Weights, now: number): HealthPlan {
  // Sind alle Einträge weg, wurden die Daten gelöscht. Dann zählt der alte Stand nicht mehr.
  const old = Object.keys(weights).length ? before : {}, today = dayKey(now), days = new Map<DayKey, HealthSample[]>();
  for (const s of [...samples].sort((a, b) => a.time - b.time)) {
    if (!validKg(tenth(s.kg)) || s.time > now) continue;
    const key = dayKey(s.time);
    days.set(key, [...(days.get(key) ?? []), s]);
  }
  const plan: HealthPlan = { pull: {}, push: [], remove: [], agreed: {} };
  for (const day of new Set([...Object.keys(weights), ...Object.keys(old), ...days.keys()])) {
    if (day > today) continue;
    const mine = weights[day], list = days.get(day) ?? [], last = list.at(-1), theirs = last && tenth(last.kg), then = old[day];
    if (mine === undefined && then !== undefined && (theirs === undefined || theirs === then)) {
      // Hier gelöscht. Fremde Messungen bleiben in Health und kommen nicht zurück.
      if (list.some((s) => s.own)) plan.remove.push(day);
      if (theirs !== undefined) plan.agreed[day] = theirs;
    } else if (mine !== undefined && mine === theirs) plan.agreed[day] = mine;
    else if (mine === undefined || (theirs !== undefined && mine === then)) { plan.pull[day] = theirs!; plan.agreed[day] = theirs!; }
    else {
      if (mine !== then) {
        // Nach der letzten fremden Messung des Tages, damit Health diesen Wert als den neuesten zeigt.
        const other = list.filter((s) => !s.own).at(-1)?.time ?? 0;
        plan.push.push({ day, kg: mine, time: Math.min(now, Math.max(day === today ? now : dayStart(day) + 12 * 3600, other + 60)) });
      }
      plan.agreed[day] = mine;
    }
  }
  return plan;
}

export function loadHealth(): HealthLink {
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (x && typeof x.on === "boolean" && x.agreed && typeof x.agreed === "object") return x; } catch { /* dann aus */ }
  return { on: false, agreed: {} };
}
export const saveHealth = (l: HealthLink) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* gilt nur jetzt */ } };

/** Ohne Zugriff auf Health helfen zwei Kurzbefehle, die man einmal anlegt. */
export const SEND = "Gewicht senden", FETCH = "Gewicht holen";
export const sendUrl = (kg: number) => `shortcuts://run-shortcut?name=${encodeURIComponent(SEND)}&input=text&text=${encodeURIComponent(String(kg).replace(".", ","))}`;
export const FETCH_URL = `shortcuts://run-shortcut?name=${encodeURIComponent(FETCH)}`;
/** „82,4 kg“ aus der Zwischenablage. */
export function kgFromText(text: string): number | null {
  const found = /^\s*(\d{2,3}(?:[.,]\d+)?)\s*(?:kg)?\s*$/i.exec(text), kg = found ? tenth(Number(found[1].replace(",", "."))) : NaN;
  return validKg(kg) ? kg : null;
}
