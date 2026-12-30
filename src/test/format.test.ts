import { describe, expect, it } from "vitest";
import { span } from "../lib/format";
import { standText } from "../ui/status";

describe("Anzeige", () => {
  it("nennt bei jeder Dauer die Einheit", () => expect([0, 0.3, 22, 59.6, 60, 456].map(span)).toEqual(["0 min", "< 1 min", "22 min", "1:00 h", "1:00 h", "7:36 h"]));
  it("sagt, von wann die Werte sind", () => {
    const now = new Date(2026, 9, 10, 9).getTime() / 1000;
    expect(standText(now - 3600, now)).toBe("Stand 08:00");
    expect(standText(now - 86400, now)).toBe("Stand gestern, 09:00");
  });
});
