import { beforeEach, describe, expect, it, vi } from "vitest";
import { answerOf } from "../lib/behaviors";
import { addressOf, BRIDGE, connect, cut, loadLink, seal } from "../lib/bridge";
import { effects } from "../lib/habits";
import { fetchMeals, fill, journalOf, loadMeals, loosen, readMeals, says, tagsOf } from "../lib/meals";
import type { Day } from "../lib/metrics";

const box = new Map<string, Uint8Array>(), kept = new Map<string, string>();
beforeEach(() => {
  box.clear(); kept.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const id = url.slice(BRIDGE.length);
    if (init?.method === "PUT") { box.set(id, init.body as Uint8Array); return new Response(null, { status: 204 }); }
    if (init?.method === "DELETE") { box.delete(id); return new Response(null, { status: 204 }); }
    return box.has(id) ? new Response(box.get(id) as BodyInit) : new Response(null, { status: 404 });
  });
});
const spent = (kcal: number | null) => new Map([["2026-12-29", { kcal } as Day]]), day = (x: object) => readMeals({ v: 1, days: { "2026-12-29": { yes: [], no: [], ...x } } });

describe("Essen aus Tagwaage", () => {
  it("nimmt nur bekannte Fragen an", () => {
    expect(readMeals({ v: 1, days: { "2026-12-29": { yes: ["fleisch", "quatsch", 3], no: ["milch"], kcal: 2100, goal: -1 }, kaputt: { yes: ["fleisch"] } } })).toEqual({ "2026-12-29": { yes: ["fleisch"], no: ["milch"], kcal: 2100, goal: undefined } });
    expect(() => readMeals({ v: 2, days: {} })).toThrow();
  });
  it("misst Defizit und Überschuss am eigenen Verbrauch, sonst am Ziel", () => {
    const tags = (kcal: number, own: number | null) => tagsOf(day({ kcal, goal: 2400 }), spent(own), [])["2026-12-29"];
    expect(tags(2100, 2900)).toEqual(["defizit", "!ueberschuss"]);
    expect(tags(3100, 2900)).toEqual(["!defizit", "ueberschuss"]);
    expect(tags(2850, 2900)).toEqual(["!defizit", "!ueberschuss"]);
    expect(tags(2100, null)).toEqual(["defizit", "!ueberschuss"]);
    expect(tagsOf(day({}), spent(2900), [])["2026-12-29"]).toEqual([]);
  });
  it("lässt Gegenstücke weg, wenn sie niemand verfolgt", () => {
    const m = day({ yes: ["vegetarisch", "milch"] });
    expect(tagsOf(m, new Map(), [])["2026-12-29"]).toEqual(["milch"]);
    expect(tagsOf(m, new Map(), ["vegetarisch"])["2026-12-29"]).toEqual(["vegetarisch", "milch"]);
  });
  it("überschreibt keine eigene Antwort, auch nicht bei alten Einträgen", () => {
    expect(answerOf(fill(["!", "!alkohol"], ["alkohol", "fleisch"]), "alkohol")).toBe(false);
    // Alte Einträge ohne „!“: Was fehlt, heißt Nein.
    const old = fill(["stress"], ["alkohol", "!fleisch"]);
    expect(["stress", "alkohol", "lesen", "fleisch"].map((id) => answerOf(old, id))).toEqual([true, false, false, false]);
    expect(fill(undefined, undefined)).toBeUndefined();
  });
  it("nennt nur, was Tagwaage wirklich beantwortet", () => {
    // Ohne ein einziges „!“ gälten sonst die ersten acht Fragen als Nein aus Tagwaage.
    expect(["koffein", "gedehnt", "alkohol"].map((id) => says(["koffein"], id))).toEqual([true, false, false]);
    expect(says(undefined, "koffein")).toBe(false);
  });
  it("löst fest eingetragene Antworten aus Tagwaage, eigene bleiben", () => {
    const meals = { "2026-12-29": ["fleisch", "!alkohol", "ueberschuss", "!defizit"], "2026-12-30": ["fleisch"] };
    const loose = loosen({ "2026-12-29": ["!", "fleisch", "alkohol", "gedehnt", "defizit", "!ueberschuss"], "2026-12-30": ["!", "stress", "!ueberschuss"], "2026-12-28": ["!", "fleisch"] }, meals);
    expect(loose).toEqual({ "2026-12-29": ["!", "alkohol", "gedehnt"], "2026-12-30": ["!", "stress"] });
    const all = fill(loose["2026-12-29"], meals["2026-12-29"]);
    expect(["alkohol", "fleisch", "ueberschuss", "defizit"].map((id) => answerOf(all, id))).toEqual([true, true, true, false]);
  });
  it("zählt bei den Vergleichen mit", () => {
    const list = effects(new Map(), journalOf({ journal: {}, meals: { "2026-12-28": ["fleisch"] } }), "2026-12-30");
    expect(list.map((e) => e.id)).toEqual(["fleisch"]);
  });
  it("holt das Paket, behält es ohne Netz und löscht es beim Trennen", async () => {
    expect(await fetchMeals()).toBeNull();
    const { code } = await connect([]), id = await addressOf(code, "essen");
    expect([id === (await addressOf(code)), await fetchMeals()]).toEqual([false, null]);
    box.set(id, await seal(code, JSON.stringify({ v: 1, days: { "2026-12-29": { yes: ["koffein"], no: [] } } })));
    expect((await fetchMeals())?.["2026-12-29"].yes).toEqual(["koffein"]);
    expect(loadMeals()?.meals["2026-12-29"].yes).toEqual(["koffein"]);
    await cut();
    expect([box.size, loadLink(), loadMeals()]).toEqual([0, null, null]);
  });
});
