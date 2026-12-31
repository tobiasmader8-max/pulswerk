import type { Day } from "./metrics";
import { dayKey, dayStart, shiftDay, type Weights } from "./model";
import { nameOf } from "./sports";
import { weightList } from "./weight";

/** Verbindung zu Tagwaage, dem Kalorientagebuch. Die Aktivitäten gehen verschlüsselt über einen Zwischenspeicher, denn auf dem iPhone kommen die beiden Apps nicht an die Daten der anderen. */
export const BRIDGE = "https://training-bruecke.netlify.app/v1/";
const PLACE = "pulswerk.tagwaage", DAYS = 30, MOST = 150;
export type Link = { code: string; /** Ab hier zählen Aktivitäten, frühere Tage bleiben in Tagwaage unverändert. */ since: number; walks: boolean; /** Fingerabdruck des letzten Pakets. */ sent?: string; at?: number };
export type Training = { id: string; /** Sekunden */ start: number; name: string; sport: string; minutes: number; /** Gesamtverbrauch, den Ruheanteil zieht Tagwaage ab. */ kcal: number; /** Aus gemessenen Watt. */ power?: true };

export const loadLink = (): Link | null => { try { return JSON.parse(localStorage.getItem(PLACE) ?? "null") as Link | null; } catch { return null; } };
const save = (l: Link | null) => { if (l) localStorage.setItem(PLACE, JSON.stringify(l)); else localStorage.removeItem(PLACE); };

/** Die Kopplung ohne das, was nur dieses Gerät betrifft. Sie geht mit in den Abgleich, denn Tagwaage kennt nur einen Code. */
export const linkForCloud = () => { const l = loadLink(); return l && { code: l.code, since: l.since, walks: l.walks }; };
export const putLink = (l: Choice & { code: string } | undefined) => { const own = loadLink(); save(l ? { ...(own?.code === l.code ? own : {}), ...l } : null); };

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const digest = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
/** Aus dem Code entstehen getrennt die Adresse und der Schlüssel. Der Dienst sieht nur die Adresse. Jede Richtung hat ihre eigene. */
export const addressOf = async (code: string, way: "adresse" | "essen" = "adresse") => hex(await digest(`bruecke ${way} ${code}`));
const keyOf = async (code: string) => crypto.subtle.importKey("raw", await digest(`bruecke schluessel ${code}`), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function seal(code: string, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(code), new TextEncoder().encode(text)), out = new Uint8Array(12 + body.byteLength);
  out.set(iv); out.set(new Uint8Array(body), 12);
  return out;
}
export const open = async (code: string, data: ArrayBuffer) => new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, await keyOf(code), data.slice(12)));

type Choice = Pick<Link, "since" | "walks">;
const inTime = (days: Iterable<Day>, link: Choice, now: number) => [...days].flatMap((d) => [...d.workouts, ...d.small]).filter(({ workout: w }) => w.start >= Math.max(link.since, now - DAYS * 86400) && (link.walks || w.sport !== "walk"));
/** Was seit dem Koppeln nicht hinübergeht und warum, damit nichts still fehlt. */
export function leftOut(days: Iterable<Day>, link: Choice, now = Date.now() / 1000) {
  const list = inTime(days, link, now), long = list.filter((x) => x.stats.active >= 60);
  return { short: list.length - long.length, bare: long.filter((x) => x.stats.kcal === null).length };
}
export function trainingsOf(days: Iterable<Day>, link: Choice, now = Date.now() / 1000): Training[] {
  return inTime(days, link, now).filter(({ stats: s }) => s.kcal !== null && s.active >= 60)
    .map(({ workout: w, stats: s }) => ({ id: w.id, start: Math.round(w.start), name: nameOf(w), sport: w.sport, minutes: Math.round(s.active / 60), kcal: Math.round(s.kcal!), ...(s.ride?.kcal != null && !w.strap && { power: true as const }) }))
    .sort((a, b) => a.start - b.start).slice(-MOST);
}

/** Das Gewicht des letzten Jahres. Was darin fehlt, ist hier gelöscht. */
export const weightsOf = (w: Weights, today = dayKey(Date.now() / 1000)) => weightList(w).filter((x) => x.key > shiftDay(today, -365) && x.key <= today).map((x) => ({ date: x.key, kg: x.kg }));

let last: Promise<unknown> = Promise.resolve();
/** Schickt nur, wenn sich etwas geändert hat. Nacheinander, damit nie ein älteres Paket ein neueres ersetzt. */
export function send(days: Iterable<Day>, weights: Weights = {}): Promise<void> {
  const job = last.catch(() => {}).then(async () => {
    const link = loadLink();
    if (!link) return;
    const text = JSON.stringify({ v: 1, trainings: trainingsOf(days, link), weights: weightsOf(weights) }), print = hex(await digest(text));
    if (print === link.sent) return;
    const r = await fetch(BRIDGE + (await addressOf(link.code)), { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: await seal(link.code, text), keepalive: true, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`Zwischenspeicher antwortet mit ${r.status}`);
    const now = loadLink();
    if (now?.code === link.code) save({ ...now, sent: print, at: Date.now() / 1000 });
  });
  last = job;
  return job;
}

export async function connect(days: Iterable<Day>, weights: Weights = {}): Promise<Link> {
  const code = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, "-").replace(/\//g, "_");
  save({ code, since: dayStart(dayKey(Date.now() / 1000)), walks: false });
  try { await send(days, weights); } catch (e) { save(null); throw e; }
  return loadLink()!;
}
export const setWalks = (walks: boolean) => { const l = loadLink(); if (l) save({ ...l, walks }); return loadLink(); };
/** Löscht auch die Pakete beider Richtungen im Zwischenspeicher. */
export async function cut() {
  const link = loadLink();
  save(null);
  if (link) await last.catch(() => {}).then(async () => Promise.all((await Promise.all([addressOf(link.code), addressOf(link.code, "essen")])).map((id) => fetch(BRIDGE + id, { method: "DELETE", signal: AbortSignal.timeout(15_000) }))));
}
