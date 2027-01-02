import { describe, expect, it } from "vitest";
import { blocksOf, briefing, shiftsOf } from "../lib/briefing";
import { describe as facts, pieces, validCoachKey, waitOf } from "../lib/coach";
import { demoData } from "../lib/demo";
import { effects } from "../lib/habits";
import { buildDays, type Day } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE, emptyData, shiftDay, type Journal } from "../lib/model";
import { next } from "../lib/nav";
import { kindOf } from "../ui/gestures";


describe("Wirkung der Gewohnheiten", () => {
  const first = "2026-09-01", days = new Map<string, Day>(), journal: Journal = {};
  for (let i = 0; i <= 30; i++) {
    const key = shiftDay(first, i), drank = i > 0 && (i - 1) % 3 === 0;
    days.set(key, { key, recovery: { score: (drank ? 45 : 65) + (i % 4) }, sleep: { hrv: (drank ? 45 : 65) + (i % 4), rhr: 50 } } as unknown as Day);
    if (i < 30) journal[key] = [...(i % 3 === 0 ? ["alkohol"] : []), ...(i % 2 ? ["lesen"] : []), ...(i < 2 ? ["krank"] : [])];
  }
  const list = effects(days, journal, shiftDay(first, 30)), of = (id: string) => list.find((e) => e.id === id)!;
  it("ordnet einen Eintrag dem nächsten Morgen zu", () => {
    expect(of("alkohol")).toMatchObject({ yes: 10, no: 20, clear: true });
    expect(of("alkohol").diff!.recovery).toBeCloseTo(-20, 0);
    expect(list[0].id).toBe("alkohol");
  });
  it("hält sich bei Zufall und zu wenigen Tagen zurück", () => {
    expect(of("lesen").clear).toBe(false);
    expect(of("krank")).toMatchObject({ yes: 2, diff: null, clear: false });
  });
});

describe("Coach", () => {
  it("nennt Werte, aber keine Orte und Kennungen", () => {
    const now = new Date(2026, 9, 14, 21).getTime() / 1000, data = demoData(now), days = buildDays(data, { ...DEFAULT_PROFILE, age: 30 }, now), text = facts(days, data, { ...DEFAULT_PROFILE, age: 30 }, dayKey(now), now);
    expect(text).toMatch(/Belastungsziel heute: \d+ bis \d+/);
    expect(text).toMatch(/Heute schon trainiert: Gehen von/);
    expect(text.split("\n").filter((l) => /^2026-/.test(l))).toHaveLength(14);
    const [, lat, lon] = data.workouts.find((w) => w.track.length)!.track[0];
    expect([String(lat).slice(0, 6), String(lon).slice(0, 6), "demo-", "undefined", "NaN"].filter((x) => text.includes(x))).toEqual([]);
  });
  it("nimmt nur Schlüssel von Groq", () => {
    expect(["gsk_" + "a1B".repeat(17), "sk-ant-api03-" + "a".repeat(40), "gsk_kurz", "00".repeat(16)].map((k) => validCoachKey(k))).toEqual([true, false, false, false]);
  });
  it("liest die Wartezeit aus der Meldung", () => {
    expect(["Please try again in 7.66s. Need more", "try again in 1m2.5s", "try again in 2h3m", "try again in 340ms", "Limit erreicht"].map(waitOf)).toEqual([8, 63, 7380, 1, null]);
  });
  it("setzt zerteilte Pakete zusammen, auch mitten in einem Umlaut", async () => {
    const event = (d: object) => `data: ${JSON.stringify(d)}\n\n`, bytes = new TextEncoder().encode(event({ choices: [{ delta: { role: "assistant", content: "" } }] }) + event({ choices: [{ delta: { content: "Schön " } }] }) + event({ choices: [{ delta: { content: "müde" }, finish_reason: null }] }) + event({ choices: [{ delta: {}, finish_reason: "stop" }] }) + "data: [DONE]\n\n");
    const read = async (size: number) => { let text = "", end; for await (const p of pieces(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } }))) { text += p.text; end = p.end ?? end; } return [text, end]; };
    for (const size of [1, 7, 5000]) expect(await read(size)).toEqual(["Schön müde", "stop"]);
    await expect((async () => { for await (const p of pieces(new Response(event({ error: { message: "x" } })).body!)) void p; })()).rejects.toThrow();
  });
});

describe("Gesten", () => {
  const all = { back: true, day: true, pull: true };
  it("unterscheidet Rand, Tage und Ziehen und lässt Rollen in Ruhe", () => {
    expect(kindOf(10, 20, 3, true, true, all)).toBe("back");
    expect(kindOf(10, 20, 3, true, false, { ...all, back: false })).toBeNull();
    expect([kindOf(200, -20, 3, false, false, all), kindOf(200, -20, 3, false, true, all)]).toEqual(["day", null]);
    expect([kindOf(200, 2, 20, true, false, all), kindOf(200, 2, 20, false, false, all), kindOf(200, 2, -20, true, false, all), kindOf(200, 15, 15, true, false, all)]).toEqual(["pull", null, null, null]);
  });
  it("öffnet die Sportauswahl über der bisherigen Ansicht", () => {
    expect(next({ path: "schlaf", under: "schlaf" }, "start")).toEqual({ path: "start", under: "schlaf" });
    expect(next({ path: "start", under: "schlaf" }, "aufnahme").under).toBe("");
  });
});

describe("Plan des Coachs", () => {
  const now = new Date(2026, 9, 14, 21).getTime() / 1000, data = demoData(now), p = { ...DEFAULT_PROFILE, age: 30 }, days = buildDays(data, p, now), today = dayKey(now), b = briefing(days, data, p, today, now);
  it("nennt Training und Schlaf mit Zahlen und fragt nach dem, was sich geändert hat", () => {
    expect(b.steps.map((s) => s.id).slice(0, 2)).toEqual(["training", "schlaf"]);
    expect(b.steps[1].title).toMatch(/^Um \d{1,2}:\d\d Uhr ins Bett$/);
    expect(b.shifts.map((s) => s.id)).toContain("hrv");
    expect(b.questions.length).toBeGreaterThanOrEqual(3);
    expect(new Set(b.questions).size).toBe(b.questions.length);
  });
  it("zählt den laufenden Tag nicht mit", () => {
    const cut = new Map([...days].filter(([k]) => k !== today));
    expect(shiftsOf(cut, today).map((s) => s.now)).toEqual(shiftsOf(days, today).map((s) => s.now));
  });
  it("bleibt ohne Daten leer statt zu raten", () => {
    const late = briefing(days, data, p, today, new Date(2026, 9, 14, 23).getTime() / 1000);
    expect([late.steps[1].title, late.questions[1]]).toEqual(["Jetzt ins Bett", "Welches Training passt morgen?"]);
    const none = briefing(new Map(), emptyData(), p, today, now);
    expect([none.steps, none.shifts]).toEqual([[], []]);
  });
  it("macht aus Strichen eine Liste", () => {
    expect(blocksOf("Heute **locker**.\n\n- Gehen\n- Dehnen\nMorgen mehr.")).toEqual([{ text: "Heute **locker**." }, { list: ["Gehen", "Dehnen"] }, { text: "Morgen mehr." }]);
    expect(blocksOf("Gut erholt.\nWerte: HRV = 62 ms (üblich 58) | Ruhepuls = 48 bpm | kaputt\n## Warum\n- **Schlaf:** Lang.\n* Ruhig\n##")).toEqual([{ text: "Gut erholt." }, { facts: [{ name: "HRV", value: "62 ms", note: "üblich 58" }, { name: "Ruhepuls", value: "48 bpm", note: undefined }] }, { head: "Warum" }, { list: ["**Schlaf:** Lang.", "Ruhig"] }]);
  });
});
