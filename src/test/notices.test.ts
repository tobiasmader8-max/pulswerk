import { describe, expect, it } from "vitest";
import { demoData } from "../lib/demo";
import { buildDays, sleepPlan, type Day } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE } from "../lib/model";
import { KINDS, notices, type Kind, type Seen } from "../lib/notices";
import { describeWorkout, fits, parseReading, workoutOf } from "../lib/readings";

const all = Object.fromEntries(KINDS.map(([k]) => [k, true])) as Record<Kind, boolean>, today = dayKey(Date.now() / 1000), noon = dayStart(today) + 12 * 3600;
const days = buildDays(demoData(), DEFAULT_PROFILE, noon), day = days.get(today)!;
const run = (o: Partial<Parameters<typeof notices>[0]> = {}) => notices({ days, profile: DEFAULT_PROFILE, now: noon, stand: noon, battery: 80, hidden: true, kinds: all, seen: { night: null, workout: Infinity, battery: false }, ...o });
const at = (t: number) => { const d = new Date(t * 1000); return d.getHours() * 60 + d.getMinutes(); };

describe("Mitteilungen", () => {
  it("meldet die Nacht einmal und nur, wenn die App zu ist", () => {
    const first = run();
    expect(first.list.find((n) => n.at === null)).toMatchObject({ title: `Erholung ${day.recovery!.score} %`, to: "erholung" });
    expect(run({ seen: first.seen }).list.filter((n) => n.at === null)).toEqual([]);
    expect(run({ hidden: false }).list.filter((n) => n.at === null)).toEqual([]);
    // Beim ersten Start gilt alles als bekannt.
    expect(run({ seen: null }).list.filter((n) => n.at === null)).toEqual([]);
    // Kurz nach dem letzten Schlafabschnitt kann die Nacht noch weitergehen.
    expect(run({ now: day.sleep!.night.end + 300 }).seen.night).toBeNull();
  });
  it("meldet Aktivitäten vom Strap und den Akku, nachts erst am Morgen", () => {
    const w = { workout: { id: "s-1", sport: "climb", name: "Klettern", start: noon - 7200, end: noon - 3600, pauses: [], hr: [], track: [], distance: null, strap: { active: null, kcal: null } }, stats: { active: 3600, strain: 8.14 } } as unknown as Day["workouts"][number];
    const more = new Map(days).set(today, { ...day, workouts: [w] }), seen: Seen = { night: today, workout: 1, battery: false }, r = run({ days: more, seen, battery: 12 });
    expect(r.list.filter((n) => n.at === null).map((n) => [n.title, n.body, n.to])).toEqual([["Klettern", "1:00 h, Belastung 8,1", "training/s-1"], ["Strap-Akku bei 12 %", expect.any(String), "mehr"]]);
    expect(run({ days: more, seen: r.seen, battery: 11 }).list.filter((n) => n.at === null)).toEqual([]);
    expect(run({ days: more, seen: r.seen, battery: 60 }).seen.battery).toBe(false);
    const late = run({ days: more, seen, battery: 12, now: noon + 11 * 3600 });
    expect([late.list.filter((n) => n.at === null), late.seen]).toEqual([[], seen]);
  });
  it("plant Bettzeit, Abruf und Ablauf zu erträglichen Zeiten", () => {
    const { list } = run({ expires: noon + 3 * 86400 + 15 * 3600 }), plan = sleepPlan(days, DEFAULT_PROFILE, {}, today)!, timed = list.filter((n) => n.at !== null).sort((a, b) => a.id - b.id);
    expect(timed.map((n) => n.id).filter((id) => id !== 5)).toEqual([1, 2, 3, 4]);
    const week = new Date(timed.find((n) => n.id === 5)!.at! * 1000);
    expect([week.getDay(), week.getHours()]).toEqual([0, 18]);
    expect(at(timed[0].at!)).toBe((plan.bed - 30 + 1440) % 1440);
    expect(timed[1].at! - timed[0].at!).toBeGreaterThan(20 * 3600);
    // 30 Stunden nach dem Abruf um 12 Uhr ist 18 Uhr, der Ablauf fiele auf 3 Uhr nachts.
    expect([at(timed[2].at!), at(timed[3].at!)]).toEqual([18 * 60, 9 * 60]);
    expect(run({ kinds: { ...all, bed: false, fetch: false, week: false } }).list.filter((n) => n.at !== null)).toEqual([]);
  });
});

describe("Einblicke der KI", () => {
  it("nimmt nur vollständige Antworten an", () => {
    const good = { fazit: " Gut erholt. ", schlaf: [{ stichwort: "Dauer:", text: "Lang." }], erholung: [{ stichwort: "HRV", text: "Hoch." }], tipps: ["a", "b", "c"].map((text) => ({ stichwort: "Heute", text })) };
    expect(parseReading(JSON.stringify(good), "nacht")).toEqual({ fazit: "Gut erholt.", teile: [[{ stichwort: "Dauer", text: "Lang." }], [{ stichwort: "HRV", text: "Hoch." }]], tipps: [{ stichwort: "Heute", text: "a" }, { stichwort: "Heute", text: "b" }] });
    for (const bad of ["", "{", "null", JSON.stringify({ ...good, schlaf: "Lang." }), JSON.stringify({ ...good, tipps: [] })]) expect(parseReading(bad, "nacht")).toBeNull();
    expect(parseReading(JSON.stringify(good), "training")).toBeNull();
  });
  it("gehört zu einem Stand der Werte und nennt keine Orte", () => {
    const item = [...days.values()].flatMap((d) => d.workouts).filter((w) => w.workout.track.length > 1).at(-1)!, reading = { fazit: "a", teile: [[], []] as [[], []], tipps: [] };
    expect([fits({ of: "1000", reading }, "1900"), fits({ of: "1000", reading }, "9000"), fits(undefined, "1")]).toEqual([true, false, false]);
    expect(fits({ of: workoutOf(item), reading }, workoutOf({ ...item, workout: { ...item.workout, sport: "climb" } }))).toBe(false);
    const told = describeWorkout(item, days), [, lat, lon] = item.workout.track[0];
    expect(told).toMatch(/Frühere Einheiten derselben Sportart, älteste zuerst:\n- /);
    expect(told).not.toContain(String(lat).slice(0, 5));
    expect(told).not.toContain(String(lon).slice(0, 5));
  });
});
