import { validFit, validRide } from "./ride";
import { renamed } from "./sports";
import type { Night } from "../strap/history";
import { join, twin, unite } from "./twins";
import { joinKnowledge, knowledge, readKnowledge, type Knowledge } from "./knowledge";
import { dayKey, Minutes, type Chunk, type Data, type Journal, type Profile, type Sample, type StrapZones, type Weights, type Workout, type StrengthSet } from "./model";
import { validWeights } from "./weight";
import { validProfile } from "./profile";
import { CLOUD_PLACE } from "./places";

/** Alles liegt in der Datenbank dieses Browsers. Der Abgleich in `cloud.ts` hält sie auf mehreren Geräten gleich. */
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
    r.onsuccess = () => {
      const db = r.result;
      db.onclose = () => { opened = null; };
      ok(db);
    };
    r.onerror = () => no(r.error);
  }).catch((e) => { opened = null; throw e; });
  return opened;
}

/** iOS kappt die Verbindung zur Datenbank, während die App im Hintergrund liegt. Die alte bleibt dann für immer tot, eine neue geht sofort. */
const LOST = ["InvalidStateError", "UnknownError", "AbortError"];
class Aborted extends Error { override name = "AbortError"; }
async function withDb<T>(job: (db: IDBDatabase) => Promise<T>): Promise<T> {
  for (const pause of [0, 400, null]) {
    const mine = database();
    try { return await job(await mine); } catch (e) {
      if (pause === null || !LOST.includes((e as Error | null)?.name ?? "")) throw e;
      // Gleichzeitige Zugriffe scheitern gemeinsam, nur der erste wirft die Verbindung weg.
      if (opened === mine) { opened = null; void mine.then((db) => db.close(), () => {}); }
      if (pause) await new Promise((r) => setTimeout(r, pause));
    }
  }
  throw new Aborted("Speicher nicht erreichbar");
}

/** Schreibt alles zusammen oder gar nichts. Reißt die Verbindung ab, läuft `job` noch einmal. */
export async function change(stores: Store[], job: (store: (s: Store) => IDBObjectStore) => void) {
  await withDb(async (db) => {
    const t = db.transaction(stores, "readwrite");
    const finished = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error ?? new Aborted("Speichern abgebrochen")); });
    job((s) => t.objectStore(s));
    await finished;
  });
}
export const read = async <T,>(store: Store, query?: IDBKeyRange) => withDb((db) => done(db.transaction(store).objectStore(store).getAll(query)) as Promise<T[]>);

/** Teile, in denen sich seit dem letzten Abgleich etwas geändert hat, mit einer Marke je Änderung. */
export type Marks = Record<string, number>;
export const OPEN = "abgleich.offen";
const month = (t: number) => new Date(t * 1000).toISOString().slice(0, 7), third = (t: number) => Math.min(3, Math.ceil(new Date(t * 1000).getUTCDate() / 10));
/** Zu welchem Teil ein Eintrag gehört. Nächte zählen zu ihrem Tag, alles andere zum Monat in UTC. */
export const partOf = { chunk: (day: number) => `w-${month(day * 86400)}`, sample: (t: number) => `w-${month(t)}`, night: (day: string) => `w-${day.slice(0, 7)}`, workout: (start: number) => `t-${month(start)}-${third(start)}` };
const cloudOn = () => { try { return localStorage.getItem(CLOUD_PLACE) !== null; } catch { return false; } };
/** Merkt Geändertes im selben Schreibvorgang vor. Ohne Abgleich passiert nichts. */
function mark(s: (x: Store) => IDBObjectStore, parts: Iterable<string>) {
  const list = new Set(parts);
  if (!list.size || !cloudOn()) return;
  const r = s("meta").get(OPEN) as IDBRequest<Marks | undefined>;
  r.onsuccess = () => { const all = { ...r.result }; for (const p of list) all[p] = Math.random(); s("meta").put(all, OPEN); };
}
/** Ohne Angabe alles, was hier gespeichert ist. */
export async function markAll(parts?: string[]) {
  const keys = async (store: Store) => withDb((db) => done(db.transaction(store).objectStore(store).getAllKeys()));
  const list: string[] = parts ?? (await Promise.all([keys("minutes"), keys("nights"), keys("samples"), read<Workout>("workouts")]).then(([m, n, x, w]) => [...m.map((d: IDBValidKey) => partOf.chunk(d as number)), ...n.map((d) => partOf.night(d as string)), ...x.map((k) => partOf.sample((k as [string, number])[1])), ...w.map((o) => partOf.workout(o.start))]));
  await change(["meta"], (s) => mark(s, list));
}
/** Nur Marken, die sich seither nicht geändert haben. */
export const clearMarks = (seen: Record<string, number | undefined>) => change(["meta"], (s) => {
  const r = s("meta").get(OPEN) as IDBRequest<Marks | undefined>;
  r.onsuccess = () => { if (r.result) s("meta").put(Object.fromEntries(Object.entries(r.result).filter(([p, v]) => seen[p] !== v)), OPEN); };
});

/** So viele Tage hält die App im Arbeitsspeicher, genug für ein halbes Jahr und das davor. Älteres bleibt gespeichert. */
const KEEP_DAYS = 370;
const JOURNAL = "journal", WEIGHTS = "gewicht";

/**
 * Einzelwerte, dicht gepackt: Zehntausende einzelne Einträge zu lesen dauert beim Öffnen mit Abstand am längsten.
 * Das ist nur eine Abschrift. Es gelten immer die Einträge selbst. Passt die Anzahl nicht oder ändert sich etwas darin, wird sie neu angelegt.
 */
type Packed = { from: number; until: number; kinds: { kind: Sample["kind"]; times: Float64Array; values: Float64Array }[] };
const PACK = "messwerte.dicht", PACK_LAG = 3 * 86400, PACK_LEAST = 2000;
const KINDS: Sample["kind"][] = ["breath", "dayRhr", "hrv", "oxygen", "spo2", "strapHrv", "strapRhr", "strapScore", "vo2max"];
/** Ändert sich in diesem Fenster etwas, während die Abschrift entsteht, wird sie nicht gespeichert. */
let sampleEdits = 0;
function unpack({ kinds }: Packed, since: number, fresh: Sample[][]): Sample[] {
  const out: Sample[] = [];
  KINDS.forEach((kind, k) => {
    const p = kinds.find((x) => x.kind === kind);
    if (p) for (let i = 0; i < p.times.length; i++) if (p.times[i] >= since) out.push({ kind, time: p.times[i], value: p.values[i] });
    for (const s of fresh[k]) if (s.time >= since) out.push(s);
  });
  return out;
}
const loadSamples = (since: number, now: number) => withDb(async (db): Promise<Sample[]> => {
  const t = db.transaction(["samples", "meta"]), store = t.objectStore("samples"), pack = await done(t.objectStore("meta").get(PACK) as IDBRequest<Packed | undefined>);
  if (pack && pack.from <= since) {
    const [counts, fresh] = await Promise.all([
      Promise.all(KINDS.map((k) => done(store.count(IDBKeyRange.bound([k, pack.from], [k, pack.until]))))),
      Promise.all(KINDS.map((k) => done(store.getAll(IDBKeyRange.bound([k, pack.until], [k, Infinity], true)) as IDBRequest<Sample[]>))),
    ]);
    if (counts.every((n, i) => n === (pack.kinds.find((x) => x.kind === KINDS[i])?.times.length ?? 0))) {
      if (now - pack.until > 14 * 86400) repack(since, now);
      return unpack(pack, since, fresh);
    }
  }
  const all = (await Promise.all(KINDS.map((k) => done(store.getAll(IDBKeyRange.bound([k, since], [k, Infinity])) as IDBRequest<Sample[]>)))).flat();
  if (all.length >= PACK_LEAST) repack(since, now);
  return all;
});
let packing: ReturnType<typeof setTimeout> | undefined;
/** Erst wenn die Seite steht. Misslingt es, wird beim nächsten Mal wieder einzeln gelesen. */
function repack(since: number, now: number) {
  clearTimeout(packing);
  packing = setTimeout(() => void (async () => {
    const until = now - PACK_LAG, before = sampleEdits, store = (await database()).transaction("samples").objectStore("samples");
    const lists = await Promise.all(KINDS.map((k) => done(store.getAll(IDBKeyRange.bound([k, since], [k, until])) as IDBRequest<Sample[]>)));
    if (before !== sampleEdits) return;
    await setMeta(PACK, { from: since, until, kinds: KINDS.map((kind, i) => ({ kind, times: Float64Array.from(lists[i], (s) => s.time), values: Float64Array.from(lists[i], (s) => s.value) })) } satisfies Packed);
  })().catch(() => {}), 4000);
}
/** Neue Werte liegen hinter der Abschrift. Kommt etwas davor dazu, gilt sie nicht mehr. */
export function writeSamples(s: (x: Store) => IDBObjectStore, list: Sample[]) {
  sampleEdits++;
  const first = list.reduce((n, x) => Math.min(n, x.time), Infinity), meta = s("meta"), r = meta.get(PACK) as IDBRequest<Packed | undefined>;
  r.onsuccess = () => { if (r.result && first <= r.result.until) meta.delete(PACK); };
  list.forEach((x) => s("samples").put(x));
}

export async function loadData(now = Date.now() / 1000): Promise<Data> {
  await writing;
  const since = now - KEEP_DAYS * 86400;
  const [chunks, nights, samples, workouts, journal, weights] = await Promise.all([
    read<Chunk>("minutes", IDBKeyRange.lowerBound(Math.floor(since / 86400))),
    read<{ day: string; night: Night }>("nights", IDBKeyRange.lowerBound(dayKey(since))),
    loadSamples(since, now),
    read<Workout>("workouts"),
    getMeta<Journal>(JOURNAL),
    getMeta<Weights>(WEIGHTS),
  ]);
  return {
    minutes: new Minutes(new Map(chunks.map((c) => [c.day, c.stress ? c : { ...c, stress: new Uint8Array(1440) }]))),
    nights: nights.map((n) => n.night).sort((a, b) => a.end - b.end),
    samples,
    workouts: join(unite(workouts.map(renamed))).sort((a, b) => b.start - a.start),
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
  mark(s, [...m.changed].map(partOf.chunk));
  setCursor(s, cursor);
}).then(() => m.changed.clear());
export const saveSamples = (list: Sample[], cursor: Cursor) => change(["samples", "meta"], (s) => { writeSamples(s, list); mark(s, list.map((x) => partOf.sample(x.time))); setCursor(s, cursor); });
export const saveNights = (list: Night[], cursor: Cursor) => change(["nights", "meta"], (s) => {
  list.forEach((night) => s("nights").put({ day: dayKey(night.end), night }));
  mark(s, list.map((night) => partOf.night(dayKey(night.end))));
  setCursor(s, cursor);
});
export async function saveWorkout(w: Workout) {
  // Eine verbundene Aktivität ersetzt beim Speichern ihre Stücke. Der Abruf darf sie nicht zurückholen.
  const others = (w.parts ?? []).filter((id) => id !== w.id), pieces = others.length ? (await read<Workout>("workouts")).filter((x) => others.includes(x.id)) : [], before = pieces.length ? await getDeleted() : [];
  await change(["workouts", "meta"], (s) => {
    const r = s("workouts").get(w.id) as IDBRequest<Workout | undefined>;
    // Mit einem neuen Beginn kann sie in einen anderen Teil wandern.
    r.onsuccess = () => { s("workouts").put(w); mark(s, [w, ...pieces, ...(r.result ? [r.result] : [])].map((x) => partOf.workout(x.start))); };
    for (const x of pieces) s("workouts").delete(x.id);
    if (pieces.length) s("meta").put([...before, ...pieces.map((x) => x.id)].slice(-200), DELETED);
  });
}
/** `known`: war schon einmal da. Dann wird nur der Puls danach ergänzt, damit Änderungen bleiben und Gelöschtes gelöscht bleibt. */
export async function saveStrapWorkout(w: Workout, cursor: Cursor, known = false) {
  const old = known ? (await read<Workout>("workouts")).find((x) => x.id === w.id) : undefined;
  await change(["workouts", "meta"], (s) => { if (!known) s("workouts").put(w); else if (old && !old.parts) s("workouts").put({ ...old, after: w.after, strap: { ...old.strap, ...w.strap! } }); if (!known || old) mark(s, [partOf.workout((old ?? w).start)]); setCursor(s, cursor); });
}
export type StrapExtra = { zones?: StrapZones; vo2max?: number };
/** Trägt Zonen und VO₂max des Straps bei Aktivitäten nach, die ohne sie gespeichert wurden. */
export async function addStrapExtras(found: Map<string, StrapExtra>) {
  const list = (await read<Workout>("workouts")).flatMap((w) => {
    const x = found.get(w.id);
    if (!w.strap || w.parts || !x || ((w.strap.zones || !x.zones) && (w.vo2max || !x.vo2max))) return [];
    const zones = w.strap.zones ?? x.zones, vo2max = w.vo2max ?? x.vo2max;
    return [{ ...w, ...(vo2max && { vo2max }), strap: { ...w.strap, ...(zones && { zones }) } }];
  });
  if (list.length) await change(["workouts", "meta"], (s) => { list.forEach((w) => s("workouts").put(w)); mark(s, list.map((w) => partOf.workout(w.start))); });
  return list.length;
}
const DELETED = "geloescht";
export const getDeleted = async () => (await getMeta<string[]>(DELETED)) ?? [];
export const getNights = () => read<{ day: string; night: Night }>("nights");
export const getWorkoutIds = async () => (await read<Workout>("workouts")).map((w) => w.id);
/** Löscht auch die Fassung des Straps, sonst käme sie an derselben Stelle wieder zum Vorschein. */
export async function deleteWorkout(id: string, /** Bei verbundenen Aktivitäten die Kennungen aller Stücke. */ parts: string[] = []) {
  const all = await read<Workout>("workouts"), gone = all.find((w) => w.id === id), strap = all.filter((w) => w.strap && (w.id === id || parts.includes(w.id) || (gone && !gone.strap && twin(w, gone)))).map((w) => w.id), before = await getDeleted();
  await change(["workouts", "meta"], (s) => {
    for (const x of new Set([id, ...strap])) s("workouts").delete(x);
    mark(s, all.filter((w) => w.id === id || strap.includes(w.id)).map((w) => partOf.workout(w.start)));
    // Der Abruf sieht die letzten Tage jedes Mal neu durch und darf Gelöschtes nicht zurückholen.
    if (strap.length) s("meta").put([...before, ...strap].slice(-200), DELETED);
  });
}

export const getMeta = async <T,>(key: string) => withDb((db) => done(db.transaction("meta").objectStore("meta").get(key)) as Promise<T | undefined>);
export const setMeta = (key: string, value: unknown) => change(["meta"], (s) => (value === undefined ? s("meta").delete(key) : s("meta").put(value, key)));
export const getCursor = (type: number) => getMeta<number>(cursorKey(type));

/** Einträge schreiben sich nacheinander, sonst überschriebe bei schnellem Tippen einer den anderen. */
let writing: Promise<void> = Promise.resolve();
export function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const p = writing.then(job);
  writing = p.then(() => {}, () => {});
  return p;
}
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
  return JSON.stringify({ app: "pulswerk", version: 1, created: Math.floor(Date.now() / 1000), profile, minutes: plain, nights, samples, workouts, journal: journal ?? {}, weights: weights ?? {}, wissen: knowledge() });
}

const isTime = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;
type PlainChunk = { day: number } & Record<"hr" | "steps" | "seen" | "temp", number[]> & { stress?: number[] };
export type Backup = { created: number | null; profile: Profile | null; minutes: PlainChunk[]; nights: { day: string; night: Night }[]; samples: Sample[]; workouts: Workout[]; journal: Journal; weights: Weights; knowledge?: Knowledge };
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
  return { created: isTime(b.created) ? b.created : null, profile: validProfile(b.profile) ? b.profile : null, minutes: b.minutes, nights: b.nights, samples: b.samples, workouts: b.workouts, journal: b.journal ?? {}, weights: b.weights ?? {}, ...(b.wissen && { knowledge: readKnowledge(b.wissen) }) };
}

/** Was eine Sicherung hinzufügen würde. */
export async function compareBackup(b: Backup) {
  const [nights, workouts] = await Promise.all([read<{ day: string }>("nights"), read<Workout>("workouts")]), days = new Set(nights.map((n) => n.day)), ids = new Set(workouts.map((w) => w.id));
  return { nights: b.nights.filter((n) => !days.has(n.day)).length, workouts: b.workouts.filter((w) => !ids.has(w.id)).length };
}

/** Füllt Lücken aus der Sicherung. Was hier schon liegt, ist neuer oder von Hand geändert und bleibt. */
export async function importBackup(b: Backup) {
  // Was hier gelöscht wurde, bleibt es. Umgekehrt löscht eine alte Sicherung nichts.
  if (b.knowledge) joinKnowledge({ facts: b.knowledge.facts });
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
    writeSamples(s, b.samples.filter((x) => !known.has(`${x.kind} ${x.time}`)));
    for (const x of b.workouts) if (!ids.has(x.id)) s("workouts").put(x);
    mark(s, [...b.minutes.map((c) => partOf.chunk(c.day)), ...b.nights.map((n) => partOf.night(n.day)), ...b.samples.map((x) => partOf.sample(x.time)), ...b.workouts.map((w) => partOf.workout(w.start))]);
  });
}
