import { expect, test } from "vitest";
import { calm, drift, straight } from "./curve";

test("beruhigt die Mitte und lässt Anfang, Ende und Lücken stehen", () => {
  expect(calm([10, 20, 10, null, 40])).toEqual([10, 15, 10, null, 40]);
  expect(drift([10, 20, 30, null], 1)).toEqual([40 / 3, 20, 80 / 3, null]);
});
test("die Linie geht gerade von Punkt zu Punkt", () => {
  expect(straight([[0, 10], [10, 50], [20, 12.25]])).toBe("M0.0 10.0L10.0 50.0L20.0 12.3");
  expect(straight([])).toBe("");
});
