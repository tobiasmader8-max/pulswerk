import { afterEach, describe, expect, it, vi } from "vitest";
import { liveHeartRate, readBattery } from "../strap/ble";
import { bytes, concat, fromHex, toHex } from "../strap/bytes";
import { encodeTime, History, HistoryType, lastNight, nightHrv, parseHrv, parseSleep } from "../strap/history";
import { AuthError, Endpoint, Session } from "../strap/session";
import { hrvRecord, SimStrap, sleepRecord, TEST_KEY } from "./sim-strap";

afterEach(() => vi.useRealTimers());

async function connected() {
  const strap = new SimStrap(fromHex(TEST_KEY)), log: string[] = [];
  const session = new Session(strap, (l) => log.push(l));
  await session.handshake(fromHex(TEST_KEY));
  return { strap, session, log, history: new History(session, strap.history, (l) => log.push(l)) };
}
const midnight = new Date(2026, 9, 16).getTime() / 1000;
const NIGHT: [number, number, number][] = [[1410, 1499, 4], [1500, 1589, 5], [1590, 1599, 7], [1600, 1859, 8]];

describe("Verbindung", () => {
  it("meldet sich an und liest verschlüsselt den Akku", async () => {
    const { strap, session } = await connected();
    expect(await readBattery(session)).toBe(77);
    expect(strap.phoneAcks).toBeGreaterThan(0);
  });
  it("erkennt einen falschen Schlüssel", async () => {
    const s = new Session(new SimStrap(fromHex(TEST_KEY)));
    await expect(s.handshake(new Uint8Array(16))).rejects.toMatchObject({ status: 0x26, constructor: AuthError });
  });
  it("sendet Verlorenes noch einmal", async () => {
    const { strap, session } = await connected();
    strap.loseNextEncrypted = true;
    await session.send(Endpoint.BATTERY, bytes(3));
    expect(strap.received.filter((m) => m.endpoint === Endpoint.BATTERY)).toHaveLength(2);
  });
  it("beantwortet Lebenszeichen ohne Bestätigung zu verlangen", async () => {
    const { strap } = await connected();
    strap.push(Endpoint.CONNECT, bytes(3));
    await vi.waitFor(() => expect(strap.received.at(-1)).toMatchObject({ endpoint: Endpoint.CONNECT, payload: bytes(4), flags: 3 }));
  });
  it("schreibt mit, was der Strap zu Trainings meldet, und antwortet nicht darauf", async () => {
    const { strap, log } = await connected(), before = strap.received.length;
    strap.push(Endpoint.WORKOUT, bytes(0x11, 0x01, 0x06));
    await vi.waitFor(() => expect(log.at(-1)).toBe("Training 0019: 110106"));
    expect(strap.received).toHaveLength(before);
  });
  it("bricht Wartendes ab, sobald die Verbindung weg ist", async () => {
    const { session } = await connected();
    const waiting = session.request(Endpoint.HEART_RATE, bytes(3, 1), () => false);
    session.close(new Error("weg"));
    await expect(waiting).rejects.toThrow("weg");
  });
  it("schreibt weder Schlüssel noch Anmeldedaten ins Protokoll", async () => {
    const { log, strap } = await connected();
    const text = log.join("\n");
    expect(text).not.toContain(TEST_KEY);
    for (const m of strap.received.filter((x) => x.endpoint === Endpoint.AUTH && x.payload.length > 1)) expect(text).not.toContain(toHex(m.payload.slice(4)));
  });
  it("liefert den Live-Puls, sonst über den Standarddienst", async () => {
    const { strap, session } = await connected(), standardHeartRate = vi.fn(async () => {}), seen: number[] = [];
    const stop = await liveHeartRate(session, { standardHeartRate }, (b) => seen.push(b), () => {});
    expect(seen).toEqual([62]);
    stop();
    strap.refuseLive = true;
    await liveHeartRate(session, { standardHeartRate }, () => {}, () => {});
    expect(standardHeartRate).toHaveBeenCalledOnce();
  });
});

describe("Verlauf", () => {
  it("sendet die Ortszeit mit Versatz", () => {
    const t = encodeTime(midnight + 3723);
    expect([...t.slice(0, 7)]).toEqual([0xea, 0x07, 10, 16, 1, 2, 3]);
    expect((t[7] << 24) >> 24).toBe(0 - new Date(midnight * 1000).getTimezoneOffset() / 15);
  });
  it("holt alle Blöcke der Nacht", async () => {
    const { strap, history } = await connected();
    strap.records[HistoryType.SLEEP] = [
      sleepRecord({ time: midnight - 80000, belongs: midnight - 86400, stages: [[1400, 1800, 4]] }),
      sleepRecord({ time: midnight + 10, belongs: midnight, stages: [], main: false }),
      sleepRecord({ time: midnight + 30000, belongs: midnight, stages: NIGHT }),
    ];
    strap.records[HistoryType.HRV] = [hrvRecord(midnight - 7200, 200), ...[40, 50, 60].map((v, i) => hrvRecord(midnight + 600 * i, v))];
    const records = await history.all(HistoryType.SLEEP, midnight - 2 * 86400, parseSleep);
    expect(records).toHaveLength(3);
    const night = lastNight(records)!;
    expect(night).toMatchObject({ start: midnight - 1800, end: midnight + 7 * 3600, score: 84, heartRate: 58, minutes: { tief: 90, leicht: 90, rem: 260, wach: 10 } });
    expect(night.stages.map((s) => s.kind)).toEqual(["leicht", "tief", "wach", "rem"]);
    for (let i = 1; i < night.stages.length; i++) expect(night.stages[i].start).toBe(night.stages[i - 1].end);
    expect(nightHrv(await history.all(HistoryType.HRV, night.start - 7200, parseHrv), night)).toBe(50);
  });
  it("schließt einen gestörten Abruf ab, der nächste klappt", async () => {
    const { strap, history } = await connected();
    strap.records[HistoryType.SLEEP] = [sleepRecord({ time: midnight + 30000, belongs: midnight, stages: NIGHT })];
    strap.dropPacket = 3;
    await expect(history.all(HistoryType.SLEEP, midnight, parseSleep)).rejects.toMatchObject({ code: 6 });
    expect(strap.received.at(-1)!.payload).toEqual(bytes(3, 6));
    expect(await history.all(HistoryType.SLEEP, midnight, parseSleep)).toHaveLength(1);
  });
  it("kommt mit leerem Verlauf und angeschnittenen Daten zurecht", async () => {
    const { history } = await connected();
    expect(await history.all(HistoryType.SLEEP, midnight, parseSleep)).toEqual([]);
    const one = sleepRecord({ time: midnight, belongs: midnight, stages: NIGHT });
    expect(parseSleep(concat(one, one.slice(0, 100)))).toHaveLength(1);
    expect(lastNight([])).toBeNull();
  });
  it("ergänzt bei Version 0 die fehlende Minute am Ende", () => {
    const [r] = parseSleep(sleepRecord({ time: midnight, belongs: midnight, stages: NIGHT, version: 0, end: 1859 }));
    expect(r.night!.end).toBe(midnight + 7 * 3600);
  });
});
