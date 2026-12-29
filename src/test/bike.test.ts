import { describe, expect, it } from "vitest";
import { parseRide, powerParser, sampler } from "../bike/bike";
import type { RideSample, Workout } from "../lib/model";
import { rideMeters, rideStats, validRide } from "../lib/ride";

const view = (...b: number[]) => new DataView(Uint8Array.from(b).buffer), le = (n: number, size = 2) => Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** i) & 255);

describe("Meldungen vom Rad", () => {
  it("liest Tempo, Trittfrequenz und Watt, egal was dazwischen steht", () => {
    // Bits 2 und 6: Trittfrequenz und Leistung, Tempo ist ohne Bit 0 dabei.
    expect(parseRide(view(...le(0x44), ...le(3240), ...le(180), ...le(245)))).toEqual({ speed: 9, cadence: 90, watt: 245 });
    // Mit allen Schnitten, Strecke und Widerstand.
    expect(parseRide(view(...le(0x7e), ...le(3600), ...le(3000), ...le(170), ...le(160), ...le(12345, 3), ...le(20), ...le(200)))).toEqual({ speed: 10, cadence: 85, watt: 200 });
    // Tempo fehlt, Leistung negativ beim Rückwärtstreten.
    expect(parseRide(view(...le(0x41), ...le(65530)))).toEqual({ watt: 0 });
    expect(parseRide(view(...le(0x44), ...le(3240)))).toEqual({ speed: 9 });
  });
  it("rechnet Umdrehungen in Tempo und Trittfrequenz um, auch über den Überlauf", () => {
    const parse = powerParser(), msg = (w: number, count: number, time: number, turns: number, at: number) => view(...le(0x30), ...le(w), ...le(count, 4), ...le(time), ...le(turns), ...le(at));
    expect(parse(msg(150, 100, 65000, 65535, 65000))).toEqual({ watt: 150 });
    const r = parse(msg(160, 104, (65000 + 2048) % 65536, 0, (65000 + 768) % 65536));
    expect(r.speed).toBeCloseTo(4 * 2.096, 5);
    expect(r.cadence).toBeCloseTo(80, 5);
    const still = () => parse(msg(0, 104, (65000 + 2048) % 65536, 0, (65000 + 768) % 65536));
    expect([still().cadence, still().cadence, still().cadence]).toEqual([undefined, undefined, 0]);
  });
  it("sammelt einen Wert je Sekunde und lässt Unmögliches weg", () => {
    const got: RideSample[] = [], take = sampler((s) => got.push(s));
    take({ speed: 9.004, cadence: 90 }, 100); take({ watt: 200 }, 100.3); take({ watt: 210 }, 101); take({ watt: 9999, speed: 80 }, 102);
    expect(got).toEqual([[100, null, 9, 90], [101, 210, 9, 90], [102, 210, 9, 90]]);
  });
});

describe("Fahrt", () => {
  const ride = Array.from({ length: 120 }, (_, i): RideSample => [1000 + i, i < 60 ? 100 : 300, 10, i % 2 ? 80 : 0]);
  it("misst Strecke und Leistung ohne Pausen und Funklöcher", () => {
    expect(rideMeters(ride, [])).toBe(1200);
    expect(rideMeters(ride, [[1030, 1060]])).toBe(900);
    // Eine Minute ohne Verbindung zählt höchstens fünf Sekunden.
    expect(rideMeters([[0, 100, 10, 80], [60, 100, 10, 80]], [])).toBe(60);
    const s = rideStats({ ride, pauses: [], start: 1000, end: 1120 } as unknown as Workout)!;
    expect(s).toMatchObject({ average: 200, peak: 300, cadence: 80, meters: 1200, watts: [100, 300], kcal: Math.round(24000 / 4184 / 0.24) });
    expect(rideStats({ pauses: [], start: 0, end: 1 })).toBeNull();
  });
  it("prüft Fahrten aus einer Sicherung", () => {
    expect([validRide(ride), validRide([]), validRide([[1, 2, 3]]), validRide([[1, -5, 3, 4]]), validRide("x")]).toEqual([true, true, false, false, false]);
  });
});
