import { describe, expect, it } from "vitest";
import { demoData } from "../lib/demo";
import { baseline, buildDays, nightStats, nightStress, nightStressOf, sleepRhythm, sleepScore, dayNightPulse, pulseDip, planProgress, pulseCurve, pulseTime, goalsOf, restingEnergy, recovery, sleepNeed, strainOf, stressOf, tonight, vitals, weekOf, workoutStats, zoneBounds, zoneOf, zoneRange, type NightStats } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE, emptyData, Minutes, shiftDay, type Workout } from "../lib/model";
import { smooth } from "../lib/smooth";
import { validZones } from "../lib/profile";
import type { Night } from "../strap/history";

const T0 = new Date(2026, 9, 16).getTime() / 1000;
const night = (start: number, minutes: number): Night => ({ time: start, start, end: start + minutes * 60, stages: [], score: null, heartRate: null, minutes: { tief: 90, leicht: minutes - 200, rem: 90, wach: 20 } });
const stat = (i: number, o: Partial<NightStats> = {}): NightStats => ({ night: night(T0 + i * 86400, 480), asleep: 460, awake: 20, efficiency: 96, hrv: 60, rhr: 50, breath: 14, spo2: 97, temperature: 33.5, valid: true, worn: true, ...o });
const usual = Array.from({ length: 14 }, (_, i) => stat(i, { hrv: 58 + (i % 5), rhr: 49 + (i % 3) }));

const slept = { score: 82, earlier: [] };

describe("Erholung", () => {
  it("braucht sieben gültige Nächte", () => {
    expect(baseline([1, 2, 3], 1)).toBeNull();
    expect(recovery(stat(20), usual.slice(0, 6), slept)).toMatchObject({ score: null, nights: 6 });
    expect(recovery(stat(14), usual, slept).score).not.toBeNull();
  });
  it("bewertet eine übliche Nacht mit gut 60 und eine schlechte klar niedriger", () => {
    const normal = recovery(stat(14), usual, slept).score!, bad = recovery(stat(14, { hrv: 32, rhr: 61 }), usual, slept).score!;
    expect(normal).toBeGreaterThan(57);
    expect(normal).toBeLessThan(70);
    expect(bad).toBeLessThan(25);
  });
  it("lässt den Wert nach lauter guten Wochen nicht wegen einer etwas schwächeren Nacht abstürzen", () => {
    const good = Array.from({ length: 33 }, (_, i) => stat(i, { hrv: 98 + ((i * 5) % 11) - 5, rhr: 48 + (i % 3) - 1 })), of = (o: Partial<NightStats>) => recovery(stat(33, o), good, slept).score!;
    expect(of({ hrv: 103, rhr: 47 })).toBeGreaterThan(68);
    expect(of({ hrv: 90, rhr: 49 })).toBeGreaterThan(45);
    expect(of({ hrv: 90, rhr: 49 })).toBeLessThan(62);
    expect(of({ hrv: 70, rhr: 54 })).toBeLessThan(34);
  });
  it("wiegt HRV, Ruhepuls und Schlaf wie 58 zu 24 zu 18", () => {
    const w = Object.fromEntries(recovery(stat(14), usual, slept).contributors.map((c) => [c.factor, c.weight]));
    expect([w.hrv, w.rhr, w.sleep]).toEqual([52, 22, 16]);
  });
  it("nimmt die HRV im Tiefschlaf, sobald sie ein Übliches hat, und zeigt weiter die der Nacht", () => {
    const deep = usual.map((n) => ({ ...n, hrvDeep: n.hrv! + 10 })), of = (hrvDeep: number, past: NightStats[] = deep) => recovery(stat(14, { hrvDeep }), past, slept);
    expect(of(45).score!).toBeLessThan(of(72).score! - 25);
    expect(of(45).contributors[0].value).toBe(60);
    // Ohne eigene Vergangenheit dieser Reihe zählt die gewöhnliche HRV, sonst sähe jeder Wert auffällig aus.
    expect(of(45, usual).score).toBe(of(72, usual).score);
  });
  it("gibt ohne HRV und Puls keinen Wert aus", () => expect(recovery(stat(14, { valid: false }), usual, slept).score).toBeNull());
});

describe("Schlafwert und Muskelarbeit", () => {
  const good = { asleep: 480, need: 480, deep: 80, rem: 125, dip: 32, efficiency: 95, rhythm: 90 };
  it("zieht für jeden Mangel Punkte ab", () => {
    expect(sleepScore(good)).toBe(100);
    // Mehr als das Ziel bringt nichts dazu.
    expect(sleepScore({ ...good, asleep: 600, deep: 140, rem: 200, dip: 45, efficiency: 100, rhythm: 100 })).toBe(100);
    expect(sleepScore({ ...good, asleep: 420 })).toBe(89);
    expect(sleepScore({ ...good, deep: 34 })).toBe(91);
    expect(sleepScore({ ...good, dip: 16 })).toBe(88);
    expect(sleepScore({ ...good, rem: 60 })).toBe(97);
    expect(sleepScore({ ...good, rhythm: 50 })).toBe(75);
    // Die ganze Skala: Zwei Stunden Schlaf mit wenig Tiefschlaf ergeben fast nichts.
    expect(sleepScore({ ...good, asleep: 120, deep: 25, rem: 15, rhythm: 60 })).toBeLessThan(5);
    for (let a = 0; a < 480; a++) { const step = sleepScore({ ...good, asleep: a + 1 }) - sleepScore({ ...good, asleep: a }); expect(step).toBeGreaterThanOrEqual(0); expect(step).toBeLessThanOrEqual(1); }
    // Fehlt eine Messung, gilt eine übliche Nacht, keine perfekte.
    expect(sleepScore({ ...good, dip: null, rem: null, rhythm: null })).toBe(90);
  });
  it("misst den Pulsabfall ohne Aktivitäten und Wachphasen", () => {
    const start = T0, n: Night = { ...night(start, 480), stages: [{ kind: "leicht", start, end: start + 7 * 3600 }, { kind: "wach", start: start + 7 * 3600, end: start + 8 * 3600 }] }, m = new Minutes();
    for (let t = start - 16 * 3600; t < n.end; t += 60) m.put(t, t < start - 10 * 3600 ? 80 : t < start - 9 * 3600 ? 160 : t < start ? 80 : t < start + 7 * 3600 ? 60 : 90, 0, true);
    const run: Workout = { id: "x", sport: "run", start: start - 10 * 3600, end: start - 9 * 3600, pauses: [], hr: [], track: [], distance: null }, s = nightStats(n, m, []);
    expect(dayNightPulse(s, start - 16 * 3600, m, [run])).toEqual({ awake: 80, asleep: 60 });
    expect(dayNightPulse(s, start - 3 * 3600, m, [run])).toEqual({ awake: null, asleep: 60 });
    // Der Bezug ist der Schnitt mehrerer Tage, ein Tag ohne Puls stört nicht.
    expect(pulseDip([{ awake: 80, asleep: 60 }, { awake: null, asleep: 60 }])).toBe(25);
    expect([pulseDip([{ awake: 80, asleep: null }]), pulseDip([{ awake: null, asleep: 60 }]), pulseDip([])]).toEqual([null, null, null]);
  });
  it("wiegt HRV im Tiefschlaf dreifach und lässt Wachzeit weg", () => {
    const n: Night = { ...night(T0, 120), stages: [{ kind: "tief", start: T0, end: T0 + 1800 }, { kind: "leicht", start: T0 + 1800, end: T0 + 5400 }, { kind: "wach", start: T0 + 5400, end: T0 + 7200 }] };
    const s = nightStats(n, new Minutes(), Array.from({ length: 120 }, (_, i) => ({ kind: "hrv" as const, time: T0 + i * 60, value: i < 30 ? 80 : i < 90 ? 50 : 190 })));
    expect(s.hrvDeep).toBeCloseTo((30 * 3 * 80 + 60 * 50) / 150, 5);
  });
  it("rechnet bei Kraft Muskelarbeit dazu, aber nur mit Puls und höchstens 90 Minuten", () => {
    const w = (sport: string, min: number, hr = true): Workout => ({ id: "x", sport, start: T0, end: T0 + min * 60, pauses: [], hr: hr ? Array.from({ length: min * 6 }, (_, i) => [T0 + i * 10, 110] as [number, number]) : [], track: [], distance: null }), load = (...a: Parameters<typeof w>) => workoutStats(w(...a), new Minutes(), DEFAULT_PROFILE, 60).load;
    expect(load("strength", 60) - load("run", 60)).toBeCloseTo(36, 5);
    expect(load("strength", 180) - load("run", 180)).toBeCloseTo(54, 5);
    expect(load("strength", 60, false)).toBe(0);
  });
});

describe("Kalorien", () => {
  const p = { ...DEFAULT_PROFILE, age: 30, weight: 75, sex: "m" as const };
  it("rechnet den Grundumsatz nach Schofield und braucht dafür ein Profil", () => {
    expect(restingEnergy(p)! * 1440).toBeCloseTo(11.472 * 75 + 873.1, 5);
    expect(restingEnergy(DEFAULT_PROFILE)).toBeNull();
  });
  it("liegt am vollen Tag über dem Grundumsatz und zählt heute nur bis jetzt", () => {
    const now = T0 + 12 * 3600, days = [...buildDays(demoData(now), p, now).values()], full = days.at(-2)!, today = days.at(-1)!;
    expect(full.kcal!).toBeGreaterThan(1733);
    expect(full.kcal!).toBeLessThan(4500);
    expect(today.kcal!).toBeGreaterThan(866);
    expect(today.kcal!).toBeLessThan(full.kcal!);
    expect([...buildDays(demoData(now), DEFAULT_PROFILE, now).values()].every((d) => d.kcal === null)).toBe(true);
  });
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
    expect(nightStats(n, new Minutes(), hrv(400))).toMatchObject({ valid: true, rhr: null });
    expect(nightStats(n, new Minutes(), hrv(60)).valid).toBe(false);
    const old = usual.map((s) => ({ ...s, rhr: null }));
    const r = recovery(stat(14), old, slept);
    expect(r.score).not.toBeNull();
    expect(r.contributors.map((c) => c.factor)).not.toContain("rhr");
  });
});

describe("Werte vom Strap", () => {
  const nights = Array.from({ length: 12 }, (_, i) => ({ ...night(T0 + i * 86400 - 3600, 480), heartRate: 66, score: 71 }));
  const at = (i: number) => dayStart(dayKey(T0 + i * 86400));
  it("nimmt für den ganzen Verlauf eine Quelle und nie den Durchschnittspuls", () => {
    const d = { ...emptyData(), nights, samples: nights.flatMap((_, i) => (i === 5 ? [] : [{ kind: "strapRhr" as const, time: at(i), value: 50 + (i % 2) }, { kind: "strapHrv" as const, time: at(i), value: 60 }, { kind: "strapScore" as const, time: at(i), value: 77 }])) };
    for (let i = 0; i < 480; i++) d.minutes.put(nights[11].start + i * 60, 44, 0, true);
    const days = [...buildDays(d, DEFAULT_PROFILE, T0 + 11 * 86400 + 60000).values()];
    expect(days.map((x) => x.sleep!.rhr)).toEqual([50, 51, 50, 51, 50, null, 50, 51, 50, 51, 50, 51]);
    expect(days.at(-1)).toMatchObject({ strapScore: 77, sleepScore: 87 });
    expect(days.map((x) => x.recovery!.score !== null)).toEqual([...Array(8).fill(false), true, true, true, true]);
    // Ohne Werte vom Strap zählt die eigene Messung, Nächte ohne Messung bleiben leer.
    const own = [...buildDays({ ...d, samples: [] }, DEFAULT_PROFILE, T0 + 11 * 86400 + 60000).values()];
    expect(own.map((x) => x.sleep!.rhr)).toEqual([...Array(11).fill(null), 44]);
  });
  it("gibt für lange, unruhige Nächte keine 100", () => {
    const n = { ...night(T0, 600), score: null, minutes: { tief: 60, leicht: 380, rem: 60, wach: 100 } }, d = { ...emptyData(), nights: [n] };
    const day = buildDays(d, DEFAULT_PROFILE, T0 + 60000).get(dayKey(n.end))!;
    expect(day.covered).toBe(104);
    // Der Bedarf ist gedeckt, wenig Tiefschlaf und REM und 100 Minuten wach kosten trotzdem.
    expect(day.sleepScore).toBe(82);
  });
  it("zählt nur die Phasen dieser Nacht und lässt Nächte auf dem Tisch weg", () => {
    const n: Night = { ...night(T0, 480), stages: [{ kind: "leicht", start: T0, end: T0 + 300 * 60 }, { kind: "wach", start: T0 + 300 * 60, end: T0 + 480 * 60 }] }, m = new Minutes();
    expect(nightStats(n, m, [])).toMatchObject({ asleep: 300, awake: 180, worn: true });
    for (let i = 0; i < 60; i++) m.putTemperature(T0 + i * 60, 24);
    expect(nightStats(n, m, []).worn).toBe(false);
  });
});

describe("Glättung", () => {
  it("beruhigt den Verlauf, hält das Mittel und lässt Lücken stehen", () => {
    const raw = Array.from({ length: 480 }, (_, i): [number, number] => [T0 + i * 60, 60 + (i % 2 ? 15 : -15)]).filter((_, i) => i < 200 || i > 300), s = smooth(raw);
    for (const [, v] of s) expect(Math.abs(v - 60)).toBeLessThan(2);
    expect(s.some(([t]) => t > T0 + 210 * 60 && t < T0 + 290 * 60)).toBe(false);
  });
});

describe("Belastung", () => {
  const workout = (o: Partial<Workout> = {}): Workout => ({ id: "1", sport: "run", start: T0 + 36000, end: T0 + 36000 + 1800, pauses: [], hr: Array.from({ length: 360 }, (_, i) => [T0 + 36000 + i * 5, 150]), track: [], distance: null, ...o });
  it("bleibt unter 21 und kennt die Zonengrenzen", () => {
    expect(strainOf(180)).toBeCloseTo(13.3, 1);
    expect(strainOf(1e6)).toBeLessThanOrEqual(21);
    for (let hr = 40; hr <= 200; hr++) {
      const p = { ...DEFAULT_PROFILE, maxHr: 187 }, z = zoneOf(hr, zoneBounds(p));
      if (z) { const [lo, hi] = zoneRange(z, p); expect(hr).toBeGreaterThanOrEqual(lo); if (z < 5) expect(hr).toBeLessThanOrEqual(hi); }
    }
  });
  it("lässt zwischen den Zonen keine Lücke", () => {
    for (let max = 150; max <= 220; max++) for (let z = 1; z < 5; z++) { const p = { ...DEFAULT_PROFILE, maxHr: max }; expect(zoneRange(z + 1, p)[0]).toBe(zoneRange(z, p)[1] + 1); }
  });
  it("zählt kurze Spitzen in der richtigen Zone statt im Minutenmittel", () => {
    // Jede Minute 30 Sekunden mit 170 und 30 mit 110: Im Mittel 140, dort war der Puls nie.
    const p = { ...DEFAULT_PROFILE, zones: [100, 120, 134, 151, 159] }, w = workout({ hr: Array.from({ length: 1800 }, (_, i) => [T0 + 36000 + i, i % 60 < 30 ? 170 : 110]) }), s = workoutStats(w, new Minutes(), p, 55);
    expect(s.zones).toEqual([0, 15, 0, 0, 0, 15]);
    expect(s.average).toBe(140);
    const c = pulseCurve(w, s.hr);
    expect([c.step, c.values.length, Math.max(...c.values.map((v) => v ?? 0)), Math.min(...c.values.map((v) => v ?? 999))]).toEqual([6, 300, 170, 110]);
  });
  it("zählt jede Messung genau bis zur nächsten und ergänzt nur echte Lücken", () => {
    const s = T0 + 36000, w = workout({ end: s + 300, hr: [[s, 120], [s + 3, 150], [s + 10, 160], [s + 200, 170], [s + 210, 100]], pauses: [[s + 202, s + 205]] }), m = new Minutes();
    for (let i = 0; i < 5; i++) m.put(s + i * 60, 130 + i, 0, true);
    // 160 gilt nur für seine Sekunde, dann bis Sekunde 200 die Minutenwerte. Nach Sekunde 210 fehlt mehr als eine Minute.
    expect([...pulseTime(w, m)].sort((a, b) => a[0] - b[0])).toEqual([[100, 1], [120, 3], [130, 49], [131, 60], [132, 60], [133, 20 + 29], [134, 60], [150, 7], [160, 1], [170, 7]]);
  });
  it("füllt fehlende Minuten der Kurve mit Minutenwerten und lässt Aussetzer frei", () => {
    const w = workout({ end: T0 + 36000 + 180, hr: [...Array.from({ length: 60 }, (_, i) => [T0 + 36000 + i, 120] as [number, number]), ...Array.from({ length: 30 }, (_, i) => [T0 + 36120 + i, 140] as [number, number])] });
    const { step, values } = pulseCurve(w, [120, 131, 140]);
    expect([step, values[0], values[12], values[24], values[35]]).toEqual([5, 120, 131, 140, null]);
    expect(pulseCurve(workout({ hr: [] }), [99, null])).toEqual({ step: 60, values: [99, null] });
  });
  it("rechnet mit eigenen Zonen", () => {
    const p = { ...DEFAULT_PROFILE, zones: [100, 120, 140, 151, 170] };
    expect(workoutStats(workout(), new Minutes(), p, 55)).toMatchObject({ zones: [0, 0, 0, 30, 0, 0], hard: 0 });
    // Die harte Hälfte zählt bei gleicher Zeit mehr als die Hälfte der Belastung.
    const mixed = workoutStats(workout({ hr: Array.from({ length: 360 }, (_, i) => [T0 + 36000 + i * 5, i < 180 ? 130 : 165]) }), new Minutes(), p, 55);
    expect(mixed.zones).toEqual([0, 0, 15, 0, 15, 0]);
    expect(mixed.hard).toBeGreaterThan(0.6);
    expect([zoneRange(3, p), zoneRange(5, p)]).toEqual([[140, 150], [170, 190]]);
    expect([validZones(p.zones), validZones([100, 100, 120, 130, 140]), validZones([1, 2, 3]), validZones(null)]).toEqual([true, false, false, false]);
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
  it("nimmt die Zonenzeiten des Straps nur, wenn Grenzen und Größenordnung passen", () => {
    const p = { ...DEFAULT_PROFILE, zones: [100, 120, 140, 151, 170] }, zones = (limits: number[], seconds: number[]) => { const s = workoutStats(workout({ strap: { active: null, kcal: null, zones: { limits, seconds } } }), new Minutes(), p, 55); return [s.zonesFromStrap, s.zones[3], s.zones[2]]; };
    const good = [0, 0, 20, 1780, 0, 0];
    expect(zones([99, 119, 139, 150, 169, 190], good)).toEqual([true, 1780 / 60, 20 / 60]);
    expect(zones([100, 120, 140, 151, 170], good.slice(1))).toEqual([true, 1780 / 60, 20 / 60]);
    // Andere Grenzen, vertauschte Reihenfolge, Prozent statt Sekunden, falsche Anzahl.
    for (const [l, s] of [[[99, 119, 139, 155, 169], good], [[100, 120, 140, 151, 170], [...good].reverse()], [[100, 120, 140, 151, 170], [0, 0, 1, 99, 0, 0]], [[100, 120, 140, 151, 170], [1800]]]) expect(zones(l, s)).toEqual([false, 30, 0]);
  });
  it("zählt von angebrochenen Minuten am Rand einer Aktivität nur den Rest", () => {
    const d = emptyData(), s = T0 + 36000, w = workout({ start: s + 600 + 30, end: s + 1200 + 15, hr: Array.from({ length: 117 }, (_, i) => [s + 630 + i * 5, 150]) });
    for (let i = 0; i < 30; i++) d.minutes.put(s + i * 60, 150, 160, true);
    d.workouts = [w];
    expect(buildDays(d, DEFAULT_PROFILE, T0 + 80000).get(dayKey(T0 + 100))!.zones.reduce((a, b) => a + b, 0)).toBeCloseTo(30, 5);
  });
  it("nimmt die HRV aus den einzelnen Messungen, wenn sie den gerundeten Nachtwert bestätigen", () => {
    const end = T0 + 6 * 3600, start = end - 8 * 3600;
    const samples = Array.from({ length: 10 }, (_, i) => ({ kind: "hrv" as const, time: start + 600 + i * 1800, value: i < 4 ? 52 : 51 }));
    expect([51, 60].map((hrv) => nightStats(night(start, 480), new Minutes(), samples, { hrv }).hrv)).toEqual([51.4, 60]);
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
    const hrv = vitals(stat(14), usual).find((v) => v.id === "hrv")!.range!, spread = (hrv[1] - hrv[0]) / 4;
    expect([0.9, 1.5, 2.1].map((z) => state({ hrv: (hrv[0] + hrv[1]) / 2 - z * spread }).hrv)).toEqual(["gut", "rand", "auffällig"]);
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
    expect(sleepNeed(nights, 480)).toEqual({ goal: 480, debt: 20, strain: 0, nap: 0, total: 500 });
    // Belastung 14 kostet 27 Minuten mehr, ruhige Tage nichts, die höchste mögliche 73.
    expect([sleepNeed(nights, 480, 14).total, sleepNeed(nights, 480, 6).total, sleepNeed(nights, 480, 21).total]).toEqual([527, 500, 573]);
    expect(tonight(nights, 480)).toMatchObject({ wake: 420, asleep: 470, bed: 1350, later: 30 });
    expect(tonight(nights, 480, 14, 360, 0.5)).toMatchObject({ wake: 360, usualWake: 420, asleep: 264, bed: 55 });
    expect(tonight([], 480)).toBeNull();
  });
  it("zählt die Woche von Montag bis Sonntag", () => {
    expect(weekOf("2026-10-25")).toEqual(["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25"]);
    expect(weekOf("2026-10-19")[0]).toBe("2026-10-19");
    const now = T0 + 20 * 3600, days = buildDays(demoData(now), DEFAULT_PROFILE, now), p = planProgress(days, dayKey(now), goalsOf(DEFAULT_PROFILE, days)), none = new Map();
    expect([goalsOf({ ...DEFAULT_PROFILE, sleepGoal: 500 }, none).sleep, goalsOf({ ...DEFAULT_PROFILE, plan: { ...DEFAULT_PROFILE.plan, sleep: 400 } }, none).sleep]).toEqual([500, 400]);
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
    expect(last.recovery!.contributors.map((c) => c.factor)).toEqual(["hrv", "rhr", "sleep", "temperature", "breath", "spo2"]);
    const scores = days.slice(10).flatMap((d) => d.recovery?.score ?? []);
    expect(Math.min(...scores)).toBeLessThan(60);
    expect(Math.max(...scores)).toBeGreaterThan(75);
    expect(days.some((d) => d.workouts.length)).toBe(true);
  });
});

describe("Schlafkonstanz und Stress im Schlaf", () => {
  const night = (back: number, late = 0, length = 480) => { const start = new Date(2026, 5, 20 - back, 23, late).getTime() / 1000; return { night: { start, end: start + length * 60 } } as NightStats; };
  it("misst, wie ähnlich die Schlafzeiten den vier Nächten davor sind", () => {
    const before = [4, 3, 2, 1].map((b) => night(b));
    expect(sleepRhythm(night(0), before)).toBe(100);
    // Eine Stunde später ins Bett und auf: zwei von 24 Stunden anders.
    expect(sleepRhythm(night(0, 60), before)).toBe(83);
    expect(sleepRhythm(night(0), before.slice(-2))).toBeNull();
    expect(sleepRhythm(night(0), [9, 8, 7, 6].map((b) => night(b)))).toBeNull();
  });
  it("mittelt den Stress der Nacht je fünf Minuten und lässt Lücken aus", () => {
    const n = night(0), m = new Minutes();
    for (let i = 0; i < 40; i++) m.putStress(n.night.start + i * 60, i < 10 ? 80 : 20);
    expect(nightStress(nightStressOf(n, m))).toEqual({ niedrig: 75, mittel: 0, hoch: 25 });
    expect(nightStress(nightStressOf(n, new Minutes()))).toBeNull();
  });
  it("teilt den Stress der Nacht wie der Stressmonitor", () => {
    // 1 von 3 sind 33,3 von 100, 2 von 3 sind 66,7.
    expect(nightStress([10, 33, 34, 66, 67, 90, 90, 10])).toEqual({ niedrig: 37.5, mittel: 25, hoch: 37.5 });
  });
});
