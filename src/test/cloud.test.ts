import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handle, LARGEST } from "../../bruecke/abgleich.mjs";
import { DEFAULT_PROFILE, Minutes, type Workout } from "../lib/model";
import type { Night } from "../strap/history";

/** Verhält sich wie der Speicher bei Netlify, samt Bedingungen beim Schreiben. */
let count = 0;
const blobs = new Map<string, { data: ArrayBuffer; etag: string }>();
const store = {
  list: async ({ prefix = "", directories = false }) => ({ blobs: directories ? [] : [...blobs].filter(([k]) => k.startsWith(prefix)).map(([key, v]) => ({ key, etag: v.etag })), directories: directories ? [...new Set([...blobs.keys()].map((k) => k.split("/")[0]))] : [] }),
  getWithMetadata: async (k: string) => { const v = blobs.get(k); return v ? { ...v, metadata: {} } : null; },
  getMetadata: async (k: string) => (blobs.has(k) ? { metadata: {} } : null),
  set: async (k: string, data: ArrayBuffer, o: { onlyIfNew?: boolean; onlyIfMatch?: string }) => { const v = blobs.get(k); if (o.onlyIfNew ? v : v?.etag !== o.onlyIfMatch) return { modified: false }; const etag = `"${++count}"`; blobs.set(k, { data, etag }); return { modified: true, etag }; },
  delete: async (k: string) => void blobs.delete(k),
};
const HOME = "https://tobiasmader8-max.github.io", asked: string[] = [];
const call = (url: string, o: RequestInit = {}, origin = HOME) => { const [, , space, part] = new URL(url).pathname.split("/"); asked.push(`${o.method} ${part ?? ""}`); return handle(new Request(url, { ...o, signal: undefined, headers: { ...(o.headers as object), origin } }), space, part, store); };

/** Ein Gerät mit eigener Datenbank und eigenen Einstellungen. */
async function device() {
  const idb = new IDBFactory(), kept = new Map<string, string>(), local = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const active = () => { vi.stubGlobal("indexedDB", idb); vi.stubGlobal("localStorage", local); };
  active(); vi.resetModules();
  const db = await import("../lib/db"), cloud = await import("../lib/cloud"), profile = await import("../lib/profile"), bridge = await import("../lib/bridge"), mind = await import("../lib/knowledge");
  await db.loadData();
  const applied = vi.fn();
  return { ...db, ...cloud, ...profile, ...bridge, ...mind, kept, applied, on: active, sync: async () => { active(); await cloud.syncCloud(applied); }, join: async (p: string | null) => { active(); await cloud.joinCloud(p, applied); return cloud.loadCloud()!.code; } };
}
const now = Math.floor(Date.now() / 60_000) * 60, workout = (o: Partial<Workout>): Workout => ({ id: "a", sport: "climb", start: now - 3600, end: now - 1800, pauses: [], hr: [[now - 3000, 120]], track: [], distance: null, ...o });
const night = (end: number, score: number): Night => ({ time: end, start: end - 28800, end, stages: [], score, heartRate: 50, minutes: { tief: 60, leicht: 200, rem: 90, wach: 10 } });
const minutes = (...list: [number, number][]) => { const m = new Minutes(); for (const [t, hr] of list) m.put(t, hr, 5, true); return m; };

beforeEach(() => { blobs.clear(); asked.length = 0; vi.stubGlobal("fetch", call); });

describe("Abgleich zwischen Geräten", () => {
  it("teilt, was der Coach weiß, auch das Vergessen", async () => {
    const a = await device(), code = await a.join(null);
    a.learn(["Klettert dienstags", "Mag Yoga"], "2026-12-01"); await a.sync();
    const b = await device(); await b.join(code);
    expect(b.knowledge().facts.map((f) => f.text).sort()).toEqual(["Klettert dienstags", "Mag Yoga"]);
    b.forget([b.knowledge().facts.find((f) => f.text === "Mag Yoga")!.id]); b.learn(["Neu dabei"], "2026-12-02"); await b.sync(); await a.sync();
    expect(a.knowledge().facts.map((f) => f.text).sort()).toEqual(["Klettert dienstags", "Neu dabei"]);
  });
  it("bringt alles auf ein zweites Gerät und führt beide zusammen", async () => {
    const a = await device();
    await a.saveMinutes(minutes([now - 600, 61], [now - 40 * 86400, 70]), [1, now]);
    await a.saveSamples([{ kind: "hrv", time: now - 500, value: 48.5 }], [2, now]);
    await a.saveNights([night(now - 7200, 80)], [3, now]);
    await a.saveWorkout(workout({})); await a.saveJournal("2026-12-01", ["kaffee"]); await a.saveWeight("2026-12-01", 72.5);
    a.saveProfile({ ...DEFAULT_PROFILE, age: 30 });
    const code = await a.join(null);
    expect(code).toHaveLength(20);
    const text = [...blobs.values()].map((b) => new TextDecoder().decode(b.data)).join("");
    expect(text).not.toContain("kaffee"); expect([...blobs.keys()].join()).not.toContain(code);

    const b = await device();
    await b.saveMinutes(minutes([now - 540, 99]), [1, now]);
    await b.join(b.readPassword(a.grouped(code))!);
    let data = await b.loadData();
    expect([data.minutes.hr(now - 600), data.minutes.hr(now - 540), data.minutes.hr(now - 40 * 86400), data.minutes.steps(now - 600)]).toEqual([61, 99, 70, 5]);
    expect([data.samples[0].value, data.nights[0].score, data.workouts[0].id, data.journal["2026-12-01"], data.weights["2026-12-01"], b.loadProfile().age]).toEqual([48.5, 80, "a", ["kaffee"], 72.5, 30]);
    expect(b.applied).toHaveBeenCalledWith(expect.objectContaining({ profile: true }));
    await a.sync();
    data = await a.loadData();
    expect([data.minutes.hr(now - 600), data.minutes.hr(now - 540)]).toEqual([61, 99]);

    // Danach ist Ruhe: nur noch die Liste.
    await b.sync(); asked.length = 0;
    await a.sync(); await b.sync(); await a.sync();
    expect(asked).toEqual(["GET ", "GET ", "GET "]);
  });

  it("überträgt Löschungen und Änderungen in beide Richtungen, ohne Neues zu verlieren", async () => {
    const a = await device();
    await a.saveWorkout(workout({})); await a.saveWorkout(workout({ id: "b", start: now - 7200, end: now - 6000 }));
    await a.saveJournal("2026-12-01", ["kaffee"]); await a.saveJournal("2026-12-02", ["alkohol"]); await a.saveWeight("2026-12-01", 72);
    const code = await a.join(null), b = await device();
    await b.join(code);
    await b.deleteWorkout("a"); await b.saveJournal("2026-12-01", null); await b.saveWeight("2026-12-02", 71);
    a.on(); await a.saveJournal("2026-12-02", ["!alkohol"]); await a.saveWorkout(workout({ id: "c", start: now - 900, end: now - 300 }));
    await b.sync(); await a.sync(); await b.sync();
    for (const x of [a, b]) {
      x.on();
      const d = await x.loadData();
      expect(d.workouts.map((w) => w.id).sort()).toEqual(["b", "c"]);
      expect(d.journal).toEqual({ "2026-12-02": ["!alkohol"] });
      expect(d.weights).toEqual({ "2026-12-01": 72, "2026-12-02": 71 });
    }
  });

  it("verschiebt eine Aktivität mit neuem Beginn, statt sie zu verdoppeln oder zu verlieren", async () => {
    const a = await device();
    await a.saveWorkout(workout({ start: Date.UTC(2026, 10, 12) / 1000 }));
    const code = await a.join(null), b = await device();
    await b.join(code);
    a.on(); await a.saveWorkout(workout({ start: Date.UTC(2026, 9, 2) / 1000 }));
    await a.sync(); await b.sync();
    expect((await b.loadData()).workouts.map((w) => w.start)).toEqual([Date.UTC(2026, 9, 2) / 1000]);
  });

  it("behält gelöschte Strap-Aktivitäten und die Kopplung mit Tagwaage im Blick", async () => {
    const a = await device();
    await a.saveWorkout(workout({ id: "s", strap: { active: 60, kcal: 5 } }));
    a.putLink({ code: "tagwaage-code", since: 5, walks: true });
    const code = await a.join(null), b = await device();
    await b.join(code);
    expect(b.loadLink()).toEqual({ code: "tagwaage-code", since: 5, walks: true });
    await b.deleteWorkout("s"); await b.sync(); await a.sync();
    expect([await a.getDeleted(), (await a.loadData()).workouts]).toEqual([["s"], []]);
  });

  it("schreibt nichts über, was ein anderes Gerät im selben Augenblick ablegt", async () => {
    const a = await device();
    await a.saveJournal("2026-12-01", ["eins"]);
    const code = await a.join(null), b = await device();
    await b.join(code);
    await b.saveJournal("2026-12-03", ["drei"]);
    a.on(); await a.saveJournal("2026-12-02", ["zwei"]);
    // Zwischen Lesen und Schreiben von a kommt b dazwischen.
    let once = true;
    vi.stubGlobal("fetch", async (url: string, o: RequestInit) => {
      if (once && o.method === "PUT") { once = false; await b.sync(); a.on(); }
      return call(url, o);
    });
    await a.sync();
    expect(Object.keys((await a.loadData()).journal).sort()).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
  });

  it("lehnt falsche Passwörter ab und schaltet sich nach dem Löschen im Netz nur aus", async () => {
    const a = await device();
    await a.saveWorkout(workout({}));
    const code = await a.join(null), b = await device();
    await expect(b.join(b.newPassword())).rejects.toThrow("Zu diesem Passwort");
    expect([b.loadCloud(), b.readPassword("zu kurz"), b.readPassword(` ${b.grouped(code)} `)]).toEqual([null, null, code]);
    await b.join(code);
    a.on(); await a.leaveCloud(true);
    expect([blobs.size, a.loadCloud()]).toEqual([0, null]);
    await expect(b.sync()).rejects.toThrow("hier ist noch alles da");
    expect([b.loadCloud(), (await b.loadData()).workouts.length, blobs.size]).toEqual([null, 1, 0]);
  });

  it("löscht auch mitten in einem laufenden Abgleich vollständig und ohne Fehlermeldung", async () => {
    const a = await device();
    await a.join(null); await a.saveWorkout(workout({}));
    const going = a.sync(), gone = a.leaveCloud(true);
    await expect(Promise.all([going, gone])).resolves.toBeDefined();
    expect([blobs.size, a.loadCloud()]).toEqual([0, null]);
    // Ohne Netz bleibt der Abgleich an, sonst lägen die Daten unbemerkt weiter dort.
    const code = await a.join(null);
    vi.stubGlobal("fetch", async () => { throw new TypeError("weg"); });
    await expect(a.leaveCloud(true)).rejects.toThrow("weg");
    expect(a.loadCloud()?.code).toBe(code);
  });

  it("nimmt nach einem Abbruch beim nächsten Mal alles mit", async () => {
    const a = await device();
    await a.saveWorkout(workout({}));
    vi.stubGlobal("fetch", async (url: string, o: RequestInit) => { if (o.method === "PUT" && !url.endsWith("/k")) throw new TypeError("weg"); return call(url, o); });
    await expect(a.join(null)).rejects.toThrow("weg");
    expect([a.loadCloud()?.at, blobs.size]).toEqual([undefined, 1]);
    vi.stubGlobal("fetch", call);
    await a.sync();
    expect([blobs.size, a.loadCloud()?.at !== undefined]).toEqual([2, true]);
  });

  it("weist Fremdes am Dienst ab", async () => {
    const url = `https://training-bruecke.netlify.app/v2/${"a".repeat(64)}`, body = new Uint8Array(40), put = (path: string, stand: string, b = body) => call(url + path, { method: "PUT", body: b, headers: { "x-stand": stand } }).then((r) => r.status);
    expect((await call(url, { method: "GET" }, "https://example.com")).status).toBe(403);
    expect([await put("/w-2026-12", "neu"), await put("/../x", "neu"), await put("/k", "neu"), await put("/k", "neu"), await put("/k", '"falsch"'), await put("/w-2026-12", "neu"), await put("/k", "neu", new Uint8Array(LARGEST + 1))]).toEqual([404, 404, 204, 412, 412, 204, 413]);
  });
});
