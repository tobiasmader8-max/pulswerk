import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ask, BAD_KEY, chatNow, complete, dropCoachKeys, forgetChats, loadCoachKey, providerId, saveCoachKey, switchChat, tryKey, validCoachKey } from "../lib/coach";

const KEY = "sk-apx-" + "a1B".repeat(8), GROQ = "gsk_" + "a1B".repeat(17);
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status }), said = (content: string) => json({ choices: [{ message: { content } }] });
const stream = (content: string) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
let store: Map<string, string>, sent: { url: string; key: string; body: Record<string, unknown> }[], replies: (() => Response)[];
beforeEach(() => {
  store = new Map(); sent = []; replies = [];
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal("fetch", vi.fn(async (url: string, o: RequestInit) => { sent.push({ url, key: (o.headers as Record<string, string>).Authorization, body: JSON.parse(o.body as string) as Record<string, unknown> }); return replies.shift()!(); }));
  forgetChats(); switchChat("anbieter");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Anbieter", () => {
  it("bleibt bei Groq, bis ein anderer gewählt ist, und hebt beide Schlüssel auf", () => {
    store.set("pulswerk.groq", GROQ);
    expect([providerId(), loadCoachKey()]).toEqual(["groq", GROQ]);
    saveCoachKey(KEY, "apinex"); expect([providerId(), loadCoachKey(), loadCoachKey("groq")]).toEqual(["apinex", KEY, GROQ]);
    saveCoachKey(GROQ, "groq"); expect([providerId(), loadCoachKey("apinex")]).toEqual(["groq", KEY]);
    dropCoachKeys(); expect(store.size).toBe(0);
    expect([validCoachKey(KEY, "apinex"), validCoachKey(GROQ, "apinex"), validCoachKey(KEY)]).toEqual([true, false, false]);
  });
  it("schickt jeden Schlüssel nur an seinen Anbieter", async () => {
    saveCoachKey(GROQ, "groq"); saveCoachKey(KEY, "apinex"); replies = [() => stream("Hallo."), () => stream("Hallo.")];
    await ask("Eins", { facts: () => "" }); saveCoachKey(GROQ, "groq"); await ask("Zwei", { facts: () => "" });
    expect(sent.map((s) => [new URL(s.url).host, s.key])).toEqual([["api.apinex.bond", `Bearer ${KEY}`], ["api.groq.com", `Bearer ${GROQ}`]]);
    expect(sent[0].body).toMatchObject({ model: "free/gemini-3.8-flash", max_tokens: 4000 }); expect(sent[0].body).not.toHaveProperty("reasoning_effort");
    expect(sent[1].body).toMatchObject({ model: "openai/gpt-oss-120b", reasoning_effort: "medium" });
  });
  it("prüft die Verbindung ohne Messwerte und nennt den Grund", async () => {
    replies = [() => said("OK"), () => json({}, 401), () => json({ error: { message: "Daily check-in required" } }, 402), () => json({}, 402), () => { throw new TypeError("Load failed"); }, () => json({})];
    const found = []; for (let i = 0; i < 6; i++) found.push(await tryKey("apinex", KEY));
    expect(found.slice(0, 2)).toEqual([null, BAD_KEY]);
    expect(found[2]).toContain("tägliche Anmeldung"); expect(found[3]).toContain("Guthaben"); expect(found[4]).toContain("nicht erreichbar"); expect(found[5]).toContain("nicht verständlich");
    expect(sent[0].body.messages).toEqual([{ role: "user", content: "Antworte nur mit: OK" }]); expect([...store.keys()]).not.toContain("pulswerk.apinex");
  });
  it("holt das Objekt auch aus Text drum herum", async () => {
    saveCoachKey(KEY, "apinex"); replies = [() => said('Gern:\n```json\n{"a":{"b":1}}\n```'), () => said("Nein")];
    expect(await complete("", "Aufgabe", { type: "object" })).toBe('{"a":{"b":1}}'); expect(await complete("", "Aufgabe", {})).toBe("");
    expect(sent[0].body).not.toHaveProperty("response_format");
  });
  it("wartet beim Limit, statt das zweite Modell zu fragen, und wechselt, wenn eines fehlt", async () => {
    vi.useFakeTimers(); saveCoachKey(KEY, "apinex"); replies = [() => json({ error: { message: "try again in 5s" } }, 429), () => stream("Da."), () => json({}, 404), () => stream("Ersatz.")];
    const run = ask("Eins", { facts: () => "" }); await vi.advanceTimersByTimeAsync(1000); expect(chatNow().turns.at(-1)!.note).toContain("APInex braucht eine kurze Pause");
    await vi.advanceTimersByTimeAsync(8000); await run; await ask("Zwei", { facts: () => "" });
    expect(sent.map((s) => s.body.model)).toEqual(["free/gemini-3.8-flash", "free/gemini-3.8-flash", "free/gemini-3.8-flash", "free/deepseek-v4.1-flash"]);
    expect(chatNow().turns.at(-1)).toMatchObject({ text: "Ersatz.", spare: true });
  });
});
