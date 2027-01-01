import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { getMeta, loadData, saveJournal, setMeta } from "../lib/db";

/** So verhält sich eine Verbindung, die iOS im Hintergrund gekappt hat: Jeder weitere Zugriff scheitert, für immer. */
const real = IDBDatabase.prototype.transaction, dead = new WeakSet<IDBDatabase>();
const seen: IDBDatabase[] = [];
let opens = 0, full = false;
const open = indexedDB.open.bind(indexedDB);
vi.spyOn(indexedDB, "open").mockImplementation((...a) => { opens++; return open(...a); });
IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: Parameters<typeof real>) {
  seen.push(this);
  if (full) throw new DOMException("voll", "QuotaExceededError");
  if (dead.has(this)) throw new DOMException("The database connection is closing.", "InvalidStateError");
  return real.apply(this, a);
};
afterEach(() => { full = false; });

it("öffnet den Speicher neu, wenn iOS die Verbindung gekappt hat", async () => {
  await setMeta("x", 1);
  expect(opens).toBe(1);
  dead.add(seen.at(-1)!);
  await setMeta("x", 2);
  expect([await getMeta("x"), opens]).toEqual([2, 2]);
  dead.add(seen.at(-1)!);
  // Beim Laden greifen viele zugleich zu. Es entsteht trotzdem nur eine neue Verbindung.
  const [data] = await Promise.all([loadData(), getMeta("x")]);
  expect([data.nights, opens]).toEqual([[], 3]);
  dead.add(seen.at(-1)!);
  await saveJournal("2027-01-01", ["alkohol"]);
  expect((await loadData()).journal).toEqual({ "2027-01-01": ["alkohol"] });
});

it("schreibt noch einmal, wenn die Verbindung mitten im Schreiben abreißt", async () => {
  let runs = 0;
  const { change } = await import("../lib/db");
  await change(["meta"], (s) => { const store = s("meta"); store.put(7, "y"); if (!runs++) store.transaction.abort(); });
  expect([runs, await getMeta("y")]).toEqual([2, 7]);
});

it("meldet einen vollen Speicher sofort", async () => {
  await setMeta("x", 1);
  const before = opens;
  full = true;
  await expect(setMeta("x", 3)).rejects.toThrow("voll");
  expect(opens).toBe(before);
});
