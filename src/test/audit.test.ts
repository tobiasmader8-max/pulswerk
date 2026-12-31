import { describe, expect, it } from "vitest";
import { demoData } from "../lib/demo";
import { influences } from "../lib/habits";
import { meaning } from "../lib/meaning";
import { bandOf, buildDays, roofOf, vitals, type Day, type Vital } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE, Minutes, shiftDay, type DayKey } from "../lib/model";
import { adviceFor, counsel, restAfter, restLines } from "../lib/rest";
import { isSunday, reviewOf } from "../lib/review";

const noon = new Date(2026, 11, 30, 12, 0).getTime() / 1000, today = dayKey(noon), p = { ...DEFAULT_PROFILE, age: 30, weight: 78 }, data = demoData(noon, 90), days = buildDays(data, p, noon), last = days.get(today)!;
const scored = (score: number): Day => ({ ...last, strain: 0.5, recovery: { score, nights: 60, contributors: [] } });

describe("Alle Seiten raten dasselbe", () => {
  it("gibt bei roter Erholung nirgends etwas Hartes frei", () => {
    for (let s = 1; s <= 100; s++) {
      const day = scored(s), all = new Map(days).set(today, day), rest = { hours: 0, ready: noon - 3600, end: noon - 7200 }, banner = restLines(rest, s, noon), top = counsel(day, all, noon, [])!;
      expect(banner.go).toBe(bandOf(s) !== "niedrig");
      expect(top.title === "Heute nur leicht").toBe(bandOf(s) === "niedrig");
      expect(adviceFor(day, all, noon).text.includes("höchstens ein leichtes") || !!adviceFor(day, all, noon).wait).toBe(bandOf(s) === "niedrig" || !!adviceFor(day, all, noon).wait);
    }
    expect(restLines({ hours: 9, ready: noon + 7200, end: noon }, 20, noon)).toMatchObject({ title: "Heute nur leicht", go: false });
    expect(restLines({ hours: 9, ready: noon + 7200, end: noon }, null, noon).title).toBe("Sehr harte Einheit in 2 Stunden");
    expect(restAfter(days)).not.toBeNull();
  });
  it("nennt oben, was auffällt, und das Ziel", () => {
    const odd = [{ id: "hrv", state: "auffällig" }, { id: "rhr", state: "auffällig" }] as Vital[], day = scored(12), t = counsel(day, new Map(days).set(today, day), noon, odd)!;
    expect(t.text).toMatch(/^HRV und Ruhepuls sind auffällig\. Ziel für die Belastung: \d+ bis \d+\.$/);
    expect(counsel({ ...last, recovery: null }, days, noon, [])).toBeNull();
  });
});

it("zählt kaum getragene Tage nicht als ruhige Tage", () => {
  const key = shiftDay(today, -3), start = dayStart(key), minutes = new Minutes();
  for (let i = 0; i < 120; i++) { minutes.put(start + 40000 + i * 60, 62, 1, true); }
  const day = buildDays({ ...data, minutes, workouts: [] }, p, noon).get(key)!;
  expect([day.seen, day.strain, day.steps]).toEqual([120, null, null]);
});
it("senkt die Obergrenze der Erholung gleitend", () => {
  for (const factor of ["temperature", "hrv", "sleep"] as const) for (let s = 0; s < 100; s += 0.1) expect(roofOf({ factor, score: s + 0.1 }) - roofOf({ factor, score: s })).toBeLessThan(0.4);
  expect([roofOf({ factor: "temperature", score: 0 }), roofOf({ factor: "temperature", score: 40 }) > 100, roofOf({ factor: "spo2", score: 0 })]).toEqual([45, true, 100]);
});
it("widerspricht sich beim Schlafwert nicht", () => {
  for (const d of days.values()) { const t = meaning("schlafwert", { day: d, days, vitals: vitals(d.sleep, []), journal: {}, today: false }); if (t.includes("fehlte Schlaf")) expect(t, d.key).not.toContain("bringt dir"); }
});
it("nennt Selbstverständliches nicht als Fund", () => {
  const list = influences(days, data, today);
  for (const e of list) if (/^(hart|belastung|ruhetag|sport-)/.test(e.id)) expect([e.sure.strain, e.diff?.strain ?? null]).toEqual([false, null]);
});

describe("Rückblick am Sonntag", () => {
  const sunday = "2026-12-27" as DayKey, at = dayStart(sunday) + 18 * 3600;
  it("sagt drei ganze Sätze", () => {
    expect([isSunday(sunday), isSunday(today)]).toEqual([true, false]);
    const r = reviewOf(days, sunday, at)!;
    for (const t of [r.better, r.worse, r.hint]) expect(t).toMatch(/^[A-ZÄÖÜ](?!.*(NaN|undefined|null)).*\.$/);
  });
  it("erkennt eine schlechte Woche und lässt den laufenden Tag bei Schritten weg", () => {
    const worse = new Map([...days].map(([k, d]) => [k, d.sleep && k > shiftDay(sunday, -7) && k <= sunday ? { ...d, sleep: { ...d.sleep, hrv: d.sleep.hrv! * 0.6 } } : d]));
    expect(reviewOf(worse, sunday, at)!.worse).toMatch(/^Deine HRV lag/);
    const idle = new Map(days).set(sunday, { ...days.get(sunday)!, steps: 0 });
    expect(reviewOf(idle, sunday, at)).toEqual(reviewOf(days, sunday, at));
  });
  it("verspricht am Anfang keinen Vergleich", () => {
    const few = new Map([...days].filter(([k]) => k > shiftDay(sunday, -5) && k <= sunday));
    expect(reviewOf(few, sunday, at)!.worse).toContain("7 Nächte");
    expect(reviewOf(new Map([...few].slice(-2)), sunday, at)).toBeNull();
  });
});
