import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { loadData } from "../lib/db";
import { buildDays } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE } from "../lib/model";
import { NIGHT_TRIES, nightDue, syncAll } from "../lib/sync";
import { fromHex } from "../strap/bytes";
import { History, HistoryType, parseSleep } from "../strap/history";
import { Session } from "../strap/session";
import { SimStrap, sleepRecord, TEST_KEY } from "./sim-strap";

it("holt eine Nacht nach, die der Strap erst nach dem ersten Abruf fertig hat", async () => {
  const now = Date.now() / 1000, today = dayKey(now), midnight = dayStart(today), strap = new SimStrap(fromHex(TEST_KEY)), session = new Session(strap), log: string[] = [];
  await session.handshake(fromHex(TEST_KEY));
  const history = new History(session, strap.history), time = Math.floor(now) - 6 * 3600, sync = async () => { log.length = 0; await syncAll(history, await loadData(), (l) => log.push(l), () => {}); };
  const night = (o: number, stages: [number, number, number][], at: number) => sleepRecord({ time: at, belongs: midnight + o * 86400, stages });
  const earlier = night(-1, [[1410, 1859, 4]], time - 86400);
  // Mitten in der Nacht: Der Eintrag beginnt am Abend und endet vor Mitternacht, er liegt also noch beim Vortag.
  strap.records[HistoryType.SLEEP] = [earlier, night(0, [[1380, 1420, 4]], time)];
  await sync();
  expect(buildDays(await loadData(), DEFAULT_PROFILE).get(today)?.sleep ?? null).toBeNull();
  // Am Morgen steht unter derselben Zeit die ganze Nacht.
  strap.records[HistoryType.SLEEP] = [earlier, night(0, [[1380, 1799, 4], [1800, 1859, 5]], time)];
  await sync();
  const nights = (await loadData()).nights;
  expect(nights.map((n) => dayKey(n.end))).toEqual([dayKey(midnight - 1), today]);
  expect(nights.map((n) => Math.round((n.end - n.start) / 60))).toEqual([450, 480]);
  expect(log[0]).toMatch(/^Letzte Nacht im Strap: .* bis .*, neu gespeichert$/);
  await sync();
  expect(log.slice(0, 2)).toEqual([expect.stringMatching(/schon gespeichert$/), "Schlaf: 0 neu"]);
}, 30_000);

const start = async () => {
  const strap = new SimStrap(fromHex(TEST_KEY)), session = new Session(strap);
  await session.handshake(fromHex(TEST_KEY));
  strap.records[HistoryType.SLEEP] = [1, 2, 3].map((i) => sleepRecord({ time: 1e9 + i, belongs: 1e9, stages: [[1410, 1859, 4]] }));
  return { strap, history: new History(session, strap.history) };
};
it("lässt zwei Abrufe zugleich nacheinander laufen", async () => {
  const { history } = await start(), all = () => history.all(HistoryType.SLEEP, 1e9, parseSleep);
  expect((await Promise.all([all(), all(), all()])).map((r) => r.length)).toEqual([3, 3, 3]);
}, 30_000);
it("fragt neu, wenn auf dem Strap noch ein Abruf offen ist, und gibt irgendwann auf", async () => {
  const { strap, history } = await start();
  strap.stubborn = 2;
  expect(await history.all(HistoryType.SLEEP, 1e9, parseSleep)).toHaveLength(3);
  strap.stubborn = 4;
  await expect(history.fetch(HistoryType.SLEEP, 1e9)).rejects.toMatchObject({ code: 5 });
  // Danach geht es normal weiter.
  expect(await history.fetch(HistoryType.SLEEP, 1e9)).not.toBeNull();
}, 30_000);
it("holt am Ende nach, was beim ersten Versuch gestört war", async () => {
  const { strap, history } = await start(), log: string[] = [];
  strap.stubborn = 4;
  expect(await syncAll(history, await loadData(), (l) => log.push(l), () => {})).toEqual([]);
  expect(log.filter((l) => /^Schlaf|^Zweiter/.test(l))).toEqual([expect.stringContaining("Schlaf nicht abrufbar"), "Zweiter Versuch für das, was fehlte", expect.stringMatching(/^Schlaf: \d neu$/)]);
}, 30_000);
it("zeigt die Nacht, bevor Aktivitäten und Stress geholt sind", async () => {
  const { history } = await start(), order: string[] = [];
  await syncAll(history, await loadData(), () => {}, (l) => order.push(l), async () => { order.push("zeigen"); });
  expect(order.slice(0, order.indexOf("zeigen"))).toEqual(["Schlaf", "HRV", "Atmung", "Sauerstoff", "Ruhepuls", "Nachtwerte des Straps", "Puls und Schritte", "Temperatur"]);
  expect(order.slice(order.indexOf("zeigen") + 1)).toEqual(["Aktivitäten", "VO₂max", "Stress"]);
}, 30_000);
it("fragt vormittags nach, bis HRV und Puls der Nacht da sind, aber nicht endlos", () => {
  const whole = { hrv: 60, rhr: 50 };
  expect([nightDue(null, 7, 0), nightDue({ ...whole, hrv: null }, 7, 0), nightDue(whole, 7, 0), nightDue(null, 2, 0), nightDue(null, 15, 0), nightDue(null, 7, NIGHT_TRIES)]).toEqual([true, true, false, false, false, false]);
});
