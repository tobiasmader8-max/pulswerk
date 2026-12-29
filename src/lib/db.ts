import { renamed } from "./sports";
import type { Night } from "../strap/history";
import { twin, unite } from "./twins";
import { validSet } from "./muscles";
import { dayKey, Minutes, type Chunk, type Data, type Journal, type Sample, type Workout } from "./model";

/** Alles bleibt in der Datenbank dieses Browsers. */
const NAME = "pulswerk";
type Store = "minutes" | "nights" | "samples" | "workouts" | "meta";

const done = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let opened: Promise<IDBDatabase> | null = null;
function database() {
  opened ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore("minutes", { keyPath: "day" });
      db.createObjectStore("nights", { keyPath: "day" });
      db.createObjectStore("samples", { keyPath: ["kind", "time"] });
      db.createObjectStore("workouts", { keyPath: "id" });
      db.createObjectStore("meta");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }).catch((e) => { opened = null; throw e; });
  return opened;
}

/** Schreibt alles zusammen oder gar nichts. */
async function change(stores: Store[], job: (store: (s: Store) => IDBObjectStore) => void) {
  const t = (await database()).transaction(stores, "readwrite");
  const finished = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error ?? new Error("Speichern abgebrochen")); });
  job((s) => t.objectStore(s));
  await finished;
}
const read = async <T,>(store: Store, query?: IDBKeyRange) => done((await database()).transaction(store).objectStore(store).getAll(query)) as Promise<T[]>;

/** So viele Tage hält die App im Arbeitsspeicher. Älteres bleibt gespeichert. */
const KEEP_DAYS = 120;
const JOURNAL = "journal";

export async function loadData(now = Date.now() / 1000): Promise<Data> {
  const since = now - KEEP_DAYS * 86400;
  const [chunks, nights, samples, workouts, journal] = await Promise.all([
    read<Chunk>("minutes", IDBKeyRange.lowerBound(Math.floor(since / 86400))),
    read<{ day: string; night: Night }>("nights", IDBKeyRange.lowerBound(dayKey(since))),
    read<Sample>("samples"),
    read<Workout>("workouts"),
    getMeta<Journal>(JOURNAL),
  ]);
  return {
    minutes: new Minutes(new Map(chunks.map((c) => [c.day, c.stress ? c : { ...c, stress: new Uint8Array(1440) }]))),
    nights: nights.map((n) => n.night).sort((a, b) => a.end - b.end),
    samples: samples.filter((s) => s.time >= since),
    workouts: unite(workouts.map(renamed)).sort((a, b) => b.start - a.start),
    journal: journal ?? {},
  };
}

type Cursor = [type: number, time: number];
const cursorKey = (type: number) => `cursor.${type}`;
const setCursor = (store: (s: Store) => IDBObjectStore, [type, time]: Cursor) => store("meta").put(time, cursorKey(type));

/** Die Marke, ab wo weitergelesen wird, wird nur zusammen mit den Daten geschrieben. */
export const saveMinutes = (m: Minutes, cursor: Cursor) => change(["minutes", "meta"], (s) => {
  for (const day of m.changed) s("minutes").put(m.chunks.get(day)!);
  setCursor(s, cursor);
}).then(() => m.changed.clear());
export const saveSamples = (list: Sample[], cursor: Cursor) => change(["samples", "meta"], (s) => { list.forEach((x) => s("samples").put(x)); setCursor(s, cursor); });
export const saveNights = (list: Night[], cursor: Cursor) => change(["nights", "meta"], (s) => {
  list.forEach((night) => s("nights").put({ day: dayKey(night.end), night }));
  setCursor(s, cursor);
});
export const saveWorkout = (w: Workout) => change(["workouts"], (s) => s("workouts").put(w));
/** `known`: war schon einmal da. Dann wird nur der Puls danach ergänzt, damit Änderungen bleiben und Gelöschtes gelöscht bleibt. */
export async function saveStrapWorkout(w: Workout, cursor: Cursor, known = false) {
  const old = known ? (await read<Workout>("workouts")).find((x) => x.id === w.id) : undefined;
  await change(["workouts", "meta"], (s) => { if (!known) s("workouts").put(w); else if (old) s("workouts").put({ ...old, after: w.after }); setCursor(s, cursor); });
}
/** Löscht auch die Fassung des Straps, sonst käme sie an derselben Stelle wieder zum Vorschein. */
export async function deleteWorkout(id: string) {
  const all = await read<Workout>("workouts"), gone = all.find((w) => w.id === id);
  await change(["workouts"], (s) => {
    s("workouts").delete(id);
    if (gone && !gone.strap) for (const w of all) if (w.strap && twin(w, gone)) s("workouts").delete(w.id);
  });
}

export const getMeta = async <T,>(key: string) => done((await database()).transaction("meta").objectStore("meta").get(key)) as Promise<T | undefined>;
export const setMeta = (key: string, value: unknown) => change(["meta"], (s) => (value === undefined ? s("meta").delete(key) : s("meta").put(value, key)));
export const getCursor = (type: number) => getMeta<number>(cursorKey(type));

export async function saveJournal(day: string, tags: string[] | null) {
  const all = { ...(await getMeta<Journal>(JOURNAL)) };
  if (tags) all[day] = tags; else delete all[day];
  await setMeta(JOURNAL, all);
}

/** Sicherung ohne Schlüssel. */
export async function exportAll(): Promise<string> {
  const [minutes, nights, samples, workouts, journal] = await Promise.all([read<Chunk>("minutes"), read("nights"), read("samples"), read("workouts"), getMeta<Journal>(JOURNAL)]);
  const plain = minutes.map((c) => ({ day: c.day, hr: [...c.hr], steps: [...c.steps], seen: [...c.seen], temp: [...c.temp], stress: [...(c.stress ?? new Uint8Array(1440))] }));
  return JSON.stringify({ app: "pulswerk", version: 1, minutes: plain, nights, samples, workouts, journal: journal ?? {} });
}

const isTime = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;
export async function importAll(text: string) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error("Die Datei ist keine Sicherung von Pulswerk."); }
  if (b?.app !== "pulswerk" || b.version !== 1 || ![b.minutes, b.nights, b.samples, b.workouts].every(Array.isArray)) throw new Error("Die Datei ist keine Sicherung von Pulswerk.");
  const ok = b.minutes.every((c: Chunk) => isTime(c?.day) && [c.hr, c.steps, c.seen, c.temp].every((a) => Array.isArray(a) && a.length === 1440) && (c.stress === undefined || (Array.isArray(c.stress) && (c.stress as unknown[]).length === 1440)))
    && b.nights.every((n: { day: string; night: Night }) => typeof n?.day === "string" && isTime(n.night?.start) && isTime(n.night?.end) && Array.isArray(n.night.stages))
    && b.samples.every((s: Sample) => typeof s?.kind === "string" && isTime(s.time) && typeof s.value === "number")
    && b.workouts.every((w: Workout) => typeof w?.id === "string" && isTime(w.start) && isTime(w.end) && [w.pauses, w.hr, w.track].every(Array.isArray) && (w.sets === undefined || (Array.isArray(w.sets) && w.sets.every(validSet))))
    && (b.journal === undefined || (b.journal !== null && typeof b.journal === "object" && Object.values(b.journal).every((v) => Array.isArray(v) && v.every((x) => typeof x === "string"))));
  if (!ok) throw new Error("Die Sicherung ist beschädigt. Es wurde nichts übernommen.");
  const journal = { ...b.journal, ...(await getMeta<Journal>(JOURNAL)) };
  await change(["minutes", "nights", "samples", "workouts", "meta"], (s) => {
    s("meta").put(journal, JOURNAL);
    for (const c of b.minutes) s("minutes").put({ day: c.day, hr: Uint8Array.from(c.hr), steps: Uint8Array.from(c.steps), seen: Uint8Array.from(c.seen), temp: Int16Array.from(c.temp), stress: Uint8Array.from(c.stress ?? new Uint8Array(1440)) });
    for (const x of b.nights) s("nights").put(x);
    for (const x of b.samples) s("samples").put(x);
    for (const x of b.workouts) s("workouts").put(x);
  });
}
