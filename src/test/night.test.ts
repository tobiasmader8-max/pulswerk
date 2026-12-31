import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { loadData } from "../lib/db";
import { buildDays } from "../lib/metrics";
import { dayKey, dayStart, DEFAULT_PROFILE } from "../lib/model";
import { syncAll } from "../lib/sync";
import { fromHex } from "../strap/bytes";
import { History, HistoryType } from "../strap/history";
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
