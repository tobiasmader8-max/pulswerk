import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ask, askAgain, BAD_KEY, chatNow, draftOf, forgetChats, keepDraft, splitAnswer, switchChat } from "../lib/coach";
import { opinionOf } from "../lib/focus";
import { MARKS } from "../views/marks";
import { fill } from "../lib/meals";

const answer = (text: string) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`, { status: 200 });
const texts = () => chatNow().turns.map((t) => t.text);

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
  for (const q of ["Hast du Tipps?", "Hast du einen Tipp?", "Hast du noch Ideen?", "Was empfiehlst du?", "Was meinst du damit?", "Wie schlafe ich besser?", "Ja, heute Abend", "Soll ich heute trainieren?", "Gib mir Tipps dazu", "Woran erkennst du das?"]) expect(next(q), q).toEqual([q]);
});
