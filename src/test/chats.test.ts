import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ask, BAD_KEY, chatNow, draftOf, forgetChats, keepDraft, switchChat } from "../lib/coach";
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
