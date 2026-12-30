import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMeta, loadData, saveSamples, setMeta } from "../lib/db";
import type { Sample } from "../lib/model";

const now = Math.floor(Date.now() / 1000), PACK = "messwerte.dicht";
const list: Sample[] = Array.from({ length: 3000 }, (_, i) => ({ kind: i % 3 ? "hrv" : "breath", time: now - 40 * 86400 + i * 1100, value: 30 + (i % 50) + (i % 3 ? 0 : 0.25) }));
const wanted = (all: Sample[]) => [...all].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.time - b.time));
const pack = async () => { await vi.advanceTimersByTimeAsync(4100); for (let i = 0; i < 100 && !(await getMeta(PACK)); i++) await vi.advanceTimersByTimeAsync(5); };

describe("Dicht gepackte Einzelwerte", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
  afterEach(() => vi.useRealTimers());
  it("liefern dasselbe wie die einzelnen Einträge, auch nach Nachträgen und Korrekturen", async () => {
    await saveSamples(list, [1, now]);
    expect((await loadData(now)).samples).toEqual(wanted(list));
    await pack();
    expect(await getMeta(PACK)).toBeTruthy();
    expect((await loadData(now)).samples).toEqual(wanted(list));
    // Neues hinter der Abschrift lässt sie stehen.
    const fresh: Sample = { kind: "hrv", time: now - 60, value: 71 };
    await saveSamples([fresh], [1, now]);
    expect(await getMeta(PACK)).toBeTruthy();
    expect((await loadData(now)).samples).toEqual(wanted([...list, fresh]));
    // Ein geänderter alter Wert macht sie ungültig.
    const changed = list.map((s, i) => (i === 5 ? { ...s, value: 99 } : s));
    await saveSamples([changed[5]], [1, now]);
    expect(await getMeta(PACK)).toBeUndefined();
    expect((await loadData(now)).samples).toEqual(wanted([...changed, fresh]));
  });
  it("gelten nicht, wenn die Anzahl nicht stimmt", async () => {
    const real = (await loadData(now)).samples;
    await setMeta(PACK, { from: now - 370 * 86400, until: now - 3 * 86400, kinds: [{ kind: "hrv", times: Float64Array.of(1), values: Float64Array.of(1) }] });
    expect((await loadData(now)).samples).toEqual(real);
  });
});
