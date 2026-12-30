import { describe, expect, it } from "vitest";
import { kgFromText, planHealth, sendUrl, type HealthSample } from "../lib/apple-health";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime() / 1000, NOW = at(30, 14);
const other = (day: number, hour: number, kg: number): HealthSample => ({ time: at(day, hour), kg, own: false }), own = (day: number, hour: number, kg: number): HealthSample => ({ time: at(day, hour), kg, own: true });

describe("Abgleich mit Apple Health", () => {
  it("bringt beim ersten Mal beide Seiten auf denselben Stand", () => {
    const p = planHealth({ "2026-12-28": 80, "2026-12-30": 79.5 }, [other(29, 7, 79.83), other(30, 7, 79.52)], {}, NOW);
    expect(p.pull).toEqual({ "2026-12-29": 79.8 });
    expect(p.push).toEqual([{ day: "2026-12-28", kg: 80, time: at(28, 12) }]);
    expect(p.agreed).toEqual({ "2026-12-28": 80, "2026-12-29": 79.8, "2026-12-30": 79.5 });
  });
  it("macht danach nichts mehr und schickt Eigenes nicht im Kreis", () => {
    expect(planHealth({ "2026-12-28": 80 }, [own(28, 12, 80)], { "2026-12-28": 80 }, NOW)).toMatchObject({ pull: {}, push: [], remove: [] });
  });
  it("übernimmt die Seite, die sich geändert hat", () => {
    const agreed = { "2026-12-28": 80 };
    expect(planHealth({ "2026-12-28": 80 }, [own(28, 12, 80), other(28, 19, 81)], agreed, NOW).pull).toEqual({ "2026-12-28": 81 });
    // Der eigene Wert liegt nach der fremden Messung, sonst gälte in Health weiter die alte.
    expect(planHealth({ "2026-12-28": 79 }, [other(28, 19, 80)], agreed, NOW).push).toEqual([{ day: "2026-12-28", kg: 79, time: at(28, 19) + 60 }]);
  });
  it("löscht nur Eigenes und holt Gelöschtes nicht zurück", () => {
    const rest = { "2026-12-01": 80 }, agreed = { "2026-12-01": 80, "2026-12-28": 79 };
    expect(planHealth(rest, [own(1, 12, 80), own(28, 12, 79)], agreed, NOW)).toMatchObject({ remove: ["2026-12-28"], pull: {} });
    expect(planHealth(rest, [own(1, 12, 80), other(28, 7, 79)], agreed, NOW)).toMatchObject({ remove: [], pull: {}, agreed });
  });
  it("löscht nichts, wenn Health nichts zeigt, und räumt nach dem Löschen aller Daten dort nicht auf", () => {
    expect(planHealth({ "2026-12-28": 80 }, [], { "2026-12-28": 80 }, NOW)).toEqual({ pull: {}, push: [], remove: [], agreed: { "2026-12-28": 80 } });
    expect(planHealth({}, [own(28, 12, 80)], { "2026-12-28": 80 }, NOW)).toMatchObject({ remove: [], pull: { "2026-12-28": 80 } });
  });
  it("lässt Unmögliches weg", () => { expect(planHealth({}, [other(28, 7, 8), other(31, 7, 80)], {}, NOW).pull).toEqual({}); });
  it("liest und schickt Werte für die Kurzbefehle", () => {
    expect(["82,4 kg", "82.44", " 80 ", "Hallo", "8", "12345", "am 28.12."].map(kgFromText)).toEqual([82.4, 82.4, 80, null, null, null, null]);
    expect(sendUrl(82.4)).toBe("shortcuts://run-shortcut?name=Gewicht%20senden&input=text&text=82%2C4");
  });
});
