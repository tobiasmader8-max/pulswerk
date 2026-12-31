import type { Plugin } from "vite";

/** Versuch: Abstände nur aus dieser Reihe. Zum Zurücknehmen auf false stellen, sonst ändert sich nichts. Die App bekommt ihn nie. */
export const FIBONACCI = true;
export const STEPS = [2, 3, 5, 8, 13, 21, 34];
/** Die nächste Stufe im Verhältnis: Von 4 auf 5 ist es näher als von 4 auf 3. */
export const nearest = (px: number) => (px === 0 ? 0 : Math.sign(px) * STEPS.reduce((a, b) => (Math.abs(Math.log(Math.abs(px) / b)) < Math.abs(Math.log(Math.abs(px) / a)) ? b : a)));
const rem = (px: number) => `${nearest(px) / 16}rem`;
/** Rechnet Innenabstände, Außenabstände und Lücken um. Größen, Positionen und der Platz für die Leisten (ab 4rem) bleiben. */
export const fibonacci = (css: string) => css.replace(/(?<![\w-])((?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?|(?:row-|column-)?gap)(\s*:)([^;{}]*)/g, (_, name: string, colon: string, value: string) => name + colon + value
  .replace(/calc\(\s*var\(--spacing\)\s*\*\s*(-?[\d.]+)\s*\)/g, (_all, n: string) => rem(Number(n) * 4))
  .replace(/var\(--spacing\)/g, rem(4))
  .replace(/(?<![\w.-])(-?(?:\d+\.?\d*|\.\d+))(rem|px)\b/g, (all, n: string, unit: string) => { const px = Number(n) * (unit === "rem" ? 16 : 1); return Math.abs(px) < 2 || Math.abs(px) >= 64 ? all : rem(px); }));

/** Der Schatten über den angedockten Ringen reicht genau bis zum Rand: 4 Pixel der Kapsel und 9 davon ergeben die 13 der Seite. */
const EDGE = ":is(.rings-bar, .age-bar)::before { inset-inline: -0.5625rem; }";
export const spacing: Plugin = { name: "spacing", transform: (code, id) => (/\/src\/index\.css(\?|$)/.test(id) ? { code: fibonacci(code) + EDGE, map: null } : undefined) };
