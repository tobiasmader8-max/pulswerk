import { describe, expect, it } from "vitest";
import { demoData } from "../lib/demo";
import { baseline, buildDays, nightStats, planProgress, recovery, sleepNeed, strainOf, stressOf, tonight, vitals, weekOf, workoutStats, zoneOf, zoneRange, type NightStats } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE, emptyData, Minutes, shiftDay, type Workout } from "../lib/model";
import type { Night } from "../strap/history";

const T0 = new Date(2026, 9, 16).getTime() / 1000;
const night = (start: number, minutes: number): Night => ({ time: start, start, end: start + minutes * 60, stages: [], score: null, heartRate: null, minutes: { tief: 90, leicht: minutes - 200, rem: 90, wach: 20 } });
const stat = (i: number, o: Partial<NightStats> = {}): NightStats => ({ night: night(T0 + i * 86400, 480), asleep: 460, awake: 20, efficiency: 96, hrv: 60, rhr: 50, rhrMeasured: true, breath: 14, spo2: 97, temperature: 33.5, valid: true, ...o });
const usual = Array.from({ length: 14 }, (_, i) => stat(i, { hrv: 58 + (i % 5), rhr: 49 + (i % 3) }));

describe("Erholung", () => {
  it("braucht sieben gültige Nächte", () => {
    expect(baseline([1, 2, 3], 1)).toBeNull();
    expect(recovery(stat(20), usual.slice(0, 6), 480, null)).toMatchObject({ score: null, nights: 6 });
    expect(recovery(stat(14), usual, 480, null).score).not.toBeNull();
  });
  it("bewertet eine übliche Nacht mit rund 80 und eine schlechte klar niedriger", () => {
    const normal = recovery(stat(14), usual, 480, null).score!, bad = recovery(stat(14, { hrv: 32, rhr: 61 }), usual, 480, null).score!;
    expect(normal).toBeGreaterThan(75);
    expect(normal).toBeLessThan(90);
    expect(bad).toBeLessThan(45);
  });
  it("gibt ohne HRV und Puls keinen Wert aus", () => expect(recovery(stat(14, { valid: false }), usual, 480, null).score).toBeNull());
});

describe("Nacht", () => {
  it("findet den Ruhepuls in der ruhigsten halben Stunde", () => {
    const m = new Minutes(), n = night(T0, 480);
    for (let i = 0; i < 480; i++) m.put(T0 + i * 60, i >= 200 && i < 230 ? 45 : 60, 0, true);
    const s = nightStats(n, m, Array.from({ length: 8 }, (_, i) => ({ kind: "hrv" as const, time: T0 + i * 600, value: i ? 50 : 250 })));
    expect(s).toMatchObject({ rhr: 45, hrv: 50, asleep: 460, valid: true, temperature: null });
    expect(nightStats(n, new Minutes(), []).valid).toBe(false);
  });
  it("zählt Nächte mit HRV je Minute auch ohne Minutenpuls, mischt aber keinen fremden Ruhepuls ein", () => {
    const n = { ...night(T0, 480), heartRate: 66 }, hrv = (count: number) => Array.from({ length: count }, (_, i) => ({ kind: "hrv" as const, time: T0 + i * 60, value: 50 }));
    expect(nightStats(n, new Minutes(), hrv(400))).toMatchObject({ valid: true, rhr: 66, rhrMeasured: false });
    expect(nightStats(n, new Minutes(), hrv(60)).valid).toBe(false);
    const old = usual.map((s) => ({ ...s, rhr: 66, rhrMeasured: false }));
    const r = recovery(stat(14), old, 480, null);
    expect(r.score).not.toBeNull();
    expect(r.contributors.map((c) => c.factor)).not.toContain("rhr");
  });
});

describe("Belastung", () => {
  const workout = (o: Partial<Workout> = {}): Workout => ({ id: "1", sport: "run", start: T0 + 36000, end: T0 + 36000 + 1800, pauses: [], hr: Array.from({ length: 360 }, (_, i) => [T0 + 36000 + i * 5, 150]), track: [], distance: null, ...o });
  it("bleibt unter 21 und kennt die Zonengrenzen", () => {
    expect(strainOf(180)).toBeCloseTo(13.3, 1);
    expect(strainOf(1e6)).toBeLessThanOrEqual(21);
    for (let hr = 40; hr <= 200; hr++) {
      const z = zoneOf(hr, 187);
      if (z) { const [lo, hi] = zoneRange(z, 187); expect(hr).toBeGreaterThanOrEqual(lo); if (z < 5) expect(hr).toBeLessThanOrEqual(hi); }
    }
  });
  it("lässt zwischen den Zonen keine Lücke", () => {
    for (let max = 150; max <= 220; max++) for (let z = 1; z < 5; z++) expect(zoneRange(z + 1, max)[0]).toBe(zoneRange(z, max)[1] + 1);
  });
  it("lässt Pausen aus und ergänzt fehlenden Puls aus den Minutenwerten", () => {
    const full = workoutStats(workout(), new Minutes(), DEFAULT_PROFILE, 55), half = workoutStats(workout({ pauses: [[T0 + 36900, T0 + 37800]] }), new Minutes(), DEFAULT_PROFILE, 55);
    expect(half.active).toBe(900);
    expect(half.load).toBeCloseTo(full.load / 2, 5);
    const m = new Minutes();
    for (let i = 0; i < 30; i++) m.put(T0 + 36000 + i * 60, 150, 160, true);
    expect(workoutStats(workout({ hr: [] }), m, DEFAULT_PROFILE, 55)).toMatchObject({ source: "minuten", average: 150, load: expect.closeTo(full.load, 5) });
    expect(workoutStats(workout({ hr: [] }), new Minutes(), DEFAULT_PROFILE, 55)).toMatchObject({ source: null, strain: null, average: null });
  });
  it("zählt erhöhten Puls im Sitzen nicht, Bewegung schon, und nichts doppelt", () => {
    const load = (hr: number, steps: number, minutes: number, w: Workout[] = []) => {
      const d = emptyData();
      for (let i = 0; i < minutes; i++) d.minutes.put(T0 + 36000 + i * 60, hr, steps, true);
      d.workouts = w;
      return buildDays(d, DEFAULT_PROFILE, T0 + 80000).get(dayKey(T0 + 100))!.load;
    };
    expect(load(110, 0, 8)).toBe(0);
    expect(load(110, 100, 30)).toBeGreaterThan(5);
    expect(load(150, 160, 30, [workout()])).toBeCloseTo(workoutStats(workout(), new Minutes(), DEFAULT_PROFILE, 60).load, 5);
  });
});

describe("Übliches, Stress und Plan", () => {
  it("meldet nur ungünstige Abweichungen", () => {
    const state = (o: Partial<NightStats>) => Object.fromEntries(vitals(stat(14, o), usual).map((v) => [v.id, v.state]));
    expect(state({})).toEqual({ hrv: "gut", rhr: "gut", breath: "gut", spo2: "gut", temperature: "gut" });
    expect(state({ hrv: 90, rhr: 40, temperature: 35 })).toMatchObject({ hrv: "gut", rhr: "gut", temperature: "auffällig" });
    expect(state({ hrv: 30, rhr: 66 })).toMatchObject({ hrv: "auffällig", rhr: "auffällig" });
    expect(vitals(stat(3), usual.slice(0, 3)).every((v) => v.state === null)).toBe(true);
  });
  it("teilt Stress ein und lässt Training samt 20 Minuten danach aus", () => {
    const d = emptyData();
    for (let i = 0; i < 100; i++) d.minutes.putStress(T0 + i * 60, i < 60 ? 20 : 80);
    const day = { start: T0, end: T0 + 86400 };
    expect(stressOf(day, d)).toMatchObject({ total: 100, minutes: { niedrig: 60, mittel: 0, hoch: 40 }, now: { value: expect.closeTo(2.4, 5), time: T0 + 99 * 60 } });
    d.workouts = [{ id: "1", sport: "run", start: T0 + 3600, end: T0 + 4800, pauses: [], hr: [], track: [], distance: null }];
    expect(stressOf(day, d)).toMatchObject({ total: 60, minutes: { hoch: 0 } });
    expect(stressOf(day, emptyData()).now).toBeNull();
  });
  it("rechnet Bettzeit und Bedarf", () => {
    const nights = Array.from({ length: 10 }, (_, i) => stat(i, { night: night(T0 + i * 86400 - 3600, 480), asleep: 440 }));
    expect(sleepNeed(nights, 480)).toBe(500);
    expect(tonight(nights, 480)).toEqual({ wake: 420, need: 500, bed: 1320 });
    expect(tonight([], 480)).toBeNull();
  });
  it("zählt die Woche von Montag bis Sonntag", () => {
    expect(weekOf("2026-10-25")).toEqual(["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25"]);
    expect(weekOf("2026-10-19")[0]).toBe("2026-10-19");
    const now = T0 + 20 * 3600, p = planProgress(buildDays(demoData(now), DEFAULT_PROFILE, now), dayKey(now), DEFAULT_PROFILE.plan);
    expect(p.share).toBeGreaterThan(0);
    expect(p.share).toBeLessThanOrEqual(1);
  });
});

describe("Tage", () => {
  it("kommt mit leeren Daten und der Zeitumstellung zurecht", () => {
    expect(buildDays(emptyData(), DEFAULT_PROFILE).size).toBe(1);
    expect(shiftDay("2026-10-24", 1)).toBe("2026-10-25");
    expect(shiftDay("2026-10-25", 1)).toBe("2026-10-26");
    expect(dayKey(dayStart("2026-10-25"))).toBe("2026-10-25");
  });
  it("wertet die Beispieldaten vollständig aus", () => {
    const now = T0 + 20 * 3600, days = [...buildDays(demoData(now), DEFAULT_PROFILE, now).values()], last = days.at(-1)!;
    expect(last.key).toBe(dayKey(now));
    expect(last.recovery!.contributors.map((c) => c.factor)).toEqual(["hrv", "rhr", "sleep", "balance", "temperature", "breath", "load", "spo2"]);
    const scores = days.slice(10).flatMap((d) => d.recovery?.score ?? []);
    expect(Math.min(...scores)).toBeLessThan(60);
    expect(Math.max(...scores)).toBeGreaterThan(75);
    expect(days.some((d) => d.workouts.length)).toBe(true);
  });
});
