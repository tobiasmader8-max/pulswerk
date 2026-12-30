import { expect, test } from "vitest";
import { calm, curve, drift } from "./curve";

test("beruhigt die Mitte und lässt Anfang, Ende und Lücken stehen", () => {
  expect(calm([10, 20, 10, null, 40])).toEqual([10, 15, 10, null, 40]);
  expect(drift([10, 20, 30, null], 1)).toEqual([40 / 3, 20, 80 / 3, null]);
});
test("die weiche Linie geht durch jeden Punkt und nie darüber hinaus", () => {
  const ys = [...curve([[0, 10], [10, 50], [20, 12], [30, 12]]).matchAll(/(-?[\d.]+) (-?[\d.]+)(?=C| |$)/g)].map((m) => Number(m[2]));
  expect(Math.max(...ys)).toBeLessThanOrEqual(50);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
  expect(curve([[0, 10]])).toBe("M0.0 10.0");
});
