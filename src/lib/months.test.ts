import { expect, test } from "vitest";
import { shiftDay } from "./model";
import { blocksOf, niceTicks } from "./months";

const list = (end: string, value: (i: number) => number | null) => Array.from({ length: 180 }, (_, i) => ({ key: shiftDay(end, i - 179), value: value(i) }));
test("sechs gleich lange Teile mit fortlaufenden Monaten", () => {
  for (let k = 0; k < 365; k++) expect(new Set(blocksOf(list(shiftDay("2026-04-15", k), () => 1)).map((b) => b.month)).size).toBe(6);
  const b = blocksOf(list("2026-04-15", (i) => Math.floor(i / 30)));
  expect(b.map((x) => x.month)).toEqual(["Nov", "Dez", "Jan", "Feb", "Mär", "Apr"]);
  expect(b.map((x) => x.mean)).toEqual([0, 1, 2, 3, 4, 5]);
  expect([b[0].from, b[5].to]).toEqual(["2025-10-18", "2026-04-15"]);
});
test("zu wenige Tage ergeben keinen Schnitt", () => { expect(blocksOf(list("2026-04-15", (i) => (i < 4 ? 50 : null)))[0].mean).toBeNull(); });
test("glatte Achse", () => {
  expect(niceTicks(32, 71)).toEqual([30, 40, 50, 60, 70, 80]);
  expect(niceTicks(400, 500, true)).toEqual([390, 420, 450, 480, 510]);
  expect(niceTicks(33.4, 33.9)).toEqual([33.4, 33.5, 33.6, 33.7, 33.8, 33.9]);
});
