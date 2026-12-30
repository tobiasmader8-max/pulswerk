import { beforeEach, describe, expect, it, vi } from "vitest";
import { handle, LARGEST, MOST } from "../../bruecke/handler.mjs";
import { addressOf, BRIDGE, connect, cut, leftOut, loadLink, seal, send, trainingsOf } from "../lib/bridge";
import { buildDays } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE, emptyData, type Workout } from "../lib/model";

const now = Math.floor(Date.now() / 1000), kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
const blobs = new Map<string, ArrayBuffer>();
const store = { get: async (k: string) => blobs.get(k) ?? null, getMetadata: async (k: string) => (blobs.has(k) ? {} : null), set: async (k: string, v: ArrayBuffer) => void blobs.set(k, v), delete: async (k: string) => void blobs.delete(k), list: async () => ({ blobs: [...blobs.keys()] }) };
const HOME = "https://tobiasmader8-max.github.io";
const ask = (method: string, id: string, body?: Uint8Array<ArrayBuffer>, origin = HOME) => handle(new Request(BRIDGE + id, { method, body, headers: { origin } }), id, store);
const workout = (o: Partial<Workout>): Workout => ({ id: "a", sport: "climb", start: now - 3600, end: now - 1800, pauses: [], hr: [], track: [], distance: null, strap: { active: 1500, kcal: 400 }, ...o });
const daysOf = (...workouts: Workout[]) => buildDays({ ...emptyData(), workouts }, DEFAULT_PROFILE).values();

let calls = 0;
beforeEach(() => { kept.clear(); blobs.clear(); calls = 0; vi.stubGlobal("fetch", async (url: string, o: RequestInit) => { calls++; return ask(o.method!, url.slice(BRIDGE.length), o.body as Uint8Array<ArrayBuffer>); }); });

describe("Brücke zu Tagwaage", () => {
  it("wählt aus, was hinübergeht", () => {
    const list = [workout({}), workout({ id: "alt", start: now - 40 * 86400, end: now - 40 * 86400 + 900 }), workout({ id: "gehen", sport: "walk" }), workout({ id: "ohne", strap: { active: 1500, kcal: null } })];
    expect(trainingsOf(daysOf(...list), { since: 0, walks: false })).toEqual([{ id: "a", start: now - 3600, name: "Klettern", sport: "climb", minutes: 25, kcal: 400 }]);
    expect(trainingsOf(daysOf(...list), { since: 0, walks: true })).toHaveLength(2);
    expect(trainingsOf(daysOf(...list), { since: now, walks: true })).toEqual([]);
    expect(leftOut(daysOf(...list, workout({ id: "kurz", end: now - 3560, strap: undefined })), { since: 0, walks: false })).toEqual({ short: 1, bare: 1 });
  });
  it("koppelt, schickt nur Neues und räumt beim Trennen auf", async () => {
    const { code } = await connect(daysOf());
    expect([blobs.size, calls, code.length]).toEqual([1, 1, 24]);
    expect([...blobs.keys()]).toEqual([await addressOf(code)]);
    await send(daysOf());
    expect(calls).toBe(1);
    kept.set("pulswerk.tagwaage", JSON.stringify({ ...loadLink(), since: 0 }));
    await send(daysOf(workout({})));
    expect(calls).toBe(2);
    // Auch ein neues Gewicht zählt als Änderung.
    await send(daysOf(workout({})), { [dayKey(now)]: 78.4 });
    expect(calls).toBe(3);
    expect(new TextDecoder().decode([...blobs.values()][0])).not.toContain("Klettern");
    await cut();
    expect([blobs.size, loadLink()]).toEqual([0, null]);
  });
  it("bleibt ungekoppelt, wenn der Zwischenspeicher nicht antwortet", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    await expect(connect(daysOf())).rejects.toThrow();
    expect(loadLink()).toBeNull();
  });
  it("weist Fremdes ab", async () => {
    const id = await addressOf("x"), small = await seal("x", "{}");
    expect((await ask("PUT", id, small, "https://boese.example")).status).toBe(403);
    expect((await ask("PUT", "kurz", small)).status).toBe(404);
    expect((await ask("PUT", id, new Uint8Array(LARGEST + 1))).status).toBe(413);
    expect((await ask("GET", id)).status).toBe(404);
    for (let i = 0; i < MOST; i++) expect((await ask("PUT", await addressOf(`${i}`), small)).status).toBe(204);
    expect([(await ask("PUT", id, small)).status, (await ask("PUT", await addressOf("0"), small)).status]).toEqual([507, 204]);
    const open = await ask("OPTIONS", id);
    expect([open.status, open.headers.get("Access-Control-Allow-Origin")]).toEqual([204, HOME]);
  });
});
