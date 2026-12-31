import { expect, it } from "vitest";
import { entryOf } from "../lib/fresh";

it("liest die Fassung aus der Startseite", () => {
  expect(entryOf('<script type="module" crossorigin src="/pulswerk/assets/index-CiNOi_zV.js"></script>')).toBe("assets/index-CiNOi_zV.js");
  expect(entryOf('<link rel="stylesheet" href="/pulswerk/assets/index-C0Se16lT.css">')).toBeNull();
});
