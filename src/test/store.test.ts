import { strapSport } from "../lib/sports";
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteWorkout, exportAll, compareBackup, getCursor, importBackup, loadData, readBackup, saveJournal, saveWeight, saveWorkout, setMeta } from "../lib/db";
import { DEFAULT_PROFILE } from "../lib/model";
import { recorder, toWorkout, loadDraft } from "../lib/recorder";
import { syncAll } from "../lib/sync";
import { fromHex } from "../strap/bytes";
import { decodeTime, encodeTime, History, HistoryType, parseSpo2 } from "../strap/history";
import { Session } from "../strap/session";
import { hrvRecord, minuteRecord, readinessRecord, SimStrap, sleepRecord, temperatureRecord, TEST_KEY, workoutRecord } from "./sim-strap";

const now = Math.floor(Date.now() / 60_000) * 60, d = new Date(), midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime() / 1000;

describe("Abruf und Speicher", () => {
  it("liest die Startzeit eines Blocks zurück", () => expect(decodeTime(encodeTime(now))).toBe(now));

  it("liest Sauerstoff aus derselben Reihe wie Zepp, mit und ohne Fassungsbyte", () => {
    const row = (t: number, v: number, size: number) => { const b = new Uint8Array(size); new DataView(b.buffer).setUint32(0, t, true); b[4] = v; return [...b]; };
    const old = Uint8Array.from([...row(now, 97, 5), ...row(now + 60, 0x80 | 95, 5), ...row(now + 120, 127, 5)]), fresh = Uint8Array.from([2, ...row(now, 0x80 | 96, 65), ...row(now + 60, 98, 65)]), block = (data: Uint8Array) => ({ data, time: now, size: data.length });
    expect(HistoryType.SPO2).toBe(37);
    expect(parseSpo2(old, block(old))).toEqual([{ time: now, value: 97 }, { time: now + 60, value: 95 }]);
    expect(parseSpo2(fresh, block(fresh))).toEqual([{ time: now, value: 96 }, { time: now + 60, value: 98 }]);
  });

  it("holt alles, macht beim nächsten Mal dort weiter und übersteht eine Sicherung", async () => {
    const strap = new SimStrap(fromHex(TEST_KEY)), session = new Session(strap);
    await session.handshake(fromHex(TEST_KEY));
    const history = new History(session, strap.history), log: string[] = [];
    const rows = Array.from({ length: 1500 }, (_, i) => minuteRecord(i === 5 ? 255 : 60 + (i % 20), i % 50, i === 5 ? 0x73 : 0x70));
    strap.series[HistoryType.MINUTES] = { from: now - 1505 * 60, rows: [...rows, ...Array.from({ length: 5 }, () => new Uint8Array(8).fill(255))] };
    strap.series[HistoryType.TEMPERATURE] = { from: now - 100 * 60, rows: Array.from({ length: 100 }, (_, i) => temperatureRecord(i ? 33.5 : 12)) };
    strap.series[HistoryType.STRESS] = { from: now - 100 * 60, rows: Array.from({ length: 100 }, (_, i) => Uint8Array.of(i === 3 ? 255 : i)) };
    strap.records[HistoryType.SLEEP] = [sleepRecord({ time: midnight + 30000, belongs: midnight, stages: [[1410, 1499, 4], [1500, 1859, 5]] })];
    strap.records[HistoryType.RESTING] = [hrvRecord(midnight + 7200, 57)];
    strap.readiness = Array.from({ length: 20 }, (_, i) => readinessRecord(midnight - i * 86400, i === 3 ? 255 : 60, 52, 81));
    strap.records[HistoryType.HRV] = [40, 50, 60].map((v, i) => hrvRecord(midnight + 600 * i, v));

    expect(await syncAll(history, await loadData(), (l) => log.push(l), () => {})).toEqual([]);
    const data = await loadData(), from = now - 1505 * 60;
    expect([0, 5, 700, 1499].map((i) => data.minutes.hr(from + i * 60))).toEqual([60, null, 60, 79]);
    expect(data.minutes.worn(from + 300)).toBe(false);
    expect(data.minutes.steps(from + 49 * 60)).toBe(49);
    expect(data.minutes.temperature(now - 99 * 60)).toBe(33.5);
    expect(data.minutes.temperature(now - 100 * 60)).toBeNull();
    expect([0, 3, 99].map((i) => data.minutes.stress(now - (100 - i) * 60))).toEqual([0, null, 99]);
    expect(data.nights).toHaveLength(1);
    const kind = (k: string) => data.samples.filter((s) => s.kind === k).map((s) => s.value);
    expect(kind("hrv")).toEqual([40, 50, 60]);
    expect([kind("dayRhr"), kind("strapRhr").length, kind("strapHrv").length, new Set(kind("strapScore"))]).toEqual([[57], 20, 19, new Set([81])]);
    // Ungeschriebene Minuten am Ende werden beim nächsten Mal noch einmal abgefragt.
    expect(await getCursor(HistoryType.MINUTES)).toBe(from + 1500 * 60);

    await syncAll(history, data, (l) => log.push(l), () => {});
    expect(log.slice(-11)).toEqual(["Schlaf: 0 neu", "HRV: 0 neu", "Atmung: 0 neu", "Sauerstoff: 0 neu", "Ruhepuls: 0 neu", "Nachtwerte des Straps: 0 neu", "Puls und Schritte: 0 neu", "Temperatur: 0 neu", "Aktivitäten: 0 neu", "VO₂max: 0 neu", "Stress: 0 neu"]);

    await saveJournal("2026-12-01", ["alkohol"]);
    await saveWeight("2026-12-01", 80.5);
    const backup = await exportAll();
    await saveWeight("2026-12-01", null);
    await saveWeight("2026-12-02", 79);
    await saveJournal("2026-12-01", null);
    await saveJournal("2026-12-02", []);
    expect(backup).not.toContain(TEST_KEY);
    await saveWorkout({ id: "w", sport: "run", start: now - 60, end: now, pauses: [], hr: [], track: [], distance: null });
    await importBackup(readBackup(backup));
    expect((await loadData()).workouts).toHaveLength(1);
    expect((await loadData()).minutes.hr(from)).toBe(60);
    expect((await loadData()).journal).toEqual({ "2026-12-01": ["alkohol"], "2026-12-02": [] });
    // Sicherungen der ersten Fassung kennen weder Stress noch Tagebuch.
    const old = JSON.parse(backup);
    expect((await loadData()).weights).toEqual({ "2026-12-01": 80.5, "2026-12-02": 79 });
    expect(() => readBackup(JSON.stringify({ ...old, weights: { "2026-12-01": 5 } }))).toThrow("beschädigt");
    delete old.journal;
    delete old.weights;
    for (const c of old.minutes) delete c.stress;
    await importBackup(readBackup(JSON.stringify(old)));
    // Was hier schon gemessen ist, löscht eine solche Sicherung nicht.
    expect((await loadData()).minutes.stress(now - 60)).toBe(99);
    await deleteWorkout("w");
    expect((await loadData()).workouts).toHaveLength(0);
    expect(() => readBackup("{}")).toThrow("keine Sicherung");
    expect(() => readBackup(backup.replace('"hr":[', '"hr":["x",1,'))).toThrow("beschädigt");
  }, 20_000);
});

describe("Sicherung laden", () => {
  it("füllt nur Lücken und sagt vorher, was dazukommt", async () => {
    const w = (id: string, sport = "run") => ({ id, sport, start: now - 9000, end: now - 7200, pauses: [], hr: [], track: [], distance: null });
    await saveWorkout(w("alt")); await saveWorkout(w("weg"));
    const profile = { ...DEFAULT_PROFILE, age: 44 }, text = await exportAll(profile), b = readBackup(text);
    expect(b.profile).toEqual(profile);
    expect(Math.abs(b.created! - Date.now() / 1000)).toBeLessThan(5);
    // Ein unbrauchbares Profil fällt weg, der Rest bleibt.
    expect(readBackup(text.replace('"age":44', '"age":"x"')).profile).toBeNull();
    await deleteWorkout("weg"); await saveWorkout(w("alt", "ride"));
    expect(await compareBackup(b)).toMatchObject({ workouts: 1 });
    await importBackup(b);
    expect((await loadData()).workouts.filter((x) => ["alt", "weg"].includes(x.id)).map((x) => [x.id, x.sport]).sort()).toEqual([["alt", "ride"], ["weg", "run"]]);
    await deleteWorkout("alt"); await deleteWorkout("weg");
  });
  it("behält alle Einträge, die schnell hintereinander kommen", async () => {
    await Promise.all(["2026-11-01", "2026-11-02", "2026-11-03"].map((d) => saveJournal(d, ["kaffee"])));
    expect((await loadData()).journal).toMatchObject({ "2026-11-01": ["kaffee"], "2026-11-02": ["kaffee"], "2026-11-03": ["kaffee"] });
  });
});

describe("Freies Training", () => {
  it("heißt Klettern, gespeichert wie neu, anderes bleibt", async () => {
    const base = { start: now - 9000, end: now - 8000, pauses: [], hr: [], track: [], distance: null, strap: { active: 1000, kcal: 1 } };
    await saveWorkout({ ...base, id: "s-alt", sport: "other", name: "Freies Training" });
    await saveWorkout({ ...base, id: "s-tanz", start: now - 5000, end: now - 4000, sport: "other", name: "Tanzen" });
    expect((await loadData()).workouts.filter((w) => ["s-alt", "s-tanz"].includes(w.id)).map((w) => [w.sport, w.name])).toEqual([["other", "Tanzen"], ["climb", "Klettern"]]);
    await deleteWorkout("s-alt"); await deleteWorkout("s-tanz");
    expect([5, 16].map((n) => strapSport(n).name)).toEqual(["Klettern", "Klettern"]);
  });
});

describe("Aktivitäten vom Strap", () => {
  const t = now - 5 * 3600, own = { id: "eigene", sport: "bike", start: t + 3000, end: t + 4000, pauses: [], hr: [[t + 3001, 99], [t + 3950, 98]] as [number, number][], track: [], distance: 9000 };
  it("holt sie mit Puls, führt doppelte zusammen und überspringt unlesbare", async () => {
    const strap = new SimStrap(fromHex(TEST_KEY)), session = new Session(strap), log: string[] = [];
    await session.handshake(fromHex(TEST_KEY));
    const history = new History(session, strap.history);
    strap.workouts = [
      workoutRecord({ start: t, type: 52, seconds: 600, active: 540, kcal: 66, effect: [3.1, 1.2, 58], zones: { limits: [99, 119, 139, 150, 169, 190], seconds: [0, 0, 590, 10, 0, 0] }, hr: (s) => (s < 600 ? 120 : 180) }),
      workoutRecord({ start: t + 1500, type: 1, seconds: 60, hr: () => 100, version: 1 }),
      workoutRecord({ start: t + 2000, type: 5, seconds: 0, hr: () => 100 }),
      workoutRecord({ start: t + 3100, type: 223, seconds: 800, zones: { limits: [100, 300], seconds: [128, 5], packed: true }, hr: () => 140 }),
      workoutRecord({ start: t + 9000, type: 9999, seconds: 300, meters: 1234.4, effect: [2, 0, 300], hr: () => 255 }),
    ];
    await saveWorkout(own);
    expect(await syncAll(history, await loadData(), (l) => log.push(l), () => {})).toEqual(["Aktivitäten"]);
    expect(log).toContain("Aktivitäten nicht abrufbar: Error: 3 geholt, 1 nicht lesbar");
    let { workouts } = await loadData();
    expect(workouts.map((w) => [w.id, w.sport, w.name])).toEqual([[`s-${t + 9000}`, "other", "Aktivität"], ["eigene", "bike", undefined], [`s-${t}`, "strength", "Krafttraining"]]);
    expect(workouts[0]).toMatchObject({ distance: 1234, hr: [] });
    expect(workouts.map((w) => w.vo2max)).toEqual([undefined, undefined, 58]);
    expect(workouts[2]).toMatchObject({ end: t + 600, strap: { active: 540, kcal: 66, zones: { limits: [99, 119, 139, 150, 169, 190], seconds: [0, 0, 590, 10, 0, 0] } } });
    expect(log.some((l) => l.includes("Zonen bis 100/300 bpm: 128/5 s"))).toBe(true);
    // Ohne Zonen gespeichert, wie von früheren Fassungen: Sie kommen einmal nach.
    const strapOnly = workouts[2];
    await saveWorkout({ ...strapOnly, name: "Umbenannt", vo2max: undefined, strap: { active: 540, kcal: 66 } }); await setMeta("zonen-und-vo2max-gelesen", undefined);
    await syncAll(history, await loadData(), (l) => log.push(l), () => {});
    expect((await loadData()).workouts[2]).toMatchObject({ name: "Umbenannt", vo2max: 58, strap: { zones: { seconds: [0, 0, 590, 10, 0, 0] } } });
    await saveWorkout(strapOnly);
    expect([workouts[2].hr.length, new Set(workouts[2].hr.map((x) => x[1])).size]).toEqual([600, 1]);
    // Der eigene Puls bleibt, wo der Strap nichts hat. Seine Nachmessung füllt, was noch in die eigene Aufzeichnung fällt.
    expect([workouts[1].hr.length, workouts[1].hr[0][1], workouts[1].hr.at(-1)![1]]).toEqual([901, 99, 140]);
    // Drei Minuten danach misst der Strap weiter.
    expect([workouts[2].after!.length, workouts[2].after![0]]).toEqual([180, [t + 600, 180]]);

    expect(await syncAll(history, await loadData(), (l) => log.push(l), () => {})).toEqual([]);
    // Ältere Fassung: Der Puls danach fehlt und kommt einmal nach. Umbenanntes bleibt, Gelöschtes auch.
    await saveWorkout({ ...workouts[2], after: undefined, sport: "hiit" });
    await deleteWorkout(`s-${t + 9000}`);
    await setMeta("cursor.5", now); await setMeta("cursor.1005", undefined);
    await syncAll(history, await loadData(), (l) => log.push(l), () => {});
    ({ workouts } = await loadData());
    expect(workouts.map((w) => [w.id, w.sport, w.after?.length])).toEqual([["eigene", "bike", 80], [`s-${t}`, "hiit", 180]]);
    // Ein Gehen, das der Strap erst nach dem letzten Abruf einträgt, kommt trotzdem. Gelöschtes bleibt weg.
    strap.workouts.push(workoutRecord({ start: t + 5000, type: 3, seconds: 900, hr: () => 105 }));
    strap.workouts.sort((a, b) => a.start - b.start);
    log.length = 0;
    await syncAll(history, await loadData(), (l) => log.push(l), () => {});
    expect(log.filter((l) => l.startsWith("Aktivität nachgeholt"))).toHaveLength(1);
    ({ workouts } = await loadData());
    expect(workouts.map((w) => [w.id, w.sport])).toEqual([[`s-${t + 5000}`, "walk"], ["eigene", "bike"], [`s-${t}`, "hiit"]]);
    await setMeta("cursor.5", undefined);
    // Ein kaputter Pulsverlauf hält weder diese noch spätere Aktivitäten auf.
    strap.workouts.push({ ...workoutRecord({ start: t + 10000, type: 3, seconds: 600, hr: () => 100 }), detail: new Uint8Array([8, 0x7f]) }, workoutRecord({ start: t + 11000, type: 1, seconds: 600, hr: () => 150 }));
    await syncAll(history, await loadData(), (l) => log.push(l), () => {});
    ({ workouts } = await loadData());
    expect(workouts.slice(0, 2).map((w) => [w.id, w.hr.length])).toEqual([[`s-${t + 11000}`, 600], [`s-${t + 10000}`, 0]]);
    for (const x of [5000, 10000, 11000]) await deleteWorkout(`s-${t + x}`);
    await syncAll(history, await loadData(), (l) => log.push(l), () => {});
    expect((await loadData()).workouts).toHaveLength(2);
    await deleteWorkout("eigene");
    ({ workouts } = await loadData());
    expect(workouts.map((w) => w.id)).toEqual([`s-${t}`]);
  }, 20_000);
});

describe("Aufzeichnung", () => {
  let gps: (p: { timestamp: number; coords: { latitude: number; longitude: number; altitude: number | null; accuracy: number } }) => void;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_790_000_000_000 });
    vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
    vi.stubGlobal("navigator", { geolocation: { watchPosition: (fn: typeof gps) => { gps = fn; return 1; }, clearWatch: () => {} } });
  });
  const walk = (s: number, north: number) => { vi.setSystemTime(1_790_000_000_000 + s * 1000); gps({ timestamp: Date.now(), coords: { latitude: 47 + north / 111_195, longitude: 11, altitude: null, accuracy: 5 } }); };

  it("misst Strecke, lässt Pausen aus und sichert den Entwurf bis zum Speichern", async () => {
    recorder.start("run");
    walk(1, 0); walk(5, 12); recorder.pulse(140); walk(9, 24);
    recorder.pause();
    recorder.pulse(90); walk(20, 300);
    recorder.resume();
    walk(61, 306); walk(65, 318);
    expect(recorder.get()).toMatchObject({ distance: expect.closeTo(36, 0), gps: "gut", gaps: 0 });
    vi.setSystemTime(1_790_000_070_000);
    const w = recorder.finish()!;
    expect(w).toMatchObject({ distance: 36, end: 1_790_000_070, pauses: [[1_790_000_009, 1_790_000_020]] });
    expect(w.hr.map((x) => x[1])).toEqual([140]);
    expect(recorder.get()).toBeNull();
    const draft = await loadDraft();
    expect(toWorkout(draft!, draft!.saved).sport).toBe("run");
    await recorder.discard();
    expect(await loadDraft()).toBeUndefined();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});

describe("VO₂max vom Strap", () => {
  it("liest die letzte gültige VO₂max aus dem Trainingseffekt, blättert weiter und merkt sie sich", async () => {
    const strap = new SimStrap(fromHex(TEST_KEY)), session = new Session(strap), log: string[] = [];
    await session.handshake(fromHex(TEST_KEY));
    strap.effects = [{ end: now - 90000, last: 59, own: 57.4 }, { end: now - 80000, own: 58.2 }, { end: now - 70000 }, { end: now - 60000, last: 60 }];
    await syncAll(new History(session, strap.history), await loadData(), (l) => log.push(l), () => {});
    expect((await loadData()).samples.filter((s) => s.kind === "vo2max").map((s) => s.value)).toEqual([59, 58.2, 60]);
    expect(log).toContain("VO2max im Trainingseffekt: 3 von 4, zuletzt 60");
  });
});
