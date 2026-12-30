import { describe, expect, it } from "vitest";
import type { Item } from "../lib/activities";
import type { Day } from "../lib/metrics";
import type { TrackPoint } from "../lib/model";
import { fastestKm, recordsOf, topStrain } from "../lib/records";

/** Nach Norden, je Abschnitt eine Geschwindigkeit in m/s, ein Punkt alle 5 Sekunden. */
const run = (parts: [seconds: number, speed: number][], start = 0): TrackPoint[] => {
  const out: TrackPoint[] = [[start, 47, 11, 500, 5]];
  for (const [seconds, speed] of parts) for (let s = 0; s < seconds; s += 5) { const [t, lat] = out.at(-1)!; out.push([t + 5, lat + (speed * 5) / 111194.93, 11, 500, 5]); }
  return out;
};
const item = (sport: string, over: object, stats: object = {}): Item => ({ day: "2026-12-01", workout: { id: "a", sport, start: 0, end: 3600, pauses: [], hr: [], track: [], ...over }, stats: { active: 3600, moving: 3600, strain: 10, ...stats } }) as unknown as Item;

describe("Abzeichen", () => {
  it("findet den schnellsten Kilometer mitten in der Strecke", () => {
    expect(fastestKm(run([[300, 2.5], [250, 4], [300, 2.5]]), [], 12)).toBeCloseTo(250, 0);
    expect(fastestKm(run([[200, 4]]), [], 12)).toBeNull();
  });
  it("zählt nicht über Pausen, Lücken und Sprünge im GPS", () => {
    const track = run([[250, 3], [250, 3]]);
    expect(fastestKm(track, [], 12)).toBeCloseTo(333, 0);
    expect(fastestKm(track, [[248, 252]], 12)).toBeNull();
    const jump = run([[200, 3]]), far = run([[200, 3]], 205).map(([t, lat, ...rest]) => [t, lat + 0.02, ...rest] as TrackPoint);
    expect(fastestKm([...jump, ...far], [], 12)).toBeNull();
  });
  it("sammelt Bestwerte je Sportart und lässt aus, was fehlt", () => {
    const list = recordsOf([item("strength", {}, { active: 2400 }), item("run", { id: "b", distance: 10000 }), item("run", { id: "c", distance: 5000 }, { moving: 1400, active: 1500 }), item("spin", { distance: 30000 })]);
    expect(list.map((s) => s.sport)).toEqual(["run", "strength", "spin"]);
    expect(list[0].best).toEqual([{ kind: "tempo", value: 280, id: "c", day: "2026-12-01" }, { kind: "strecke", value: 10000, id: "b", day: "2026-12-01" }, { kind: "dauer", value: 3600, id: "b", day: "2026-12-01" }, { kind: "belastung", value: 10, id: "b", day: "2026-12-01" }]);
    expect(list[1].best.map((b) => b.kind)).toEqual(["dauer", "belastung"]);
  });
  it("nennt die höchste Belastung und wie oft sie erreicht wurde", () => {
    const of = (...v: (number | null)[]) => topStrain(v.map((strain, i) => ({ key: `2026-12-0${i + 1}`, strain }) as unknown as Day));
    expect(of(18.2, null, 18.7, 17.96, 12)).toEqual({ value: 18.7, day: "2026-12-03", level: 18, times: 3, of: 4 });
    expect(of(null)).toBeNull();
  });
});
