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
  it("macht aus der alten Vorgabe von 7 Stunden das Schlafziel, eigene Werte bleiben", () => {
    const plan = { steps: 8000, sleep: 420, zone: 150, strength: 2 };
    localStorage.setItem("pulswerk.profil", JSON.stringify({ version: 2, zones: null, plan }));
    expect(loadProfile()).toMatchObject({ zones: null, plan: { sleep: null } });
    localStorage.setItem("pulswerk.profil", JSON.stringify({ version: 2, plan: { ...plan, sleep: 450 } }));
    expect(loadProfile().plan.sleep).toBe(450);
    saveProfile({ ...loadProfile(), plan: { ...plan, sleep: 420 } });
    expect(loadProfile().plan.sleep).toBe(420);
  });
  it("behält danach eigene Änderungen, auch das Zurücksetzen", () => {
    saveProfile({ ...loadProfile(), zones: null });
    expect(loadProfile().zones).toBeNull();
    saveProfile({ ...loadProfile(), zones: [100, 120, 140, 155, 170], maxHr: null });
    expect(loadProfile()).toMatchObject({ zones: [100, 120, 140, 155, 170], maxHr: null });
  });
});
