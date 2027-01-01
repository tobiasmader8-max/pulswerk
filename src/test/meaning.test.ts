import { expect, it } from "vitest";
import { demoData } from "../lib/demo";
import { meaning } from "../lib/meaning";
import { buildDays, vitals, type Day } from "../lib/metrics";
import { dayKey, DEFAULT_PROFILE, shiftDay, type Journal } from "../lib/model";
import { MARKS } from "../views/marks";

const now = new Date(2026, 11, 30, 18, 40).getTime() / 1000, today = dayKey(now), data = demoData(now, 45), days = buildDays(data, { ...DEFAULT_PROFILE, age: 30, weight: 78 }, now);
const nights = (day: Day) => [...days.values()].filter((d) => d.key < day.key).flatMap((d) => d.sleep ?? []);
const say = (id: string, day: Day, journal: Journal = {}, list = nights(day)) => meaning(id, { day, days, vitals: vitals(day.sleep, list), journal, today: day.key === today });
const last = days.get(today)!, sleep = last.sleep!;

it("sagt zu jedem Wert jedes Tages etwas Ganzes, ohne den Zeitraum davor zu wiederholen", () => {
  const ids = Object.keys(MARKS);
  expect(ids.filter((id) => !say(id, last))).toEqual([]);
  for (const day of [...days.values()]) for (const id of ids) {
    const text = say(id, day);
    expect(text, `${id} ${day.key}`).not.toMatch(/NaN|undefined|null|Infinity|-\d|\.\.| {2}|davor \(/);
    if (text) expect(text).toMatch(/\.$/);
  }
});
it("nennt Folge und Grund, wenn ein Wert schlecht ist", () => {
  const bad = { ...last, sleep: { ...sleep, hrv: 30 }, recovery: { score: 40, nights: 30, contributors: [{ factor: "hrv" as const, score: 25, weight: 50, value: 30, usual: 55 }, { factor: "sleep" as const, score: 60, weight: 50, value: 80, usual: 80 }] } };
  const text = say("hrv", bad, { [shiftDay(today, -1)]: ["!", "alkohol"] });
  expect(text).toContain("deutlich niedriger als sonst"); expect(text).toContain("kostet dich etwa 18 Punkte Erholung"); expect(text).toContain("der Alkohol am Vortag");
  expect(say("spo2", { ...last, sleep: { ...sleep, spo2: 90 } })).toContain("locker sitzender Strap");
});
it("sagt, wie viele Nächte noch fehlen", () => {
  const few = new Map([...days].filter(([k]) => k >= shiftDay(today, -4)));
  expect(meaning("breath", { day: last, days: few, vitals: vitals(sleep, []), journal: {}, today: true })).toContain("nach 3 weiteren Nächten");
});
it("schweigt ohne Wert", () => {
  const none = { ...last, sleep: null, strain: null, rhythm: null, steps: null };
  expect(["hrv", "breath", "dauer", "konstanz", "steps", "last"].map((id) => say(id, none))).toEqual(["", "", "", "", "", ""]);
});
