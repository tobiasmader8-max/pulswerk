import { validFit, validRide } from "./ride";
import { renamed } from "./sports";
import type { Night } from "../strap/history";
import { twin, unite } from "./twins";
import { dayKey, Minutes, type Chunk, type Data, type Journal, type Profile, type Sample, type StrapZones, type Weights, type Workout, type StrengthSet } from "./model";
import { validWeights } from "./weight";
import { validProfile } from "./profile";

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

/** So viele Tage hält die App im Arbeitsspeicher, genug für ein halbes Jahr und das davor. Älteres bleibt gespeichert. */
const KEEP_DAYS = 370;
const JOURNAL = "journal", WEIGHTS = "gewicht";

export async function loadData(now = Date.now() / 1000): Promise<Data> {
  await writing;
  const since = now - KEEP_DAYS * 86400;
  const [chunks, nights, samples, workouts, journal, weights] = await Promise.all([
    read<Chunk>("minutes", IDBKeyRange.lowerBound(Math.floor(since / 86400))),
    read<{ day: string; night: Night }>("nights", IDBKeyRange.lowerBound(dayKey(since))),
    read<Sample>("samples"),
    read<Workout>("workouts"),
    getMeta<Journal>(JOURNAL),
    getMeta<Weights>(WEIGHTS),
  ]);
  return {
    minutes: new Minutes(new Map(chunks.map((c) => [c.day, c.stress ? c : { ...c, stress: new Uint8Array(1440) }]))),
    nights: nights.map((n) => n.night).sort((a, b) => a.end - b.end),
    samples: samples.filter((s) => s.time >= since),
    workouts: unite(workouts.map(renamed)).sort((a, b) => b.start - a.start),
    journal: journal ?? {},
    weights: weights ?? {},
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
  await change(["workouts", "meta"], (s) => { if (!known) s("workouts").put(w); else if (old) s("workouts").put({ ...old, after: w.after, strap: { ...old.strap, ...w.strap! } }); setCursor(s, cursor); });
}
export type StrapExtra = { zones?: StrapZones; vo2max?: number };
/** Trägt Zonen und VO₂max des Straps bei Aktivitäten nach, die ohne sie gespeichert wurden. */
export async function addStrapExtras(found: Map<string, StrapExtra>) {
  const list = (await read<Workout>("workouts")).flatMap((w) => {
    const x = found.get(w.id);
    if (!w.strap || !x || ((w.strap.zones || !x.zones) && (w.vo2max || !x.vo2max))) return [];
    const zones = w.strap.zones ?? x.zones, vo2max = w.vo2max ?? x.vo2max;
    return [{ ...w, ...(vo2max && { vo2max }), strap: { ...w.strap, ...(zones && { zones }) } }];
  });
  if (list.length) await change(["workouts"], (s) => list.forEach((w) => s("workouts").put(w)));
  return list.length;
}
const DELETED = "geloescht";
export const getDeleted = async () => (await getMeta<string[]>(DELETED)) ?? [];
export const getWorkoutIds = async () => (await read<Workout>("workouts")).map((w) => w.id);
/** Löscht auch die Fassung des Straps, sonst käme sie an derselben Stelle wieder zum Vorschein. */
export async function deleteWorkout(id: string) {
  const all = await read<Workout>("workouts"), gone = all.find((w) => w.id === id), strap = all.filter((w) => w.strap && (w.id === id || (gone && !gone.strap && twin(w, gone)))).map((w) => w.id), before = await getDeleted();
  await change(["workouts", "meta"], (s) => {
    for (const x of new Set([id, ...strap])) s("workouts").delete(x);
    // Der Abruf sieht die letzten Tage jedes Mal neu durch und darf Gelöschtes nicht zurückholen.
    if (strap.length) s("meta").put([...before, ...strap].slice(-200), DELETED);
  });
}

export const getMeta = async <T,>(key: string) => done((await database()).transaction("meta").objectStore("meta").get(key)) as Promise<T | undefined>;
export const setMeta = (key: string, value: unknown) => change(["meta"], (s) => (value === undefined ? s("meta").delete(key) : s("meta").put(value, key)));
export const getCursor = (type: number) => getMeta<number>(cursorKey(type));

/** Einträge schreiben sich nacheinander, sonst überschriebe bei schnellem Tippen einer den anderen. */
let writing: Promise<void> = Promise.resolve();
export function saveJournal(day: string, tags: string[] | null): Promise<void> {
  const job = writing.then(async () => {
    const all = { ...(await getMeta<Journal>(JOURNAL)) };
    if (tags) all[day] = tags; else delete all[day];
    await setMeta(JOURNAL, all);
  });
  writing = job.catch(() => {});
  return job;
}

/** Null löscht den Tag. Liefert alle Einträge danach. */
export function saveWeight(day: string, kg: number | null): Promise<Weights> {
  const job = writing.then(async () => {
    const all = { ...(await getMeta<Weights>(WEIGHTS)) };
    if (kg === null) delete all[day]; else all[day] = kg;
    await setMeta(WEIGHTS, all);
    return all;
  });
  writing = job.then(() => {}, () => {});
  return job;
}

/** Sicherung ohne die Schlüssel des Straps und des Coachs. */
export async function exportAll(profile?: Profile): Promise<string> {
  const [minutes, nights, samples, workouts, journal, weights] = await Promise.all([read<Chunk>("minutes"), read("nights"), read("samples"), read("workouts"), getMeta<Journal>(JOURNAL), getMeta<Weights>(WEIGHTS)]);
  const plain = minutes.map((c) => ({ day: c.day, hr: [...c.hr], steps: [...c.steps], seen: [...c.seen], temp: [...c.temp], stress: [...(c.stress ?? new Uint8Array(1440))] }));
  return JSON.stringify({ app: "pulswerk", version: 1, created: Math.floor(Date.now() / 1000), profile, minutes: plain, nights, samples, workouts, journal: journal ?? {}, weights: weights ?? {} });
}

const isTime = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;
type PlainChunk = { day: number } & Record<"hr" | "steps" | "seen" | "temp", number[]> & { stress?: number[] };
export type Backup = { created: number | null; profile: Profile | null; minutes: PlainChunk[]; nights: { day: string; night: Night }[]; samples: Sample[]; workouts: Workout[]; journal: Journal; weights: Weights };
/** Sätze und Anstrengung trägt die App nicht mehr ein, ältere Sicherungen enthalten sie noch. */
export const validSet = (s: unknown): s is StrengthSet => {
  const x = s as StrengthSet;
  return !!x && typeof x.exercise === "string" && typeof x.weight === "number" && x.weight >= 0 && x.weight <= 1000 && Number.isInteger(x.reps) && x.reps >= 1 && x.reps <= 100;
};
export const validEffort = (e: unknown): e is number => Number.isInteger(e) && (e as number) >= 1 && (e as number) <= 4;

/** Liest und prüft eine Sicherung, ohne etwas zu verändern. */
export function readBackup(text: string): Backup {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error("Die Datei ist keine Sicherung von Pulswerk."); }
  if (b?.app !== "pulswerk" || b.version !== 1 || ![b.minutes, b.nights, b.samples, b.workouts].every(Array.isArray)) throw new Error("Die Datei ist keine Sicherung von Pulswerk.");
  const ok = b.minutes.every((c: Chunk) => isTime(c?.day) && [c.hr, c.steps, c.seen, c.temp].every((a) => Array.isArray(a) && a.length === 1440) && (c.stress === undefined || (Array.isArray(c.stress) && (c.stress as unknown[]).length === 1440)))
    && b.nights.every((n: { day: string; night: Night }) => typeof n?.day === "string" && isTime(n.night?.start) && isTime(n.night?.end) && Array.isArray(n.night.stages))
    && b.samples.every((s: Sample) => typeof s?.kind === "string" && isTime(s.time) && typeof s.value === "number")
    && b.workouts.every((w: Workout) => typeof w?.id === "string" && isTime(w.start) && isTime(w.end) && [w.pauses, w.hr, w.track].every(Array.isArray) && (w.sets === undefined || (Array.isArray(w.sets) && w.sets.every(validSet))) && (w.effort === undefined || validEffort(w.effort)) && (w.ride === undefined || validRide(w.ride)) && (w.fit === undefined || validFit(w.fit)))
    && (b.journal === undefined || (b.journal !== null && typeof b.journal === "object" && Object.values(b.journal).every((v) => Array.isArray(v) && v.every((x) => typeof x === "string"))))
    && (b.weights === undefined || validWeights(b.weights));
  if (!ok) throw new Error("Die Sicherung ist beschädigt. Es wurde nichts übernommen.");
  return { created: isTime(b.created) ? b.created : null, profile: validProfile(b.profile) ? b.profile : null, minutes: b.minutes, nights: b.nights, samples: b.samples, workouts: b.workouts, journal: b.journal ?? {}, weights: b.weights ?? {} };
}

/** Was eine Sicherung hinzufügen würde. */
export async function compareBackup(b: Backup) {
  const [nights, workouts] = await Promise.all([read<{ day: string }>("nights"), read<Workout>("workouts")]), days = new Set(nights.map((n) => n.day)), ids = new Set(workouts.map((w) => w.id));
  return { nights: b.nights.filter((n) => !days.has(n.day)).length, workouts: b.workouts.filter((w) => !ids.has(w.id)).length };
}

/** Füllt Lücken aus der Sicherung. Was hier schon liegt, ist neuer oder von Hand geändert und bleibt. */
export async function importBackup(b: Backup) {
  await writing;
  const [chunks, nights, samples, workouts, saved, kept] = await Promise.all([read<Chunk>("minutes"), read<{ day: string }>("nights"), read<Sample>("samples"), read<Workout>("workouts"), getMeta<Journal>(JOURNAL), getMeta<Weights>(WEIGHTS)]);
  const here = new Map(chunks.map((c) => [c.day, c])), days = new Set(nights.map((n) => n.day)), ids = new Set(workouts.map((w) => w.id)), known = new Set(samples.map((s) => `${s.kind} ${s.time}`));
  await change(["minutes", "nights", "samples", "workouts", "meta"], (s) => {
    s("meta").put({ ...b.journal, ...saved }, JOURNAL);
    s("meta").put({ ...b.weights, ...kept }, WEIGHTS);
    for (const c of b.minutes) {
      const own = here.get(c.day), stress = c.stress ?? new Array<number>(1440).fill(0);
      // Puls, Schritte und Tragen gehören zu einer Messung, Temperatur und Stress kommen getrennt.
      const minute = (k: "hr" | "steps" | "seen") => c[k].map((v, i) => (own?.seen[i] ? own[k][i] : v));
      s("minutes").put({ day: c.day, hr: Uint8Array.from(minute("hr")), steps: Uint8Array.from(minute("steps")), seen: Uint8Array.from(minute("seen")), temp: Int16Array.from(c.temp.map((v, i) => own?.temp[i] || v)), stress: Uint8Array.from(stress.map((v, i) => own?.stress?.[i] || v)) });
    }
    for (const x of b.nights) if (!days.has(x.day)) s("nights").put(x);
    for (const x of b.samples) if (!known.has(`${x.kind} ${x.time}`)) s("samples").put(x);
    for (const x of b.workouts) if (!ids.has(x.id)) s("workouts").put(x);
  });
}
