import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ask, chatNow, forgetChats, splitAnswer, switchChat, type Source } from "../lib/coach";
import { demoData } from "../lib/demo";
import { forget, joinKnowledge, knowledge, knownText, learn, MOST_FACTS } from "../lib/knowledge";
import { lookUp, sourceOf } from "../lib/lookup";
import { buildDays } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE, shiftDay } from "../lib/model";

const sse = (...events: object[]) => new Response(`${events.map((e) => `data: ${JSON.stringify({ choices: [e] })}\n\n`).join("")}data: [DONE]\n\n`, { status: 200 });
const says = (content: string) => sse({ delta: { content }, finish_reason: "stop" });
/** Wie Groq: Die Angaben zur Abfrage kommen zerteilt. */
const calls = (args: string) => sse({ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "nachschauen", arguments: args.slice(0, 5) } }] } }, { delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(5) } }] } }, { delta: {}, finish_reason: "tool_calls" });
type Body = { messages: { role: string; content: string }[]; tools?: unknown[]; tool_choice?: string };
let sent: Body[] = [], replies: (() => Response)[] = [];
const last = () => chatNow().turns.at(-1)!;

beforeEach(() => {
  sent = []; replies = [];
  vi.stubGlobal("localStorage", { getItem: () => "gsk_test", setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal("fetch", vi.fn(async (_: string, o: RequestInit) => { sent.push(JSON.parse(o.body as string) as Body); return replies.shift()!(); }));
  forgetChats(); switchChat("test"); forget(knowledge().facts.map((f) => f.id), true);
});
afterEach(() => vi.unstubAllGlobals());

const now = Date.now() / 1000, today = dayKey(now), data = demoData(now), profile = { ...DEFAULT_PROFILE, age: 30, weight: 75, sex: "m" as const }, days = buildDays(data, profile, now), own = { days, data, profile, today, demo: true };

describe("Nachschauen", () => {
  const source = (o: Partial<Source> = {}): Source => ({ facts: () => "", tool: { type: "function" }, look: () => "8.123 Schritte", learn: true, ...o });
  it("holt fehlende Werte selbst und antwortet dann", async () => {
    const look = vi.fn(() => "8.123 Schritte");
    replies = [() => calls('{"was":"tag","von":"2026-12-01"}'), () => says("Du hattest 8.123 Schritte.")];
    await ask("Wie viele Schritte?", source({ look }));
    expect(look).toHaveBeenCalledWith({ was: "tag", von: "2026-12-01" });
    expect(sent[1].messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "c1", content: "8.123 Schritte" });
    expect(last()).toMatchObject({ text: "Du hattest 8.123 Schritte.", failed: false });
  });
  it("antwortet ohne Abfrage, wenn die Abfrage misslingt oder nie endet", async () => {
    replies = [() => new Response(JSON.stringify({ error: { message: "tool_use_failed" } }), { status: 400 }), () => says("Ohne Nachsehen.")];
    await ask("A", source());
    expect([last().text, sent[1].tools]).toEqual(["Ohne Nachsehen.", undefined]);
    replies = [() => calls("{}"), () => calls("{}"), () => calls("{}"), () => says("Genug.")];
    await ask("B", source());
    expect(last().text).toBe("Genug.");
    expect(sent.at(-1)!.messages.at(-1)!.content).toContain("Dazu nachgeschaut:\n8.123 Schritte");
  });
  it("kürzt, wenn es Groq zu viel wird", async () => {
    replies = [() => calls("{}"), () => new Response("{}", { status: 413 }), () => says("Kurz.")];
    await ask("A", source({ look: () => "x".repeat(9000) }));
    expect(sent.map((s) => s.messages.at(-1)!.content.length).slice(1)).toEqual([4500, 1500]);
    expect(last().text).toBe("Kurz.");
  });
  it("kennt jeden Tag, jeden Zeitraum und verträgt Unsinn", () => {
    const d = days.get(shiftDay(today, -20))!, steps = d.steps!.toLocaleString("de-DE");
    expect(lookUp(own, { was: "tag", von: d.key })).toContain(`Schritte ${steps}`);
    expect(lookUp(own, { was: "tage", von: d.key, bis: d.key })).toContain(steps);
    expect(lookUp(own, { was: "tage", von: shiftDay(today, -40), bis: today })).toContain("nach Wochen");
    expect(lookUp(own, { was: "aktivitaeten", sportart: "laufen" })).toMatch(/Zusammen: Laufen \d+ Mal/);
    for (const was of ["tage", "tag", "aktivitaeten", "tagebuch", "gewicht", "bestwerte", "quatsch"]) for (const von of [undefined, "1999-01-01", "2099-01-01", "2026-99-99", 5]) {
      const text = lookUp(own, { was, von });
      expect(text.length).toBeGreaterThan(10); expect(text).not.toMatch(/undefined|NaN|demo-/);
    }
    expect(lookUp(own, null)).toContain("Zeitraum");
    const [, lat] = data.workouts.find((w) => w.track.length)!.track[0];
    for (const x of days.keys()) expect(lookUp(own, { was: "tag", von: x })).not.toContain(String(lat).slice(0, 6));
  });
  it("nennt den heutigen Tag vorneweg und bleibt mit allem unter dem Limit von Groq", () => {
    for (let i = 0; i < MOST_FACTS; i++) learn([`Eintrag Nummer ${i} mit einer üblichen Länge von etwa achtzig Zeichen im Text`], today);
    const text = sourceOf({ ...own, demo: false }).facts();
    expect(text).toContain(`HEUTE BIS JETZT: ${days.get(today)!.steps?.toLocaleString("de-DE") ?? "-"} Schritte`);
    expect(text).toMatch(/Sport der letzten 90 Tage: \S+/);
    expect(text).not.toMatch(/undefined|NaN/);
    expect(text.length).toBeLessThan(11_000);
  });
});

describe("Wissen über die Person", () => {
  it("merkt sich Erzähltes ohne die Zeile zu zeigen und nutzt es im nächsten Gespräch", async () => {
    const source = { facts: knownText, learn: true };
    replies = [() => says("Gute Besserung fürs Knie.\nMerken: Hat Knieschmerzen links | Klettert dienstags\nWeiter: Danke | Was hilft?")];
    await ask("Mein Knie tut weh", source);
    expect(last()).toMatchObject({ text: "Gute Besserung fürs Knie.", next: ["Danke", "Was hilft?"], learned: ["Hat Knieschmerzen links", "Klettert dienstags"] });
    switchChat("anders"); replies = [() => says(`Schön.\nVergessen: ${knowledge().facts[0].id}`)];
    await ask("Knie ist wieder gut", source);
    expect(sent[1].messages[0].content).toContain("Klettert dienstags (seit ");
    expect(knowledge().facts.map((f) => f.text)).toEqual(["Klettert dienstags"]);
  });
  it("lernt nichts aus Beispieldaten und nimmt Wissen dort nicht mit", async () => {
    learn(["Geheimes Ziel"], today);
    expect(sourceOf(own).facts()).not.toContain("Geheimes Ziel");
    replies = [() => says("Ok.\nMerken: Etwas Neues")];
    await ask("A", { ...sourceOf(own) });
    expect(knowledge().facts).toHaveLength(1);
  });
  it("trennt versteckte Zeilen auch mitten im Schreiben", () => {
    expect(splitAnswer("Gut.\nMerk").text).toBe("Gut.");
    expect(splitAnswer("Gut.\nMerken: nichts")).toMatchObject({ text: "Gut.", learn: [] });
    expect(splitAnswer("Gut.\n**Merken:** Mag Yoga\nVergessen: [ab3f2]")).toMatchObject({ text: "Gut.", learn: ["Mag Yoga"], drop: ["ab3f2"] });
  });
  it("doppelt nichts, hält die Grenze und behält Eigenes", () => {
    learn(["Mag Yoga."], today, true);
    expect(learn(["mag yoga", "a"], today)).toEqual([]);
    for (let i = 0; i < 60; i++) learn([`Eintrag ${i}`], today);
    expect(knowledge().facts).toHaveLength(MOST_FACTS);
    expect(knowledge().facts[0].text).toBe("Mag Yoga.");
  });
  it("führt zwei Geräte zusammen, Gelöschtes bleibt gelöscht", () => {
    learn(["Von hier"], today);
    const here = knowledge().facts[0], there = { id: "abcde", text: "Von dort", day: today };
    joinKnowledge({ facts: [there, { id: "x", text: 5 }], gone: [] });
    expect(knowledge().facts.map((f) => f.text).sort()).toEqual(["Von dort", "Von hier"]);
    joinKnowledge({ facts: [], gone: [here.id] }); joinKnowledge({ facts: [here], gone: [] });
    expect(knowledge().facts.map((f) => f.text)).toEqual(["Von dort"]);
  });
});
