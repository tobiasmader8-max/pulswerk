import { describe, expect, it } from "vitest";
import { span } from "../lib/format";
import { muscleLoad, validEffort } from "../lib/muscles";
import type { Workout } from "../lib/model";
import { standText } from "../ui/status";

describe("Anzeige", () => {
  it("nennt bei jeder Dauer die Einheit", () => expect([0, 0.3, 22, 59.6, 60, 456].map(span)).toEqual(["0 min", "< 1 min", "22 min", "1:00 h", "1:00 h", "7:36 h"]));
  it("sagt, von wann die Werte sind", () => {
    const now = new Date(2026, 9, 10, 9).getTime() / 1000;
    expect(standText(now - 3600, now)).toBe("Stand 08:00");
    expect(standText(now - 86400, now)).toBe("Stand gestern, 09:00");
  });
});

describe("Klettern", () => {
  const w = (effort?: number, min = 60): Workout => ({ id: "k", sport: "climb", start: 1e9, end: 1e9 + min * 60, pauses: [], hr: [], track: [], distance: null, effort });
  it("schätzt die Muskelbelastung aus Dauer und Anstrengung", () => {
    expect(muscleLoad(w(), [], null)).toBeNull();
    const [easy, hard] = [1, 4].map((e) => muscleLoad(w(e), [], null)!);
    expect(hard.load).toBeCloseTo(26.4);
    expect(easy.load).toBeLessThan(hard.load / 5);
    expect(hard.groups).toMatchObject({ Rücken: 6, Arme: 6, Rumpf: 3, Brust: 0 });
    expect(muscleLoad({ ...w(4), sport: "run" }, [], null)).toBeNull();
    expect([0, 1, 4, 5, 2.5, "2"].map(validEffort)).toEqual([false, true, true, false, false, false]);
  });
});
