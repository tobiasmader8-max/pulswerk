import { describe, expect, it } from "vitest";
import { influences } from "../lib/habits";
import { bandOf, buildDays, NORMAL, ownNeed, profileAt, keepPast, recovery, strainTarget, tonight, type Day, type NightStats } from "../lib/metrics";
import { demoData } from "../lib/demo";
import { DEFAULT_PROFILE, dayKey, dayStart, emptyData, shiftDay, type DayKey } from "../lib/model";
import { signsOf } from "../lib/signs";

/** Simulierte Nächte mit festem Zufall, damit die Eichung bei jedem Lauf dieselbe ist. */
let seed = 7;
const u = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const g = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
const T0 = dayStart("2026-01-01");
type Off = Partial<{ hrv: number; rhr: number; asleep: number; temp: number; breath: number; spo2: number; score: number }>;
const night = (i: number, o: Off = {}): NightStats => {
  const start = T0 + i * 86400 - 3600, asleep = o.asleep ?? 440;
  return { night: { time: 0, start, end: start + (asleep + 25) * 60, stages: [], score: o.score ?? 70, heartRate: null, minutes: { tief: 80, leicht: asleep - 180, rem: 100, wach: 25 } }, asleep, awake: 25, efficiency: 94, hrv: o.hrv ?? 60, rhr: o.rhr ?? 50, breath: o.breath ?? 14.5, spo2: o.spo2 ?? 96, temperature: o.temp ?? 34, valid: true, worn: true };
};
/** Eine zufällige Nacht. HRV, Ruhepuls und Schlafwert hängen wie im echten Leben teilweise zusammen. */
const random = (i: number) => { const f = g(); return night(i, { hrv: Math.exp(Math.log(60) + 0.14 * (0.8 * f + 0.6 * g())), rhr: 50 - 2 * (0.7 * f + 0.7 * g()), asleep: Math.round(445 + 45 * g()), temp: 34 + 0.25 * g(), breath: 14.5 + 0.4 * g(), spo2: 96 + 0.6 * g(), score: Math.max(0, Math.min(100, Math.round(70 + 13.6 * (0.4 * f + 0.9 * g())))) }); };

/** Der Schlafwert steht hier in `night.score`. */
const slept = (n: NightStats, past: NightStats[]) => ({ score: n.night.score!, earlier: past.map((x) => x.night.score!) });

describe("Eichung der Erholung", () => {
  const past = Array.from({ length: 60 }, (_, i) => night(i, { hrv: Math.exp(Math.log(60) + 0.07 * ((i % 7) - 3)), rhr: 50 + ((i % 5) - 2) * 1.4 })), of = (o: Off) => recovery(night(60, o), past, slept(night(60, o), past)).score!;
  it("nutzt die ganze Skala", () => {
    const list = Array.from({ length: 1500 }, (_, i) => random(i)), scores = list.slice(60).map((n, i) => recovery(n, list.slice(i, i + 60), slept(n, list.slice(i, i + 60))).score!).sort((a, b) => a - b), share = (b: string) => scores.filter((s) => bandOf(s) === b).length / scores.length;
    if (import.meta.env.VITE_ZEIGEN) console.log(share("gut"), share("mittel"), share("niedrig"), scores[scores.length >> 1], scores[Math.floor(scores.length * 0.05)], scores[Math.floor(scores.length * 0.95)], { normal: of({}), hrv52: of({ hrv: 52 }), hrv48: of({ hrv: 48 }), hrv44: of({ hrv: 44 }), hrv32: of({ hrv: 32 }), rhr54: of({ rhr: 54 }), beides: of({ hrv: 48, rhr: 54 }), schlaf5: of({ asleep: 300, score: 55 }), schlaf4: of({ asleep: 240, score: 31 }), gut: of({ hrv: 72, rhr: 48, score: 87 }) });
    expect(Math.abs(scores[scores.length >> 1] - NORMAL)).toBeLessThan(6);
    expect(share("gut")).toBeGreaterThan(0.15); expect(share("gut")).toBeLessThan(0.5);
    expect(share("niedrig")).toBeGreaterThan(0.06); expect(share("niedrig")).toBeLessThan(0.35);
  });
  it("lässt eine etwas wärmere Haut oder schnellere Atmung eine gute Nacht nicht verderben", () => {
    const old = Array.from({ length: 40 }, (_, i) => night(i, { hrv: 100 + ((i % 5) - 2) * 4, rhr: 47 + ((i % 3) - 1), breath: 14 + ((i % 5) - 2) * 0.3, temp: 34 + ((i % 7) - 3) * 0.15, score: 80 + (i % 5) * 3 })), at = (o: Off) => { const n = night(40, { hrv: 104, rhr: 46, breath: 14, score: 85, ...o }); return recovery(n, old, slept(n, old)).score!; };
    expect(at({}) - at({ temp: 35 })).toBeLessThan(8);
    expect(at({}) - at({ breath: 14.8 })).toBeLessThan(8);
    expect(at({}) - at({ breath: 16 })).toBeGreaterThan(15);
    // Mit sehr guter HRV und tiefem Ruhepuls: Eine Temperatur knapp zwei Streuungen daneben kostet wenig, ein Fieber viel.
    const top = { hrv: 125, rhr: 44 };
    expect(at(top)).toBeGreaterThan(88);
    expect(at(top) - at({ ...top, temp: 34.84 })).toBeLessThan(4);
    expect(at({ ...top, temp: 35.5 })).toBeLessThan(60);
  });
  it("erkennt schlechte Nächte", () => {
    expect(Math.abs(of({}) - NORMAL)).toBeLessThan(5);
    expect(bandOf(of({ hrv: 32 }))).toBe("niedrig");
    expect(bandOf(of({ hrv: 44, rhr: 54 }))).toBe("niedrig");
    expect(bandOf(of({ asleep: 240, score: 31 }))).toBe("mittel");
    expect(of({ asleep: 240, score: 31 })).toBeLessThan(of({}) - 6);
    expect(bandOf(of({ hrv: 72, rhr: 48, score: 87 }))).toBe("gut");
  });
});

describe("Zufall", () => {
  /** 95 Tage, an denen nichts mit irgendetwas zusammenhängt. */
  const chance = () => {
    const days = new Map<DayKey, Day>(), until = "2026-06-01";
    for (let i = 95; i >= 0; i--) {
      const key = shiftDay(until, -i), train = u() < 0.55, hard = train ? 10 + 25 * u() : 2 * u(), sport = train ? ["run", "bike", "strength", "climb"][Math.floor(u() * 4)] : null, start = dayStart(key), n = random(0);
      n.night.start = start - 3600 + 2700 * g(); n.night.end = n.night.start + (n.asleep + 25) * 60;
      days.set(key, { key, start, end: start + 86400, seen: 1200, sleep: n, steps: Math.round(4000 + (train ? 5000 : 2000) * u() + 2500 * u()), strain: 5 + 6 * u(), zones: [0, 40, 20, 10, hard * 0.6, hard * 0.4], workouts: sport ? [{ workout: { sport, start: start + 61200, end: start + 64800 }, stats: {} }] : [], sleepScore: Math.round(80 + 8 * g()), recovery: { score: Math.round(60 + 18 * g()), contributors: [], nights: 60 } } as unknown as Day);
    }
    return days;
  };
  it("meldet höchstens in fünf von hundert Fällen einen Einfluss, den es nicht gibt", () => {
    const runs = 300; let any = 0, bell = 0;
    for (let k = 0; k < runs; k++) { const days = chance(); if (influences(days, emptyData(), "2026-06-01").some((e) => e.sure.recovery || e.sure.sleep || (e.sure.strain && e.id !== "belastung"))) any++; for (let i = 0; i < 20; i++) if (signsOf(days.get(shiftDay("2026-06-01", -i))!, days).length) bell++; }
    if (import.meta.env.VITE_ZEIGEN) console.log("Zufall", any / runs, "Frühzeichen je Tag", bell / runs / 20);
    expect(any / runs).toBeLessThanOrEqual(0.05);
    expect(bell / runs / 20).toBeLessThan(0.01);
  // Auf dem langsamen Mac, der die App baut, dauern die 300 Durchgänge fast zehn Sekunden.
  }, 60_000);
  it("findet einen echten Einfluss trotzdem", () => {
    let found = 0;
    for (let k = 0; k < 20; k++) {
      const days = chance(), list = [...days.values()];
      list.forEach((d, i) => { const was = list[i - 1]; if (was?.workouts.some((w) => w.workout.sport === "climb")) { d.sleep!.hrv! *= 0.8; d.sleep!.rhr! += 3; d.recovery!.score! -= 25; } });
      if (influences(days, emptyData(), "2026-06-01").find((e) => e.id === "sport-climb")?.clear) found++;
    }
    if (import.meta.env.VITE_ZEIGEN) console.log("gefunden", found, "von 20");
    expect(found).toBeGreaterThan(15);
  }, 60_000);
});

describe("Frühe Zeichen", () => {
  const days = (last: Off[]) => new Map(Array.from({ length: 40 }, (_, i) => { const key = shiftDay("2026-01-01", i), o = i >= 38 ? last[i - 38] : { hrv: 60 + ((i % 5) - 2) * 3, rhr: 50 + ((i % 3) - 1) * 1.5 }; return [key, { key, sleep: night(i, o) } as Day]; })), of = (last: Off[]) => { const d = days(last); return signsOf([...d.values()].at(-1)!, d).map((s) => s.id); };
  it("melden sich erst, wenn mehrere Werte zwei Nächte lang abweichen", () => {
    expect(of([{ rhr: 56, temp: 34.6 }, { rhr: 57, temp: 34.7 }])).toEqual(["rhr", "temperature"]);
    expect(of([{}, { rhr: 57, temp: 34.7 }])).toEqual([]);
    expect(of([{ rhr: 56 }, { rhr: 57 }])).toEqual([]);
    expect(of([{ rhr: 56 }, { temp: 34.7 }])).toEqual([]);
  });
});

describe("Alte Tage", () => {
  const now = new Date(2026, 11, 30, 18, 40).getTime() / 1000, today = dayKey(now), p = { ...DEFAULT_PROFILE, age: 30, weight: 78, maxHr: 182, zones: [50, 113, 134, 151, 159] }, data = demoData(now, 45), base = buildDays(data, p, now), old = (m: Map<DayKey, Day>) => [...m.values()].filter((d) => d.key < today).map((d) => [d.key, d.strain, d.zones]);
  it("ändern sich durch einen neuen Höchstpuls nicht", () => {
    const next = keepPast(p, { ...p, maxHr: 192, zones: null }, today), fresh = buildDays(data, next, now);
    expect(old(fresh)).toEqual(old(base));
    expect([profileAt(next, shiftDay(today, -1)).maxHr, profileAt(next, today).maxHr]).toEqual([182, 192]);
    // Ein zweites Mal am selben Tag bleibt, was bis gestern galt.
    expect(keepPast(next, { ...next, maxHr: 188 }, today).past).toEqual(next.past);
    // Die erste Angabe ersetzt nur die Vorgabe.
    expect(keepPast(DEFAULT_PROFILE, p, today).past).toBeUndefined();
  });
  it("ändern sich durch spätere Nächte nicht", () => {
    const cut = now - 10 * 86400, earlier = buildDays({ ...data, nights: data.nights.filter((n) => n.end < cut), workouts: data.workouts.filter((w) => w.end < cut) }, p, cut), last = dayKey(cut);
    for (const d of earlier.values()) if (d.key < last) expect([d.key, d.strain, d.recovery?.score, d.need]).toEqual([d.key, base.get(d.key)!.strain, base.get(d.key)!.recovery?.score, base.get(d.key)!.need]);
  });
});

describe("Ziel, Bedarf und Bettzeit", () => {
  const weeks = (load: number) => new Map(Array.from({ length: 28 }, (_, i) => { const key = shiftDay("2026-05-31", -i); return [key, { key, strain: 5, load, seen: 1200, workouts: [] } as unknown as Day]; }));
  it("folgt den letzten vier Wochen", () => {
    const at = (score: number, load: number) => strainTarget(score, "2026-06-01", weeks(load));
    expect(at(80, 40)[1]).toBeLessThan(at(80, 130)[1]);
    for (const load of [0, 40, 130, 300, 600]) { const [hi, mid, low] = [80, 50, 20].map((s) => at(s, load)); expect(hi[1]).toBeLessThanOrEqual(18); expect(hi[1]).toBeGreaterThanOrEqual(mid[1]); expect(mid[1]).toBeGreaterThanOrEqual(low[1]); for (const [a, b] of [hi, mid, low]) expect(b - a).toBeGreaterThanOrEqual(3); }
    // Zwei sehr harte Tage davor senken das Ziel spürbar, aber nie auf das eines schlechten Tages.
    const tired = weeks(130); for (const k of ["2026-05-31", "2026-05-30"]) tired.set(k, { ...tired.get(k)!, load: 400 });
    const after = strainTarget(76, "2026-06-01", tired);
    expect(after[0]).toBeLessThan(at(76, 130)[0]); expect(after[0]).toBeGreaterThanOrEqual(9);
    expect(strainTarget(85, "2026-06-01", new Map())).toEqual([14, 18]);
    // Auch innerhalb einer Farbe folgt das Ziel dem Wert, und nie sinkt es bei besserer Erholung.
    for (const load of [40, 80, 130, 300]) { const all = Array.from({ length: 101 }, (_, i) => at(i, load)); all.slice(1).forEach(([a, b], i) => { expect(a).toBeGreaterThanOrEqual(all[i][0]); expect(b).toBeGreaterThanOrEqual(all[i][1]); }); }
    expect(at(66, 130)).not.toEqual(at(36, 130));
  });
  it("rechnet den Schlafbedarf erst ab 30 Nächten selbst aus", () => {
    const nights = Array.from({ length: 40 }, (_, i) => night(i, { asleep: i % 4 ? 430 : 500 })), p = { sleepGoal: 480 };
    expect(ownNeed(nights.slice(0, 29), p)).toBe(480);
    expect(ownNeed(nights, p)).toBe(430);
    expect(ownNeed(nights.map((n) => ({ ...n, nap: 60 })), p)).toBe(490);
    expect(ownNeed(nights.map((n) => ({ ...n, asleep: 300 })), p)).toBe(420);
    expect(ownNeed(nights, { ...p, sleepFixed: true })).toBe(480);
  });
  it("rückt die Bettzeit höchstens 30 Minuten vor", () => {
    const nights = Array.from({ length: 14 }, (_, i) => night(i, { asleep: 360 })), free = tonight(nights, 390)!, plan = tonight(nights, 540, 20)!;
    // Üblich ist 23 Uhr.
    expect(plan.bed).toBe(22 * 60 + 30);
    expect(plan.later).toBeGreaterThan(60);
    expect(plan.asleep + plan.later).toBe(plan.need.total);
    expect(free.later).toBeGreaterThanOrEqual(0);
    expect(tonight(nights, 400, 0, null, 1, 45)!.need).toMatchObject({ nap: 45 });
  });
});
