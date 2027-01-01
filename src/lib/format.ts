import { local } from "./zone";
import type { DayKey } from "./model";
import { dayKey, shiftDay } from "./model";

/** Formate einmal anlegen, das kostet weit mehr als sie anzuwenden. Tage rechnen in UTC, so stimmen sie auch nach einem Wechsel der Zeitzone. */
const dates = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("de-DE", { ...o, timeZone: "UTC" }); return (key: DayKey) => { const [y, m, d] = key.split("-").map(Number); return f.format(Date.UTC(y, m - 1, d, 12)); }; };
const full = dates({ weekday: "short", day: "numeric", month: "long" }), weekday = dates({ weekday: "short" }), short = dates({ day: "numeric", month: "numeric" }), numbers: Intl.NumberFormat[] = [];
const two = (n: number) => String(n).padStart(2, "0");

export const clock = (t: number) => { const d = local(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
/** Eine Dauer mit ihrer Einheit: „22 min“ oder „7:36 h“. */
export const span = (min: number) => (min > 0 && min < 0.5 ? "< 1 min" : Math.round(min) < 60 ? `${Math.round(min)} min` : `${hours(min)} h`);
/** 7:36, ohne Einheit. Nur für Achsen und Text, der sie selbst nennt. */
export const hours = (min: number) => `${Math.floor(Math.round(min) / 60)}:${String(Math.round(min) % 60).padStart(2, "0")}`;
export function timer(s: number) {
  const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(t % 60).padStart(2, "0")}`;
}
/** Sekunden mit Einheit: 4:10 min oder 1:10:00 h. */
/** Minuten auf die Sekunde genau: 15:03 min oder 1:02:07 h. */
export const exact = (min: number) => { const s = Math.round(min * 60); return `${timer(s)} ${s < 3600 ? "min" : "h"}`; };
/** Eine Nachkommastelle, aber nur wenn es eine gibt. Ganze Messwerte bekommen keine erfundene dazu. */
export const fine = (v: number) => num(v, Number.isInteger(Math.round(v * 10) / 10) ? 0 : 1);
export const num = (v: number, digits = 0) => (numbers[digits] ??= new Intl.NumberFormat("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits })).format(v);
export const km = (m: number) => num(m / 1000, 2);
export const speed = (m: number, s: number, kind: "pace" | "kmh") => (m < 20 || s <= 0 ? "–" : kind === "kmh" ? num((m / s) * 3.6, 1) : timer(Math.round((s / m) * 1000)));
export const speedUnit = (kind: "pace" | "kmh") => (kind === "kmh" ? "km/h" : "min/km");

export function dayName(key: DayKey, now = Date.now() / 1000) {
  const today = dayKey(now);
  if (key === today) return "Heute";
  if (key === shiftDay(today, -1)) return "Gestern";
  return full(key);
}
export const shortDay = (key: DayKey) => weekday(key).replace(".", "");
export const dateShort = (key: DayKey) => short(key);
