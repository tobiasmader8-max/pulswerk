import { DisconnectedError } from "../strap/ble";
import { HistoryType as T, parseBreath, parseHrv, parseMinutes, parseSleep, parseSpo2, parseStress, parseTemperature, type History } from "../strap/history";
import type { Log } from "../strap/session";
import { errorDetail } from "../errors";
import { getCursor, saveMinutes, saveNights, saveSamples } from "./db";
import type { Data, SampleKind } from "./model";

const DAY = 86400;
/** Puls und Schritte hält der Strap nur etwa 43 Stunden, Temperatur und Nachtwerte länger. */
/** Eigene Marke für die Temperatur: Die erste Fassung las nur zwei Tage, so holt sie den Rest einmal nach. */
const TEMPERATURE_CURSOR = 1046;
const FIRST = { minutes: 2 * DAY, nights: 30 * DAY };

/** Holt alles Neue. Scheitert eine Art, laufen die übrigen weiter. Liefert, was gescheitert ist. */
export async function syncAll(history: History, data: Data, log: Log, progress: (label: string) => void): Promise<string[]> {
  const now = Math.floor(Date.now() / 1000), failed: string[] = [];
  const part = async (label: string, cursor: number, first: number, job: (since: number) => Promise<number>) => {
    progress(label);
    try {
      log(`${label}: ${await job((await getCursor(cursor)) ?? now - first)} neu`);
    } catch (e) {
      if (e instanceof DisconnectedError) throw e;
      log(`${label} nicht abrufbar: ${errorDetail(e)}`);
      failed.push(label);
    }
  };
  const last = (list: { time: number }[], step: number) => list.reduce((m, r) => Math.max(m, r.time), 0) + step;

  await part("Schlaf", T.SLEEP, FIRST.nights, async (since) => {
    const list = await history.all(T.SLEEP, since, parseSleep);
    // Der Strap ergänzt eine Nacht mehrmals, der neueste Eintrag steht hinten und gewinnt.
    const nights = list.sort((a, b) => a.time - b.time).flatMap((r) => (r.night ? [r.night] : []));
    if (list.length) await saveNights(nights, [T.SLEEP, last(list, 1)]);
    return nights.length;
  });
  const samples = (label: string, kind: SampleKind, type: number, fetch: (since: number) => Promise<{ time: number; value: number }[]>) =>
    part(label, type, FIRST.nights, async (since) => {
      const list = (await fetch(since)).map((s) => ({ kind, time: s.time, value: s.value }));
      if (list.length) await saveSamples(list, [type, last(list, 1)]);
      return list.length;
    });
  await samples("HRV", "hrv", T.HRV, (s) => history.all(T.HRV, s, (b) => parseHrv(b).map((x) => ({ time: x.time, value: x.rmssd }))));
  await samples("Atmung", "breath", T.BREATH, (s) => history.all(T.BREATH, s, parseBreath));
  await samples("Sauerstoff", "spo2", T.SPO2, (s) => history.all(T.SPO2, s, parseSpo2));
  await part("Puls und Schritte", T.MINUTES, FIRST.minutes, async (since) => {
    const list = await history.series(T.MINUTES, since, parseMinutes);
    for (const m of list) data.minutes.put(m.time, m.hr, m.steps, m.worn);
    if (list.length) await saveMinutes(data.minutes, [T.MINUTES, last(list, 60)]);
    return list.length;
  });
  await part("Temperatur", TEMPERATURE_CURSOR, FIRST.nights, async (since) => {
    const list = await history.series(T.TEMPERATURE, since, parseTemperature);
    for (const m of list) data.minutes.putTemperature(m.time, m.value);
    if (list.length) await saveMinutes(data.minutes, [TEMPERATURE_CURSOR, last(list, 60)]);
    return list.length;
  });
  await part("Stress", T.STRESS, FIRST.nights, async (since) => {
    const list = await history.series(T.STRESS, since, parseStress);
    for (const m of list) data.minutes.putStress(m.time, m.value);
    if (list.length) await saveMinutes(data.minutes, [T.STRESS, last(list, 60)]);
    return list.length;
  });
  return failed;
}
