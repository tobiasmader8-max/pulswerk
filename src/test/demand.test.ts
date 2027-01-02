import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { describe as facts, saveCoachKey } from "../lib/coach";
import { demandOf, demandText, ownTip, tooSoft, type Demand } from "../lib/demand";
import { demoData } from "../lib/demo";
import { buildDays, loadOf, strainOf, type Day } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE } from "../lib/model";

const now = new Date(2026, 9, 14, 9).getTime() / 1000, profile = { ...DEFAULT_PROFILE, age: 30, weight: 75, sex: "m" as const }, data = demoData(now), days = buildDays(data, profile, now), today = dayKey(now);
const at = (target: [number, number], o: Partial<Day> = {}, a: object = {}) => demandOf({ ...days.get(today)!, strain: 1, load: loadOf(1), ...o }, days, profile, now, { limit: null, target, wait: null, title: "", text: "", ...a });
const tip = (text: string, stichwort = "Training") => ({ stichwort, text });

it("rechnet ein hohes Ziel in fordernde Minuten um", () => {
  expect(strainOf(loadOf(13))).toBeCloseTo(13, 6);
  const d = at([13, 17])!, zone = (n: number) => d.ways.find((w) => w.name === `Zone ${n}`)!;
  expect(d).toMatchObject({ level: "fordernd", open: true });
  expect(zone(4).from).toBeLessThan(zone(3).from);
  expect(zone(3).from).toBeGreaterThan(30);
  expect(d.ways.some((w) => !w.name.startsWith("Zone "))).toBe(true);
  expect(demandText(d)[0]).toMatch(/Ziel von 13 bis 17 bedeutet ein richtiges, forderndes Training.*Dehnen/);
  expect(demandText(at([13, 17], {}, { wait: "morgen ab 7:00 Uhr" }))[0]).toMatch(/gleichmäßiger Arbeit/);
  expect(demandText(at([13, 17], {}, { wait: "morgen ab 7:00 Uhr" }))[0]).not.toMatch(/Zone 4/);
});
it("verlangt nichts bei niedrigem oder erreichtem Ziel, mit Status und am Abend", () => {
  expect(demandText(at([5, 9]))[0]).not.toMatch(/Dehnen/);
  expect(at([13, 17], { strain: 14, load: loadOf(14) })).toMatchObject({ open: false, ways: [] });
  expect(demandText(at([13, 17], { strain: 18 }))[0]).toMatch(/überschritten/);
  expect(at([0, 8], {}, { limit: "verletzt" })).toBeNull();
  expect(demandOf(days.get(today), days, profile, now + 13 * 3600)).toBeNull();
});
it("steht in den Werten für die KI genau bei offenem Tag", () => {
  const text = (t: number) => facts(buildDays(demoData(t), profile, t), demoData(t), profile, dayKey(t), t);
  expect(text(now)).toMatch(/TRAINING HEUTE, verbindlich/);
  expect(text(now)).not.toMatch(/NaN|undefined|Infinity/);
  expect(text(now + 13 * 3600)).not.toMatch(/TRAINING HEUTE, verbindlich/);
});
it("erkennt Tipps, die für das Ziel zu leicht sind", () => {
  const d = at([13, 17])!, z2 = d.ways.find((w) => w.name === "Zone 2");
  for (const t of ["Nur leicht dehnen und in Zone 2 bleiben", "30 Minuten in Zone 2 radeln", "Mach heute einen Ruhetag", "20 Minuten Spaziergang, danach Dehnen", "Heute eher locker bewegen, keine harten Intervalle", "Lockere Einheit, 40 Minuten", "Eine leichte Runde mit Yoga"]) expect([t, tooSoft(tip(t), d)]).toEqual([t, true]);
  for (const t of ["70 Minuten in Zone 3 laufen, danach dehnen", "4 mal 8 Minuten in Zone 4, dazwischen locker traben", "90 Minuten Klettern, fordernde Routen", "60 Minuten in Zone 2 bis 3", ...(z2 ? [`${z2.from} Minuten in Zone 2`] : [])]) expect([t, tooSoft(tip(t), d)]).toEqual([t, false]);
  expect(tooSoft(tip("Abends leicht dehnen, dann um 22 Uhr ins Bett", "Schlaf"), d)).toBe(false);
  expect(tooSoft(tip("Nur leicht dehnen"), at([5, 9]))).toBe(false);
  expect(tooSoft(tip("Nur leicht dehnen"), null)).toBe(false);
  expect(tooSoft(ownTip(d), d)).toBe(false);
});

const store = new Map<string, string>();
beforeEach(() => { store.clear(); vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }); });
afterEach(() => vi.unstubAllGlobals());
it("fragt bei zu leichtem Rat noch einmal nach und setzt sonst den eigenen Tipp ein", async () => {
  const d: Demand = at([13, 17])!, sleep = { stichwort: "Schlaf", text: "Um 22:30 Uhr ins Bett" }, p = [{ stichwort: "a", text: "b" }], soft = tip("Nur leicht dehnen, Zone 2"), good = tip("70 Minuten in Zone 3");
  saveCoachKey("gsk_" + "a1B".repeat(17));
  const r = await import("../lib/readings"), sent: string[] = [];
  const run = async (id: string, ...answers: object[]) => {
    sent.length = 0;
    vi.stubGlobal("fetch", async (_: string, o: { body: string }) => { sent.push(JSON.parse(o.body).messages[1].content); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ fazit: "x", schlaf: p, erholung: p, tipps: [answers[sent.length - 1], sleep] }) } }] })); });
    r.write("nacht", id, "1", () => "", () => d);
    await vi.waitFor(() => expect(JSON.parse(store.get("pulswerk.einblicke") ?? "{}").stored?.[id]).toBeTruthy());
    return JSON.parse(store.get("pulswerk.einblicke")!).stored[id].reading.tipps;
  };
  expect([await run("n1", good), sent.length]).toEqual([[good, sleep], 1]);
  expect([await run("n2", soft, good), sent.length]).toEqual([[good, sleep], 2]);
  expect(sent[1]).toMatch(/zu leicht für das Ziel von 13 bis 17/);
  expect([await run("n3", soft, soft), sent.length]).toEqual([[ownTip(d), sleep], 2]);
});
