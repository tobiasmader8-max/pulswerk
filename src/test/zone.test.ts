import { afterEach, describe, expect, it } from "vitest";
import { buildDays } from "../lib/metrics";
import { demoData } from "../lib/demo";
import { dayKey, dayStart, DEFAULT_PROFILE, shiftDay } from "../lib/model";
import { clock } from "../lib/format";
import { local, momentOf, movesNow, setMoves, validMoves } from "../lib/zone";

const utc = (d: number, h: number, m = 0) => Date.UTC(2027, 0, d, h, m) / 1000, HOME = [{ from: 0, zone: "Europe/Vienna" }], WEST = "America/Los_Angeles", EAST = "Asia/Tokyo";
/** Jeder Tag beginnt genau einmal, folgt auf den davor und jeder Zeitpunkt liegt in seinem Tag. */
function whole() {
  let old = "";
  for (let t = utc(1, 0); t < utc(12, 0); t += 900) { const k = dayKey(t); expect(k >= old, `${old} → ${k}`).toBe(true); old = k; expect(dayStart(k) <= t && t < dayStart(k, 1), k).toBe(true); }
}
afterEach(() => setMoves(undefined));

describe("Zeitzonen", () => {
  it("ändern ohne Reise nichts", () => {
    const t = utc(5, 5, 30), plain = [dayKey(t), clock(t), dayStart("2027-01-05")];
    setMoves(movesNow(undefined, t, null)); expect([dayKey(t), clock(t), dayStart("2027-01-05")]).toEqual(plain);
    expect(movesNow(HOME, t, null, "Europe/Vienna")).toBe(HOME);
    // Gleiche Uhrzeit im Nachbarland ist keine Reise.
    expect(movesNow(HOME, t, null, "Europe/Rome")).toBe(HOME);
  });
  it("lassen Nacht, Tag und Uhrzeit vor einem Flug nach Westen stehen", () => {
    setMoves(HOME); const end = utc(5, 5, 30), before = [dayKey(end), clock(end)];
    expect(before).toEqual(["2027-01-05", "06:30"]);
    // Landung um 15 Uhr in Los Angeles, in Wien beginnt gerade der nächste Tag.
    const list = movesNow(HOME, utc(5, 23, 30), utc(4, 20), WEST); setMoves(list);
    expect([dayKey(end), clock(end)]).toEqual(before); expect([dayKey(utc(5, 23, 30)), clock(utc(5, 23, 30))]).toEqual(["2027-01-05", "15:30"]);
    whole();
  });
  it("teilen die erste Nacht im Osten dem neuen Tag zu", () => {
    // Geschlafen bis 6:30 in Tokio, die App danach zum ersten Mal offen.
    const wake = utc(5, 21, 30); setMoves(movesNow(HOME, utc(5, 22), utc(5, 6), EAST));
    expect([dayKey(wake), clock(wake), dayKey(utc(5, 5, 30))]).toEqual(["2027-01-06", "06:30", "2027-01-05"]); whole();
  });
  it("halten bei jeder Uhrzeit und jedem Ziel die Reihenfolge der Tage", () => {
    for (const zone of [WEST, EAST, "Pacific/Auckland", "Pacific/Honolulu", "America/New_York", "Asia/Kolkata"]) for (let h = 0; h < 24; h += 3) {
      const there = movesNow(HOME, utc(5, h), utc(4, h), zone), back = movesNow(there, utc(9, h), utc(8, h), "Europe/Vienna");
      expect(validMoves(back)).toBe(true); expect(back.length).toBe(3); setMoves(back); whole();
      // Im ganzen Urlaub gilt die Uhr dort.
      expect(local(utc(7, 12)).getHours()).toBe(Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(utc(7, 12) * 1000)));
    }
  });
  it("lassen alle früheren Ergebnisse gleich", () => {
    setMoves(HOME); const now = utc(5, 17), p = { ...DEFAULT_PROFILE, age: 30, weight: 78 }, data = demoData(now, 30), sum = () => [...buildDays(data, p, now).values()].filter((d) => d.key < "2027-01-05").map((d) => [d.key, d.strain, d.steps, d.recovery?.score, d.rhythm, d.sleepScore]);
    const home = sum(); setMoves(movesNow(HOME, now + 3600, now, WEST)); expect(sum()).toEqual(home);
  });
  it("rechnen Uhrzeiten zurück und prüfen die Liste", () => {
    setMoves([...HOME, { from: utc(5, 0), zone: WEST }]);
    expect([momentOf("2027-01-03", 450), momentOf("2027-01-07", 450)]).toEqual([utc(3, 6, 30), utc(7, 15, 30)]);
    expect([shiftDay("2027-03-01", -1), shiftDay("2026-12-31", 1)]).toEqual(["2027-02-28", "2027-01-01"]);
    expect([validMoves([{ from: 0, zone: "Nirgendwo/Hier" }]), validMoves([{ from: 5, zone: WEST }, { from: 5, zone: EAST }]), validMoves("x")]).toEqual([false, false, false]);
  });
});
