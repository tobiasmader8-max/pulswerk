import { expect, it } from "vitest";
import { addFit, fitFromText, matchFit, readFit, removeFit, workoutFromFit } from "../lib/fit";
import { DEFAULT_PROFILE, Minutes, type Workout } from "../lib/model";
import { workoutStats } from "../lib/metrics";

/** Erzeugt mit dem FIT-Werkzeug von Garmin: 40 Sekunden, davon 15 Pause ab Sekunde 10, 8 m/s, 200 Watt und mehr. */
const FILE = "DgLpUsUDAAAuRklU8ohAAAAAAAUAAQIBAoQCAoQEBIYDBIwABCAAAQAApbY/AQAAAEEAABUAA/0EhgABAgEBAgEApbY/AABCAAAUAAj9BIYABIUBBIVOBIZJBIYFBIYEAQIDAQICAKW2P3lWNCLYgi0IiBMAAEAfAAAgAwAAVXgCAaW2P81YNCK1hC0IiBMAAEAfAABABgAAVXkCAqW2PyJbNCKThi0IiBMAAEAfAABgCQAAVXoCA6W2P3ZdNCJwiC0IiBMAAEAfAACADAAAVXsCBKW2P8tfNCJNii0IjRMAAEAfAACgDwAAVXxDAAAUAAn9BIYABIUBBIVOBIZJBIYFBIYHAoQEAQIDAQIDBaW2Px9iNCIqjC0IjRMAAEAfAADAEgAAzQBVfQMGpbY/dGQ0IgeOLQiNEwAAQB8AAOAVAADOAFV+Aweltj/IZjQi5Y8tCI0TAABAHwAAABkAAM8AVX8DCKW2PxxpNCLCkS0IjRMAAEAfAAAgHAAA0ABVgAMJpbY/cWs0Ip+TLQiNEwAAQB8AAEAfAADRAFWBAQqltj8ABAMKpbY/xW00InyVLQiNEwAAQB8AAGAiAADSAFWCARmltj8AAAMZpbY/sJA0InOxLQiXEwAAQB8AAIAlAADhAFWRAxqltj8DkzQiULMtCJcTAABAHwAAoCgAAOIAVZIDG6W2P1eVNCIttS0InBMAAEAfAADAKwAA4wBVkwMcpbY/qpc0Igq3LQicEwAAQB8AAOAuAADkAFWUAx2ltj/9mTQi6LgtCJwTAABAHwAAADIAAOUAVZUDHqW2P1CcNCLFui0InBMAAEAfAAAgNQAA5gBVeAMfpbY/op40IqK8LQicEwAAQB8AAEA4AADnAFV5AyCltj/1oDQif74tCJwTAABAHwAAYDsAAOgAVXoDIaW2P0ijNCJcwC0InBMAAEAfAACAPgAA6QBVewMipbY/mqU0IjrCLQihEwAAQB8AAKBBAADqAFV8AyOltj/spzQiF8QtCKETAABAHwAAwEQAAOsAVX0DJKW2Pz6qNCL0xS0IoRMAAEAfAADgRwAA7ABVfgMlpbY/kaw0ItHHLQihEwAAQB8AAABLAADtAFV/Ayaltj/irjQirsktCKETAABAHwAAIE4AAO4AVYADJ6W2PzSxNCKMyy0IoRMAAEAfAABAUQAA7wBVgQMopbY/hrM0ImnNLQihEwAAQB8AAGBUAADwAFWCASiltj8ABEQAABIAB/0EhgIEhgUBAgcEhggEhgkEhhYChAQopbY/AKW2PwJAnAAAqGEAAGBUAAB7AKKS";
const bytes = () => Uint8Array.from(atob(FILE), (c) => c.charCodeAt(0)), START = 1_700_000_000;
const strap: Workout = { id: "s-1", sport: "bike", start: START - 5, end: START + 45, pauses: [], hr: [[START, 111]], track: [], distance: null, strap: { active: 50, kcal: 9 } };

it("liest Strecke, Leistung, Puls und Pausen", () => {
  const f = readFit(bytes().buffer);
  expect(f).toMatchObject({ start: START, end: START + 40, active: 25, pauses: [[START + 10, START + 25]], distance: 216, ascent: 123 });
  expect([f.track.length, f.ride.length, f.hr.length]).toEqual([27, 27, 27]);
  expect(f.track[0]).toEqual([START, expect.closeTo(48.1, 6), expect.closeTo(11.5, 6), 500, 5]);
  expect([f.ride[0], f.ride[6]]).toEqual([[START, null, 8, 85], [START + 6, 206, 8, 85]]);
});
it("nimmt den Puls vom Strap und alles andere aus der Datei, und lässt sich entfernen", () => {
  const w = addFit(strap, readFit(bytes().buffer)), s = workoutStats(w, new Minutes(), DEFAULT_PROFILE, 50);
  expect([w.hr, w.distance, s.active, s.moving, s.ride!.cadence, s.kcal]).toEqual([strap.hr, 216, 50, 25, 85, 9]);
  expect(removeFit(w)).toEqual(strap);
  const bare = { ...strap, hr: [] };
  expect(addFit(bare, readFit(bytes().buffer)).hr).toHaveLength(27);
  expect(removeFit(addFit(bare, readFit(bytes().buffer)))).toEqual(bare);
  expect(addFit({ ...strap, sport: "run" }, readFit(bytes().buffer)).ride).toBeUndefined();
});
it("lehnt fremde, abgeschnittene und unpassende Dateien ab", () => {
  expect(() => readFit(new TextEncoder().encode("<gpx>keine FIT-Datei</gpx>").buffer)).toThrow("keine FIT-Datei");
  expect(() => readFit(new ArrayBuffer(0))).toThrow("keine FIT-Datei");
  expect(() => readFit(bytes().slice(0, 500).buffer)).toThrow("unvollständig");
  expect(() => addFit({ ...strap, start: START + 9000, end: START + 9900 }, readFit(bytes().buffer))).toThrow("passt nicht");
});
it("versteht die kurze Zeitangabe und umgekehrte Bytefolge", () => {
  const body = [0x40, 0, 1, 0, 20, 2, 253, 4, 0x86, 7, 2, 0x84, /* Zeit 30 */ 0, 0, 0, 0, 30, 0, 200, /* andere Art nur mit Watt */ 0x41, 0, 1, 0, 20, 1, 7, 2, 0x84, 0x80 | 0x20 | 1, 1, 44];
  const f = readFit(Uint8Array.from([12, 16, 0, 0, body.length, 0, 0, 0, 0x2e, 0x46, 0x49, 0x54, ...body]).buffer);
  expect([f.end - f.start, f.ride.map((r) => r[1])]).toEqual([3, [200, 300]]);
});
it("liest den Text eines Kurzbefehls und findet die passende Aktivität", () => {
  const lines = FILE.replace(/.{76}/g, "$&\r\n"), f = readFit(fitFromText(lines)!);
  expect(f.distance).toBe(216);
  expect([fitFromText(""), fitFromText("Hallo, wie geht es dir heute?"), fitFromText("https://example.com/fahrt.fit")]).toEqual([null, null, null]);
  const near = { ...strap, id: "s-2", start: START + 30, end: START + 60 }, far = { ...strap, id: "s-3", start: START + 5000, end: START + 6000 };
  expect(matchFit([far, near, strap], f)?.id).toBe("s-1");
  expect(matchFit([far], f)).toBeNull();
});
it("erkennt die Rolle, nimmt ihr keine Höhenmeter ab und macht aus einer Datei eine eigene Aktivität", () => {
  const file = (sub: number) => {
    const body = [0x40, 0, 1, 0, 20, 2, 253, 4, 0x86, 7, 2, 0x84, 0, 0, 0, 0, 30, 0, 200, 0, 0, 0, 1, 30, 0, 210,
      /* Zusammenfassung: Sportart 2, Unterart, 515 Höhenmeter */ 0x41, 0, 1, 0, 18, 4, 253, 4, 0x86, 5, 1, 0, 6, 1, 0, 22, 2, 0x84, 1, 0, 0, 1, 30, 2, sub, 2, 3];
    return readFit(Uint8Array.from([12, 16, 0, 0, body.length, 0, 0, 0, 0x2e, 0x46, 0x49, 0x54, ...body]).buffer);
  };
  expect([file(6), file(58), file(7)].map((f) => [f.sport, f.ascent])).toEqual([["spin", null], ["spin", null], ["spin", 515]]);
  const w = workoutFromFit(readFit(bytes().buffer));
  expect(w).toMatchObject({ sport: "bike", start: START, end: START + 40, distance: 216 });
  expect([w.hr.length, w.ride!.length, w.id]).toEqual([27, 27, `m-${START}-bike`]);
});
