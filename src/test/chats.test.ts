import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agoOf, chatLog, readLog, titleOf } from "../lib/chatlog";
import { ask, askAgain, BAD_KEY, cardQuestion, chatNow, draftOf, dropChats, forgetChats, keepDraft, newChat, openSaved, splitAnswer, switchChat } from "../lib/coach";
import { opinionOf } from "../lib/focus";
import { MARKS } from "../views/marks";
import { fill } from "../lib/meals";

const answer = (text: string) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`, { status: 200 });
const texts = () => chatNow().turns.map((t) => t.text);

describe("Limit erreicht", () => {
  const facts = { facts: () => "" }, limit = (s: string) => new Response(JSON.stringify({ error: { message: `Rate limit reached. Please try again in ${s}.` } }), { status: 429 });
  let used: string[] = [], reply: (() => Response)[] = [];
  beforeEach(() => { used = []; vi.stubGlobal("localStorage", { getItem: () => "gsk_test", setItem: () => {}, removeItem: () => {} }); vi.stubGlobal("fetch", vi.fn(async (_: string, o: RequestInit) => { used.push((JSON.parse(o.body as string) as { model: string }).model.replace(/.*-/, "")); return reply.shift()!(); })); dropChats(); forgetChats(); switchChat("schlaf"); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("fragt sofort das kleinere Modell und später wieder das große", async () => {
    vi.useFakeTimers(); reply = [() => limit("20s"), () => answer("Klein."), () => answer("Noch klein."), () => answer("Groß.")];
    await ask("Eins", facts); expect(chatNow().turns.at(-1)).toMatchObject({ text: "Klein.", spare: true });
    await ask("Zwei", facts); vi.advanceTimersByTime(30_000); await ask("Drei", facts);
    expect(used).toEqual(["120b", "20b", "20b", "120b"]); expect(chatNow().turns.at(-1)!.spare).toBeUndefined();
  });
  it("wartet nur, wenn beide voll sind, und dann auf das frühere", async () => {
    vi.useFakeTimers(); reply = [() => limit("40s"), () => limit("5s"), () => answer("Da.")];
    const run = ask("Eins", facts); await vi.advanceTimersByTimeAsync(1000); expect(chatNow().turns.at(-1)!.note).toContain("kurze Pause");
    await vi.advanceTimersByTimeAsync(8000); await run; expect(used).toEqual(["120b", "20b", "20b"]); expect(texts().at(-1)).toBe("Da.");
  });
  it("gibt auf, wenn beide lange voll sind oder das kleine gesperrt ist", async () => {
    reply = [() => limit("2h0m0s"), () => limit("3h0m0s")]; await ask("Eins", facts);
    expect(used).toEqual(["120b", "20b"]); expect(chatNow().turns.at(-1)).toMatchObject({ failed: true }); expect(chatNow().turns.at(-1)!.note).toContain("2 Stunden");
    forgetChats(); switchChat("schlaf"); used = []; reply = [() => limit("2h0m0s"), () => new Response("{}", { status: 404 })]; await ask("Zwei", facts);
    expect(used).toEqual(["120b", "20b"]); expect(chatNow().turns.at(-1)!.note).toContain("2 Stunden");
  });
});

describe("Verlauf", () => {
  let box: Record<string, string> = {};
  beforeEach(() => { box = {}; vi.stubGlobal("localStorage", { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => { box[k] = v; }, removeItem: () => {} }); vi.stubGlobal("fetch", vi.fn(async () => answer("Ruh dich aus."))); dropChats(); forgetChats(); });
  afterEach(() => vi.unstubAllGlobals());
  const facts = { facts: () => "" }, titles = () => chatLog().map(titleOf);
  it("hebt Gespräche auf und setzt sie mit dem bisherigen Inhalt fort", async () => {
    switchChat("schlaf"); await ask("Erste Frage", facts); newChat(); expect(texts()).toEqual([]); await ask("Zweite Frage", facts); await ask("Noch etwas", facts);
    expect(titles()).toEqual(["Zweite Frage", "Erste Frage"]);
    openSaved(chatLog()[1]); expect(texts()).toEqual(["Erste Frage", "Ruh dich aus."]);
    await ask("Und jetzt?", facts); expect(titles()).toEqual(["Erste Frage", "Zweite Frage"]); expect(chatLog()[0].turns).toHaveLength(4);
    const sent = JSON.parse((vi.mocked(fetch).mock.calls.at(-1)![1] as RequestInit).body as string) as { messages: { content: string }[] };
    expect(sent.messages.slice(1, 3).map((m) => m.content)).toEqual(["Erste Frage", "Ruh dich aus."]);
    expect(readLog(JSON.parse(box["pulswerk.gespraeche"]))).toHaveLength(2);
  });
  it("speichert Gespräche mit Beispieldaten nicht und löscht auf Wunsch alles", async () => {
    switchChat("beispiel schlaf"); await ask("Test", facts); expect(chatLog()).toHaveLength(1); expect(box["pulswerk.gespraeche"]).toBe("[]");
    dropChats(); expect(chatLog()).toEqual([]); switchChat("schlaf"); expect(chatLog()).toEqual([]);
  });
  it("nimmt nur lesbare Einträge und nennt das Alter kurz", () => {
    expect(readLog([null, { id: "a", at: 1, turns: [] }, { id: "b", at: 1, turns: [{ who: "du", text: "Hi" }] }])).toHaveLength(1); expect(readLog("x")).toEqual([]);
    const now = 1_800_000_000; expect([10, 21 * 60, 5 * 3600].map((s) => agoOf(now - s, now))).toEqual(["Gerade eben", "Vor 21 min", "Vor 5 h"]);
  });
});

describe("Gespräche je Seite", () => {
  beforeEach(() => { vi.stubGlobal("localStorage", { getItem: () => "gsk_test", setItem: () => {}, removeItem: () => {} }); vi.stubGlobal("fetch", vi.fn(async () => answer("Ruh dich aus."))); forgetChats(); });
  afterEach(() => vi.unstubAllGlobals());
  it("behält jedes Gespräch, wenn man auf einer anderen Seite fragt", async () => {
    switchChat("schlaf"); await ask("Ich bin krank", { facts: () => "" });
    switchChat("erholung"); expect(texts()).toEqual([]);
    switchChat("schlaf"); expect(texts()).toEqual(["Ich bin krank", "Ruh dich aus."]);
  });
  it("hält den Entwurf fest und vergisst alles beim Ausschalten", async () => {
    switchChat("schlaf"); await ask("Hallo", { facts: () => "" }); keepDraft("schlaf", "Und morgen");
    expect(draftOf("schlaf")).toBe("Und morgen");
    forgetChats(); switchChat("schlaf");
    expect(draftOf("schlaf")).toBe(""); expect(texts()).toEqual([]);
  });
  it("gliedert nur die Meinung zur offenen Seite, auch beim erneuten Fragen", async () => {
    const sent: string[] = [], reply = [() => new Response("{}", { status: 500 }), () => answer("Gut."), () => answer("Ja.")];
    vi.stubGlobal("fetch", vi.fn(async (_: string, o: RequestInit) => { sent.push((JSON.parse(o.body as string) as { messages: { content: string }[] }).messages.at(-1)!.content); return reply.shift()!(); }));
    switchChat("schlaf"); expect(sent).toEqual([]);
    await ask("Was sagst du zu meinem Schlaf?", { facts: () => "" }, true); askAgain({ facts: () => "" });
    await vi.waitFor(() => expect(texts()).toEqual(["Was sagst du zu meinem Schlaf?", "Gut."]));
    await ask("Sicher?", { facts: () => "" });
    expect(sent.map((x) => x.includes("## Warum"))).toEqual([true, true, false]);
  });
  it("hat zu jeder Seite und jedem Tag eine passende Frage", () => {
    expect(["schlaf", "wert/hrv", "", "mehr/strap"].map((p) => opinionOf(p, "", "2026-12-31", "2026-12-31"))).toEqual(["Was sagst du zu meinem Schlaf?", "Was sagst du zu meiner HRV?", "Was sagst du zu meinem Tag?", "Was sagst du zu meinem Tag?"]);
    expect(opinionOf("erholung", "", "2026-12-30", "2026-12-31")).toBe("Was sagst du zu meiner Erholung von gestern?");
    expect(opinionOf("training/a", "Laufen", "2026-12-30", "2026-12-31")).toContain("Laufen");
    for (const id of Object.keys(MARKS)) expect(opinionOf(`wert/${id}`, "", "2026-12-31", "2026-12-31")).not.toContain("meinem Tag?");
  });
  it("erkennt einen abgelehnten Schlüssel", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    switchChat("schlaf"); await ask("Hallo", { facts: () => "" });
    expect(chatNow().turns.at(-1)).toMatchObject({ note: BAD_KEY, failed: true });
  });
});

it("übernimmt Antworten aus Tagwaage, ohne eigene zu überschreiben", () => {
  expect(fill(["alkohol"], ["!alkohol", "spaetessen"])).toEqual(expect.arrayContaining(["alkohol", "spaetessen"]));
  expect(fill(["alkohol"], ["!alkohol"])).not.toContain("!alkohol");
});

it("schlägt nur vor, was die Person den Coach fragen würde", () => {
  const next = (q: string) => splitAnswer(`Gut.\nWeiter: ${q}`).next;
  for (const q of ["Brauchst du Tipps?", "Wie fühlst du dich?", "Möchtest du mehr wissen?", "Was hast du heute vor?", "Hast du Schmerzen?", "Hast du gut geschlafen?", "Wie war dein Training?", "Soll ich dir helfen?", "Wie lange möchtest du trainieren?"]) expect(next(q), q).toEqual([]);
  for (const q of ["Hast du Tipps?", "Hast du einen Tipp?", "Hast du noch Ideen?", "Was empfiehlst du?", "Was meinst du damit?", "Wie schlafe ich besser?", "Erklär mir meine HRV", "Soll ich heute trainieren?", "Gib mir Tipps dazu", "Woran erkennst du das?"]) expect(next(q), q).toEqual([q]);
});

it("lässt Antworten nur zu, wenn er etwas gefragt hat, und Nichtssagendes nie", () => {
  const next = (text: string, q: string) => splitAnswer(`${text}\nWeiter: ${q}`).next;
  for (const q of ["Ja, bitte Tipps", "Nein, danke", "Mehr Details", "Danke", "Mehr Details bitte"]) expect([next("Dein Tag war ruhig.", q), next("Willst du Tipps?", q)], q).toEqual([[] , []]);
  expect(next("Dein Tag war ruhig.", "Ja, heute Abend | Ich fühle mich gut | Warum war mein Puls hoch?")).toEqual(["Warum war mein Puls hoch?"]);
  expect(next("Dein Tag war ruhig.\n\n**Trainierst du heute noch?**", "Ja, heute Abend | Nein, ich habe Ruhetag")).toEqual(["Ja, heute Abend", "Nein, ich habe Ruhetag"]);
});
it("führt eine Einordnung aus und stellt sie nach einem Fehler genauso wieder", async () => {
  const sent: string[] = [], card = { title: "Heute Ruhe", text: "Deine HRV liegt tief." };
  vi.stubGlobal("fetch", vi.fn(async (_: string, o: RequestInit) => { sent.push((JSON.parse(String(o.body)) as { messages: { content: string }[] }).messages.at(-1)!.content); return new Response("{}", { status: 500 }); }));
  forgetChats(); switchChat("erholung"); await ask(cardQuestion(card), { facts: () => "" }, false, card);
  expect(chatNow().turns[0]).toMatchObject({ text: "Erklär mir das genauer: Heute Ruhe", card });
  askAgain({ facts: () => "" }); await vi.waitFor(() => expect(sent.length).toBe(2));
  for (const s of sent) expect(s).toContain("Deine HRV liegt tief.");
  vi.unstubAllGlobals(); forgetChats();
});
