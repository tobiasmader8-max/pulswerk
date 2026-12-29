import { expect, it } from "vitest";
import { parseKey } from "../key";
import { toHex } from "../strap/bytes";
import { TEST_KEY } from "./sim-strap";

it("nimmt den Schlüssel mit und ohne 0x, Leerzeichen und Großbuchstaben", () => {
  for (const t of [TEST_KEY, `0x${TEST_KEY}`, ` ${TEST_KEY.toUpperCase()} `, TEST_KEY.replace(/(..)/g, "$1 ")]) expect(toHex(parseKey(t)!)).toBe(TEST_KEY);
});
it("lehnt alles andere ab", () => {
  for (const t of ["", "abc", TEST_KEY.slice(2), `${TEST_KEY}00`, TEST_KEY.replace("3c", "zz")]) expect(parseKey(t)).toBeNull();
});
