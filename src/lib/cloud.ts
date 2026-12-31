import type { Night } from "../strap/history";
import { linkForCloud, putLink } from "./bridge";
import { change, clearMarks, getMeta, inTurn, markAll, OPEN, partOf, read, setMeta, writeSamples, type Marks } from "./db";
import type { Chunk, Journal, Sample, Weights, Workout } from "./model";
import { loadApp, saveApp, type AppSettings } from "./notices";
import { photoNow, putPhoto } from "./photo";
import { joinKnowledge, knowledge } from "./knowledge";
import { hasProfile, loadProfile, saveProfile, validProfile } from "./profile";
import { CLOUD_PLACE } from "./places";

/**
 * Abgleich aller Daten zwischen Geräten. Das Passwort entsteht auf dem Gerät und verlässt es nie, der Dienst sieht nur Verschlüsseltes.
 * Teile: `k` Kleines (Tagebuch, Gewicht, Profil, Ansicht), `w-…` Messwerte je Monat, `t-…` Aktivitäten je Monatsdrittel.
 */
export const CLOUD = "https://training-bruecke.netlify.app/v2/";
const STAND = "abgleich.stand", LETTERS = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** `base`: Fingerabdruck je Eintrag beim letzten Abgleich. Daran zeigt sich, welche Seite etwas geändert oder gelöscht hat. */
type Known = Record<string, { etag: string; base?: Record<string, number> }>;
type Items = Record<string, unknown>;
export type Cloud = { code: string; /** Letzter Abgleich in Sekunden. */ at?: number };

export const loadCloud = (): Cloud | null => { try { const c = JSON.parse(localStorage.getItem(CLOUD_PLACE) ?? "null") as Cloud | null; return c?.code ? c : null; } catch { return null; } };
const save = (c: Cloud | null) => { if (c) localStorage.setItem(CLOUD_PLACE, JSON.stringify(c)); else localStorage.removeItem(CLOUD_PLACE); };

/** 20 zufällige Zeichen ohne solche, die sich leicht verwechseln lassen. Rund 116 Bit, das lässt sich nicht durchprobieren. */
export function newPassword() {
  let out = "";
  while (out.length < 20) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < LETTERS.length * 4 && out.length < 20) out += LETTERS[b % LETTERS.length];
  return out;
}
/** Lesbar in Fünfergruppen. Eingaben gelten mit und ohne Trennstriche. */
export const grouped = (code: string) => code.match(/.{1,5}/g)!.join("-");
export const readPassword = (text: string) => { const t = text.replace(/[\s-]/g, ""); return t.length === 20 && [...t].every((c) => LETTERS.includes(c)) ? t : null; };

const enc = new TextEncoder(), dec = new TextDecoder(), digest = (t: string) => crypto.subtle.digest("SHA-256", enc.encode(t));
const spaceOf = async (code: string) => [...new Uint8Array(await digest(`abgleich adresse ${code}`))].map((x) => x.toString(16).padStart(2, "0")).join("");
const keyOf = async (code: string) => crypto.subtle.importKey("raw", await digest(`abgleich schluessel ${code}`), "AES-GCM", false, ["encrypt", "decrypt"]);
const through = async (data: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream) => new Response(new Blob([data]).stream().pipeThrough(by)).arrayBuffer();
/** Der Name des Teils gehört zur Prüfung, damit sich Teile nicht vertauschen lassen. */
async function seal(key: CryptoKey, part: string, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(part) }, key, await through(enc.encode(text), new CompressionStream("gzip"))), out = new Uint8Array(12 + body.byteLength);
  out.set(iv); out.set(new Uint8Array(body), 12);
  return out;
}
const unseal = async (key: CryptoKey, part: string, data: ArrayBuffer) => dec.decode(await through(new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12), additionalData: enc.encode(part) }, key, data.slice(12))), new DecompressionStream("gzip")));

/** Fingerabdruck eines Eintrags, 53 Bit. Nur zum Vergleichen. */
export function print(v: unknown) {
  const s = JSON.stringify(v);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
const prints = (items: Items) => Object.fromEntries(Object.entries(items).map(([id, v]) => [id, print(v)]));
/** Je Eintrag gewinnt, wer ihn seit dem letzten Abgleich geändert hat. Haben es beide, bleibt der eigene. Ohne gemeinsamen Stand gilt der aus dem Netz. Geändertes geht vor Gelöschtem. */
export function merge(own: Items, there: Items, base?: Record<string, number>): Items {
  const out: Items = {};
  for (const id of new Set([...Object.keys(own), ...Object.keys(there)])) {
    const mine = own[id], theirs = there[id], old = base?.[id];
    if (theirs === undefined) { if (old === undefined || print(mine) !== old) out[id] = mine; }
    else if (mine === undefined) { if (old === undefined || print(theirs) !== old) out[id] = theirs; }
    else out[id] = old === undefined || print(mine) === old ? theirs : mine;
  }
  return out;
}
const sorted = (items: Items): Items => Object.fromEntries(Object.entries(items).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

const pack = (a: Uint8Array | Int16Array) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); };
const unpack = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
type Field = "hr" | "steps" | "seen" | "temp" | "stress";
type Values = { v: 1; minutes: ({ day: number } & Record<Field, string>)[]; nights: { day: string; night: Night }[]; samples: Record<string, [times: number[], values: number[]]> };
type Listed = { v: 1; items: Items };

const monthRange = (part: string) => { const [, y, m] = part.split("-").map(Number); return [Date.UTC(y, m - 1, 1) / 1000, Date.UTC(y, m, 1) / 1000]; };
const KINDS: Sample["kind"][] = ["breath", "dayRhr", "hrv", "oxygen", "spo2", "strapHrv", "strapRhr", "strapScore", "vo2max"];
async function values(part: string) {
  const [from, to] = monthRange(part), month = part.slice(2);
  const [minutes, nights, ...samples] = await Promise.all([
    read<Chunk>("minutes", IDBKeyRange.bound(from / 86400, to / 86400, false, true)),
    read<{ day: string; night: Night }>("nights", IDBKeyRange.bound(month, `${month}-99`)),
    ...KINDS.map((k) => read<Sample>("samples", IDBKeyRange.bound([k, from], [k, to], false, true))),
  ]);
  return { minutes, nights, samples };
}
async function valuesText(part: string) {
  const { minutes, nights, samples } = await values(part);
  const out: Values = { v: 1, minutes: minutes.map((c) => ({ day: c.day, hr: pack(c.hr), steps: pack(c.steps), seen: pack(c.seen), temp: pack(c.temp), stress: pack(c.stress ?? new Uint8Array(1440)) })), nights: nights.map(({ day, night }) => ({ day, night })), samples: Object.fromEntries(KINDS.flatMap((k, i) => (samples[i].length ? [[k, [samples[i].map((s) => s.time), samples[i].map((s) => s.value)]]] : []))) };
  return JSON.stringify(out);
}
const inPart = (part: string) => (w: Workout) => partOf.workout(w.start) === part;
const trainings = async (part: string): Promise<Items> => Object.fromEntries((await read<Workout>("workouts")).filter(inPart(part)).map((w) => [w.id, w]));

/** Von den Einstellungen nur, was die Ansicht betrifft. Mitteilungen und Bildschirm gelten je Gerät. */
const VIEW = ["hidden", "board", "tiles", "countdown"] as const;
const DELETED = "geloescht";
async function small(): Promise<Items> {
  const [journal, weights, deleted] = await Promise.all([getMeta<Journal>("journal"), getMeta<Weights>("gewicht"), getMeta<string[]>(DELETED)]), app = loadApp(), link = linkForCloud(), photo = photoNow(), known = knowledge();
  return {
    ...Object.fromEntries(Object.entries(journal ?? {}).map(([d, v]) => [`tag ${d}`, v])), ...Object.fromEntries(Object.entries(weights ?? {}).map(([d, v]) => [`kg ${d}`, v])),
    ...(deleted?.length && { geloescht: deleted }), ...(hasProfile() && { profil: loadProfile() }), ansicht: Object.fromEntries(VIEW.map((k) => [k, app[k]])), ...(link && { tagwaage: link }), ...(photo && { bild: photo }), ...((known.facts.length || known.gone.length) && { wissen: known }),
  };
}
const listText = (items: Items) => JSON.stringify({ v: 1, items: sorted(items) } satisfies Listed);
const textOf = async (part: string) => (part === "k" ? listText(await small()) : part[0] === "w" ? valuesText(part) : listText(await trainings(part)));
function parse<T extends { v: 1 }>(text: string): T {
  const x = JSON.parse(text) as T;
  if (x?.v !== 1) throw new CloudError("Online liegt eine neuere Fassung. Lade Pulswerk neu.");
  return x;
}
/** Eine Meldung, die so angezeigt werden darf. */
export class CloudError extends Error {}

type Changed = { profile?: boolean; app?: boolean };
async function applySmall(text: string, base?: Record<string, number>): Promise<Changed> {
  const there = parse<Listed>(text).items;
  return inTurn(async () => {
    const own = await small(), next = merge(own, there, base), pick = <T,>(name: string) => Object.fromEntries(Object.entries(next).filter(([k]) => k.startsWith(`${name} `)).map(([k, v]) => [k.slice(name.length + 1), v])) as Record<string, T>;
    // Gelöschte Aktivitäten sammeln beide Seiten, sonst holte sie ein Abruf auf dem anderen Gerät zurück.
    const gone = [...new Set([...((there.geloescht as string[] | undefined) ?? []), ...((own.geloescht as string[] | undefined) ?? [])])].slice(-200);
    await change(["meta"], (s) => { s("meta").put(pick<string[]>("tag"), "journal"); s("meta").put(pick<number>("kg"), "gewicht"); if (gone.length) s("meta").put(gone, DELETED); });
    // Ab hier ohne Warten, damit nichts dazwischen etwas ändert.
    const out: Changed = {}, differs = (id: string) => next[id] !== own[id] && JSON.stringify(next[id]) !== JSON.stringify(own[id]);
    if (differs("profil") && validProfile(next.profil)) { saveProfile(next.profil); out.profile = true; }
    if (differs("ansicht") && next.ansicht) { saveApp({ ...loadApp(), ...(next.ansicht as Partial<AppSettings>) }); out.app = true; }
    if (differs("tagwaage")) putLink(next.tagwaage as Parameters<typeof putLink>[0]);
    // Ein Gerät mit älterer Fassung kennt das Gemerkte nicht. Fehlt es im Netz, bleibt darum das eigene.
    if (there.wissen) joinKnowledge(there.wissen);
    if (differs("bild")) putPhoto(next.bild as string | undefined);
    return out;
  });
}
/** `mine`: Seit dem letzten Abgleich kam hier etwas dazu, dann gilt bei Widersprüchen der eigene Wert. */
async function applyValues(part: string, text: string, mine: boolean) {
  const there = parse<Values>(text), own = await values(part), chunks = new Map(own.minutes.map((c) => [c.day, c])), nights = new Set(own.nights.map((n) => n.day)), known = new Map(own.samples.flat().map((s) => [`${s.kind} ${s.time}`, s.value]));
  const fresh = Object.entries(there.samples).flatMap(([kind, [times, list]]) => times.map((time, i) => ({ kind: kind as Sample["kind"], time, value: list[i] }))).filter((s) => { const v = known.get(`${s.kind} ${s.time}`); return v === undefined || (!mine && v !== s.value); });
  const joined = there.minutes.map((c): Chunk => {
    const o = chunks.get(c.day), hr = unpack(c.hr), steps = unpack(c.steps), seen = unpack(c.seen), stress = unpack(c.stress), temp = new Int16Array(unpack(c.temp).buffer);
    if (hr.length !== 1440 || steps.length !== 1440 || seen.length !== 1440 || stress.length !== 1440 || temp.length !== 1440) throw new Error(`Teil ${part} ist beschädigt`);
    if (o) for (let i = 0; i < 1440; i++) {
      // Puls, Schritte und Tragen gehören zu einer Messung.
      if (o.seen[i] && (mine || !seen[i])) { hr[i] = o.hr[i]; steps[i] = o.steps[i]; seen[i] = o.seen[i]; }
      if (o.temp[i] && (mine || !temp[i])) temp[i] = o.temp[i];
      if (o.stress?.[i] && (mine || !stress[i])) stress[i] = o.stress[i];
    }
    return { day: c.day, hr, steps, seen, temp, stress };
  });
  await change(["minutes", "nights", "samples", "meta"], (s) => {
    joined.forEach((c) => s("minutes").put(c));
    for (const { day, night } of there.nights) if (!mine || !nights.has(day)) s("nights").put({ day, night });
    if (fresh.length) writeSamples(s, fresh);
  });
}
async function applyTrainings(part: string, text: string, base?: Record<string, number>) {
  const own = await trainings(part), next = merge(own, parse<Listed>(text).items, base);
  await change(["workouts"], (s) => {
    for (const id of Object.keys(own)) if (!(id in next)) s("workouts").delete(id);
    for (const [id, w] of Object.entries(next)) if (w !== own[id]) s("workouts").put(w);
  });
}

/** Der Abruf vom Strap hält die Minuten im Arbeitsspeicher und schreibt sie im Ganzen. Er und das Übernehmen aus dem Netz laufen darum nie zugleich. */
let turn: Promise<unknown> = Promise.resolve();
export function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const p = turn.then(job, job);
  turn = p.catch(() => {});
  return p;
}

async function ask(path: string, method: string, body?: Uint8Array<ArrayBuffer>, stand?: string) {
  const r = await fetch(CLOUD + path, { method, body, cache: "no-store", headers: { ...(body && { "Content-Type": "application/octet-stream" }), ...(stand && { "X-Stand": stand }) }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok && ![404, 412].includes(r.status)) throw r.status === 413 ? new CloudError("Ein Teil deiner Daten ist zu groß für den Speicher.") : new Error(`Speicher antwortet mit ${r.status}`);
  return r;
}
/** Höchstens vier Anfragen zugleich. */
async function each<T>(list: T[], job: (x: T) => Promise<void>) {
  const left = [...list];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let x = left.shift(); x !== undefined; x = left.shift()) await job(x); }));
}

export type Applied = (changed: Changed) => Promise<void> | void;
/** Der Bereich im Netz ist weg, ein anderes Gerät hat ihn gelöscht. */
export class Gone extends CloudError {}
async function round(code: string, applied: Applied): Promise<boolean> {
  const space = await spaceOf(code), key = await keyOf(code), still = () => loadCloud()?.code === code, known = { ...(await getMeta<Known>(STAND)) };
  const there = (await (await ask(space, "GET")).json()) as Record<string, string>;
  const fetched: { part: string; text: string; etag: string }[] = [];
  const get = async (part: string) => {
    const r = await ask(`${space}/${part}`, "GET");
    if (r.status === 404) return false;
    fetched.push({ part, text: await unseal(key, part, await r.arrayBuffer()), etag: r.headers.get("x-stand") ?? "" });
    return true;
  };
  // Die Liste kann kurz nachhängen. Ob es den Bereich wirklich nicht mehr gibt, sagt erst die Anfrage nach dem festen Teil.
  if (!there.k && known.k && !(await get("k"))) throw new Gone("Die Online-Daten wurden auf einem anderen Gerät gelöscht. Der Abgleich ist jetzt aus, hier ist noch alles da.");
  await each(Object.keys(there).filter((p) => there[p] !== known[p]?.etag), async (p) => void (await get(p)));
  if (!still()) return true;
  if (fetched.length) await exclusive(async () => {
    const open = { ...(await getMeta<Marks>(OPEN)) }, changed: Changed = {};
    for (const { part, text, etag } of fetched) {
      const base = known[part]?.base, stamp = open[part];
      if (part === "k") Object.assign(changed, await applySmall(text, base)); else if (part[0] === "w") await applyValues(part, text, !!stamp && !!known[part]); else await applyTrainings(part, text, base);
      known[part] = { etag, ...(part[0] !== "w" && { base: prints(parse<Listed>(text).items) }) };
      await setMeta(STAND, known);
      if (part !== "k") { if ((await textOf(part)) === text) await clearMarks({ [part]: stamp }); else if (!stamp) await markAll([part]); }
    }
    await applied(changed);
  });
  // Das Kleine zuerst: Ohne dieses Teil nimmt der Dienst keine anderen an.
  const own = prints(await small()), base = known.k?.base ?? {}, moved = !known.k || Object.keys(own).length !== Object.keys(base).length || Object.entries(own).some(([id, h]) => base[id] !== h);
  const marks = { ...(await getMeta<Marks>(OPEN)) };
  let clash = false;
  const put = async (part: string) => {
    const text = await textOf(part);
    if (!still()) return;
    const r = await ask(`${space}/${part}`, "PUT", await seal(key, part, text), known[part]?.etag ?? "neu");
    if (!r.ok) { clash = true; return; }
    known[part] = { etag: r.headers.get("x-stand") ?? "", ...(part[0] !== "w" && { base: prints(parse<Listed>(text).items) }) };
    if (still()) { await setMeta(STAND, known); await clearMarks({ [part]: marks[part] }); }
  };
  if (moved) await put("k");
  if (!clash) await each(Object.keys(marks), put);
  return !clash;
}

let running: Promise<void> | null = null, again = false;
/** Gleicht ab, wenn es eingeschaltet ist. Kommt währenddessen ein weiterer Wunsch, folgt danach noch eine Runde. */
export function syncCloud(applied: Applied): Promise<void> {
  if (running) { again = true; return running; }
  const job = async () => {
    do {
      again = false;
      const cloud = loadCloud();
      if (!cloud) return;
      try {
        let ok = false;
        for (let i = 0; i < 4 && !ok; i++) ok = await round(cloud.code, applied);
        if (!ok) throw new Error("Ein anderes Gerät schreibt gerade");
      } catch (e) {
        // Inzwischen hier ausgeschaltet, dann ist es kein Fehler.
        if (loadCloud()?.code !== cloud.code) return;
        if (e instanceof Gone) await forget();
        throw e;
      }
      if (loadCloud()?.code === cloud.code) save({ ...cloud, at: Date.now() / 1000 });
    } while (again);
  };
  return (running = job().finally(() => { running = null; }));
}
const forget = async () => { save(null); await change(["meta"], (s) => { s("meta").delete(STAND); s("meta").delete(OPEN); }); };
/** Ohne `password` entsteht ein neues, sonst verbindet sich das Gerät mit den Daten dazu. */
export async function joinCloud(password: string | null, applied: Applied) {
  const code = password ?? newPassword();
  await running?.catch(() => {});
  if (password && (await ask(`${await spaceOf(code)}/k`, "GET")).status === 404) throw new CloudError("Zu diesem Passwort liegt nichts im Speicher. Prüfe jedes Zeichen, auch Groß und Klein.");
  await forget();
  save({ code });
  // Bleibt auch bei einem Abbruch an, beim nächsten Öffnen geht es dort weiter.
  await markAll();
  await syncCloud(applied);
}
/** Schaltet den Abgleich hier aus. Mit `wipe` verschwinden auch die Daten im Netz. */
export async function leaveCloud(wipe: boolean) {
  const cloud = loadCloud();
  // Erst aus, dann den laufenden Abgleich abwarten: So legt er nach dem Löschen nichts mehr ab.
  save(null);
  await running?.catch(() => {});
  if (cloud && wipe) try { await ask(await spaceOf(cloud.code), "DELETE"); } catch (e) { save(cloud); throw e; }
  await forget();
}
