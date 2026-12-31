import { expect, it } from "vitest";
import { fibonacci, nearest, STEPS } from "../../spacing";

it("nimmt für Abstände nur die sieben Stufen", () => {
  for (let px = 1; px < 120; px++) { expect(STEPS).toContain(nearest(px)); expect(nearest(-px)).toBe(-nearest(px)); expect(nearest(px + 1)).toBeGreaterThanOrEqual(nearest(px)); }
  expect([2, 4, 6, 10, 12, 16, 20, 24, 28].map(nearest)).toEqual([2, 5, 5, 8, 13, 13, 21, 21, 34]);
});
it("lässt Größen, Positionen und den Platz für die Leisten in Ruhe", () => {
  expect(fibonacci(".a{padding:calc(var(--spacing) * 4);margin-inline:calc(var(--spacing)*-4);width:calc(var(--spacing) * 4);gap:var(--spacing)}")).toBe(".a{padding:0.8125rem;margin-inline:-0.8125rem;width:calc(var(--spacing) * 4);gap:0.3125rem}");
  const same = ".b{padding-bottom:calc(10rem + env(safe-area-inset-bottom));margin:-1px;scroll-margin-bottom:calc(var(--spacing) * 8);top:.75rem;margin-left:.3em}";
  expect(fibonacci(same)).toBe(same);
  expect(fibonacci(".c{padding-bottom:max(1rem, env(safe-area-inset-bottom))}")).toBe(".c{padding-bottom:max(0.8125rem, env(safe-area-inset-bottom))}");
});
