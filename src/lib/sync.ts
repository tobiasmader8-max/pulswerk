import { DisconnectedError } from "../strap/ble";
import { TimeoutError } from "../strap/emitter";
import { HistoryError, HistoryType as T, parseBreath, parseHrv, parseMinutes, parseResting, parseSleep, parseSpo2, parseStress, parseTemperature, type History, type Night } from "../strap/history";
import type { Log } from "../strap/session";
import { parseEffect, parsePulse, parseSummary } from "../strap/workouts";
import { errorDetail } from "../errors";
import { addStrapExtras, getCursor, getDeleted, getMeta, getNights, getWorkoutIds, saveMinutes, saveNights, saveSamples, saveStrapWorkout, setMeta, type StrapExtra } from "./db";
import { dayKey, type Data, type SampleKind } from "./model";
import { strapSport } from "./sports";

const DAY = 86400;
/** Eigene Marke für die Temperatur: Die erste Fassung las nur zwei Tage, so holt sie den Rest einmal nach. */
const TEMPERATURE_CURSOR = 1046;
/** Puls und Schritte hält der Strap nur etwa 43 Stunden, das andere länger. */
/** Marke für die Nachtwerte aus dem eigenen Dienst des Straps. */
const READINESS_CURSOR = 2049;
/** Die erste Fassung ließ den Puls nach dem Ende einer Aktivität weg. Mit neuer Marke wird er einmal nachgeholt. */
const WORKOUT_CURSOR = 1005, AFTER = 900;
/** Von selbst erkannte Aktivitäten trägt der Strap manchmal erst nach, wenn schon eine spätere abgeholt ist. So weit zurück sucht jeder Abruf nach fehlenden. */
const RECHECK = 3 * DAY, SLEEP_AGAIN = 4 * DAY, EXTRAS_READ = "zonen-und-vo2max-gelesen";
const FIRST = { workouts: 60 * DAY, minutes: 2 * DAY, nights: 30 * DAY };

const when = (t: number) => new Date(t * 1000).toLocaleString("de-DE", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
/** Holt alles Neue. Scheitert eine Art, laufen die übrigen weiter, und am Ende bekommt sie einen zweiten Versuch. Liefert, was gescheitert ist. */
export async function syncAll(history: History, data: Data, log: Log, progress: (label: string) => void, /** Sobald alles für Schlaf und Erholung gespeichert ist. */ night: () => Promise<void> = async () => {}): Promise<string[]> {
  const now = Math.floor(Date.now() / 1000), failed: string[] = [];
  const later: (() => Promise<void>)[] = [];
  const part = async (label: string, cursor: number, first: number, job: (since: number) => Promise<number>) => {
    const run = async () => {
      progress(label);
      try {
        log(`${label}: ${await job((await getCursor(cursor)) ?? now - first)} neu`);
        return null;
      } catch (e) {
        if (e instanceof DisconnectedError) throw e;
        log(`${label} nicht abrufbar: ${errorDetail(e)}`);
        return e;
      }
    };
    const e = await run();
    // Nur wenn die Übertragung gestört war. Was der Strap lesbar geschickt hat, wird beim zweiten Mal nicht anders.
    if (e instanceof HistoryError || e instanceof TimeoutError) later.push(async () => { if (await run()) failed.push(label); }); else if (e) failed.push(label);
  };
  const retry = async () => {
    if (later.length) log("Zweiter Versuch für das, was fehlte");
    for (const run of later.splice(0)) await run();
  };
  const last = (list: { time: number }[], step: number) => list.reduce((m, r) => Math.max(m, r.time), 0) + step;

  await part("Schlaf", T.SLEEP, FIRST.nights, async (since) => {
    // Eine Nacht wächst im Strap weiter, manchmal unter derselben Zeit. Wer nur Neueres holt, behielte die halbe, darum kommen die letzten Tage jedes Mal mit.
    const list = await history.all(T.SLEEP, Math.min(since, now - SLEEP_AGAIN), parseSleep);
    // Der Strap ergänzt eine Nacht mehrmals, der neueste Eintrag steht hinten und gewinnt.
    const nights = new Map(list.sort((a, b) => a.time - b.time).flatMap((r) => (r.night ? [[dayKey(r.night.end), r.night] as const] : [])));
    const old = new Map((await getNights()).map((n) => [n.day, JSON.stringify(n.night)])), fresh = [...nights].filter(([day, n]) => old.get(day) !== JSON.stringify(n)).map(([, n]) => n);
    if (fresh.length || last(list, 1) > since) await saveNights(fresh, [T.SLEEP, Math.max(since, last(list, 1))]);
    const newest = [...nights.values()].reduce<Night | null>((a, n) => (a && a.end > n.end ? a : n), null);
    if (newest) log(`Letzte Nacht im Strap: ${when(newest.start)} bis ${when(newest.end)}, ${fresh.includes(newest) ? "neu" : "schon"} gespeichert`);
    return fresh.length;
  });
  const samples = (label: string, kind: SampleKind, type: number, fetch: (since: number) => Promise<{ time: number; value: number }[]>) =>
    part(label, type, FIRST.nights, async (since) => {
      const list = (await fetch(since)).map((s) => ({ kind, time: s.time, value: s.value }));
      if (list.length) await saveSamples(list, [type, last(list, 1)]);
      return list.length;
    });
  await samples("HRV", "hrv", T.HRV, (s) => history.all(T.HRV, s, (b) => parseHrv(b).map((x) => ({ time: x.time, value: x.rmssd }))));
  await samples("Atmung", "breath", T.BREATH, (s) => history.all(T.BREATH, s, parseBreath));
  await samples("Sauerstoff", "oxygen", T.SPO2, (s) => history.all(T.SPO2, s, parseSpo2));
  await samples("Ruhepuls", "dayRhr", T.RESTING, (s) => history.all(T.RESTING, s, parseResting));
  await part("Nachtwerte des Straps", READINESS_CURSOR, FIRST.workouts, async (since) => {
    // Der Strap ergänzt die letzten Tage noch, darum werden sie jedes Mal neu geholt.
    const list = await history.readiness(since - 3 * DAY), newest = list.reduce((m, r) => Math.max(m, r.day), 0);
    const rows = list.flatMap((r) => ([["strapRhr", r.rhr], ["strapHrv", r.hrv], ["strapScore", r.score]] as const).flatMap(([kind, value]) => (value === null ? [] : [{ kind, time: r.day, value }])));
    if (rows.length) await saveSamples(rows, [READINESS_CURSOR, newest]);
    return list.filter((r) => r.day > since).length;
  });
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
  // Alles für Schlaf und Erholung ist da. Es soll nicht auf den Rest warten, und was davon fehlte, kommt zuerst noch einmal dran.
  await retry();
  await night();
  await part("Aktivitäten", WORKOUT_CURSOR, FIRST.workouts, async (since) => {
    const known = (await getCursor(T.WORKOUT)) ?? 0, have = new Set([...(await getWorkoutIds()), ...(await getDeleted())]);
    // Einmal alles neu durchsehen, weil frühere Fassungen Zonen und VO₂max des Straps nicht gelesen haben.
    const again = !(await getMeta<boolean>(EXTRAS_READ)), extras = new Map<string, StrapExtra>();
    let cursor = Math.min(since, now - (again ? FIRST.workouts : RECHECK)), count = 0, unreadable = 0;
    for (let i = 0; i < 300; i++) {
      const block = await history.fetch(T.WORKOUT, cursor);
      if (!block) break;
      const next = block.time + 1, fresh = next > since;
      try {
        const s = parseSummary(block);
        if (s) extras.set(`s-${s.start}`, { ...(s.zones && { zones: s.zones }), ...(s.vo2max && { vo2max: s.vo2max }) });
        if (s && !fresh && have.has(`s-${s.start}`)) { if (next <= cursor) break; cursor = next; continue; }
        if (!s) { log(`Aktivität ohne Dauer ausgelassen, ${when(block.time)}`); if (next <= cursor) break; cursor = next; continue; }
        const end = s.start + s.total;
        let pulse: [number, number][] = [];
        // Ohne lesbaren Verlauf bleiben die Minutenwerte.
        try {
          // Kurzfassung und Verlauf gehören zusammen und werden mit derselben Zeit abgefragt.
          const detail = await history.fetch(T.WORKOUT_DETAIL, cursor);
          if (detail) pulse = parsePulse(detail, s.start, end + AFTER);
        } catch (e) { if (e instanceof DisconnectedError) throw e; log(`Pulsverlauf einer Aktivität nicht lesbar: ${errorDetail(e)}`); }
        const hr = pulse.filter(([t]) => t < end), after = pulse.filter(([t]) => t >= end);
        await saveStrapWorkout({ id: `s-${s.start}`, ...strapSport(s.type), start: s.start, end, pauses: [], hr, after, track: [], distance: s.distance, ...(s.vo2max && { vo2max: s.vo2max }), strap: { active: s.active, kcal: s.kcal, ...(s.zones && { zones: s.zones }) } }, [WORKOUT_CURSOR, Math.max(next, since)], fresh && next <= known);
        log(`Aktivität${fresh ? "" : " nachgeholt"}: Art ${s.type}, ${when(s.start)}, ${Math.round(s.total / 60)} min, ${hr.length} Pulswerte, Zonen ${s.zones ? `bis ${s.zones.limits.join("/")} bpm: ${s.zones.seconds.join("/")} s` : "keine"}, VO2max ${s.vo2max ?? "keine"}`);
        count++;
      } catch (e) {
        if (e instanceof DisconnectedError) throw e;
        log(`Aktivität übersprungen, ${when(block.time)}: ${errorDetail(e)}`);
        if (fresh) unreadable++;
      }
      if (next <= cursor) break;
      cursor = next;
    }
    const added = await addStrapExtras(extras), fit = [...extras.values()].filter((x) => x.vo2max).length;
    if (added) log(`Zonen oder VO2max des Straps bei ${added} Aktivitäten nachgetragen`);
    if (again) log(`VO2max in ${fit} von ${extras.size} Aktivitäten des Straps`);
    if (again) await setMeta(EXTRAS_READ, true);
    if (unreadable) throw new Error(`${count} geholt, ${unreadable} nicht lesbar`);
    return count;
  });
  await part("VO₂max", T.EFFECT, FIRST.workouts, async (since) => {
    const found: { kind: SampleKind; time: number; value: number }[] = [];
    let cursor = since, seen = 0;
    try {
      for (let i = 0; i < 300; i++) {
        const block = await history.fetch(T.EFFECT, cursor);
        if (!block?.data.length) break;
        const e = parseEffect(block), next = Math.max(e.time, block.time) + 1;
        seen++;
        if (e.vo2max !== null) found.push({ kind: "vo2max", time: e.time, value: e.vo2max });
        if (next <= cursor) break;
        cursor = next;
      }
    } catch (e) {
      // Nicht jede Fassung des Straps bietet das an. Dann rechnet Pulswerk selbst, ein Fehler für dich ist es nicht.
      if (e instanceof DisconnectedError) throw e;
      log(`Trainingseffekt nicht lesbar: ${errorDetail(e)}`);
    }
    if (seen) log(`VO2max im Trainingseffekt: ${found.length} von ${seen}${found.length ? `, zuletzt ${found.at(-1)!.value}` : ""}`);
    if (found.length) await saveSamples(found, [T.EFFECT, cursor]);
    return found.length;
  });
  await part("Stress", T.STRESS, FIRST.nights, async (since) => {
    const list = await history.series(T.STRESS, since, parseStress);
    for (const m of list) data.minutes.putStress(m.time, m.value);
    if (list.length) await saveMinutes(data.minutes, [T.STRESS, last(list, 60)]);
    return list.length;
  });
  await retry();
  return failed;
}

/** So oft fragt Pulswerk nach einer fehlenden Nacht, im Abstand einer Minute. Wer den Strap nicht getragen hat, soll nicht ewig warten. */
export const NIGHT_TRIES = 45, NIGHT_WAIT = 60_000;
/** Der Strap schreibt die Nacht erst eine Weile nach dem Aufstehen fertig. Vormittags lohnt es sich darum, nach ihr zu fragen, bis HRV und Puls dabei sind. */
export const nightDue = (sleep: { hrv: number | null; rhr: number | null } | null | undefined, hour: number, tries: number) => hour >= 4 && hour < 14 && tries < NIGHT_TRIES && !(sleep && sleep.hrv !== null && sleep.rhr !== null);
