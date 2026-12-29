import { beforeEach, describe, expect, it, vi } from "vitest";
import { zoneRange } from "../lib/metrics";
import { loadProfile, saveProfile } from "../lib/profile";

describe("Profil", () => {
  beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) }); });
  it("bringt Zonen mit, auch wenn schon ein älteres Profil gespeichert ist", () => {
    localStorage.setItem("pulswerk.profil", JSON.stringify({ age: 30, maxHr: null, zones: null }));
    const p = loadProfile();
    expect(p).toMatchObject({ age: 30, maxHr: 182 });
    expect([1, 2, 3, 4, 5].map((z) => zoneRange(z, p))).toEqual([[50, 112], [113, 133], [134, 150], [151, 158], [159, 182]]);
  });
  it("behält danach eigene Änderungen, auch das Zurücksetzen", () => {
    saveProfile({ ...loadProfile(), zones: null });
    expect(loadProfile().zones).toBeNull();
    saveProfile({ ...loadProfile(), zones: [100, 120, 140, 155, 170], maxHr: null });
    expect(loadProfile()).toMatchObject({ zones: [100, 120, 140, 155, 170], maxHr: null });
  });
});
