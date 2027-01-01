import { useCallback, useEffect, useRef, useState } from "react";
import { errorDetail, errorText } from "./errors";
import { chooseStrap, recallStrap, rememberStrap } from "./platform";
import { DisconnectedError, liveHeartRate, RadioError, readBattery, type Chosen, type StrapRadio } from "./strap/ble";
import { History, HistoryType, lastNight, nightHrv, parseHrv, parseSleep, type Night } from "./strap/history";
import { AuthError, Session } from "./strap/session";

export type StepId = "radio" | "login" | "battery" | "pulse" | "night";
export type Step = { state: "idle" | "busy" | "ok" | "bad"; note?: string };
type Steps = Record<StepId, Step>;
/** Wartezeiten vor neuen Versuchen, wenn die Verbindung von selbst abreißt. */
const RETRY = [2, 5, 10, 20, 30, 60];
const IDLE: Steps = { radio: { state: "idle" }, login: { state: "idle" }, battery: { state: "idle" }, pulse: { state: "idle" }, night: { state: "idle" } };

export type Phase = "off" | "choosing" | "connecting" | "on";
type Connection = { link: StrapRadio; session: Session; history: History; stopPulse: () => void; lost: boolean };

export function useStrap(onReady: (history: History, log: (line: string) => void) => Promise<void>, onPulse: (bpm: number) => void, /** Während einer Aktivität hören die Versuche nie auf. */ insist: () => boolean) {
  const [phase, setPhase] = useState<Phase>("off");
  const [steps, setSteps] = useState<Steps>(IDLE);
  const [error, setError] = useState<string | null>(null);
  /** Es braucht einen Fingertipp zum Verbinden, von selbst geht es nicht oder nicht mehr. */
  const [needsTap, setNeedsTap] = useState(false);
  /** Der Strap nimmt den Schlüssel nicht an. Neue Versuche helfen nicht, bis er stimmt. */
  const [rejected, setRejected] = useState(false);
  /** Wann der nächste Versuch von selbst beginnt, in Millisekunden. */
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [night, setNight] = useState<{ night: Night; hrv: number | null } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const current = useRef<Connection | null>(null);
  const attempt = useRef(0);
  const again = useRef<{ key: Uint8Array; chosen: Chosen; tries: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const connectRef = useRef<(key: Uint8Array, all: boolean, accepted: () => void, known?: Chosen) => Promise<void>>(async () => {});
  /** Im Hintergrund kein Live-Puls, das schont die Akkus. */
  const resting = useRef(false);
  const ready = useRef(onReady), pulse = useRef(onPulse), insists = useRef(insist);
  useEffect(() => { ready.current = onReady; pulse.current = onPulse; insists.current = insist; });

  const write = useCallback((line: string) => {
    const t = new Date().toTimeString().slice(0, 8);
    setLog((old) => [...old.slice(-299), `${t} ${line}`]);
  }, []);

  /** Führt einen Prüfschritt aus und zeigt sein Ergebnis an. */
  const step = useCallback(async <T,>(id: StepId, job: () => Promise<T>, note: (v: T) => string | undefined): Promise<T> => {
    setSteps((s) => ({ ...s, [id]: { state: "busy" } }));
    try {
      const v = await job();
      setSteps((s) => ({ ...s, [id]: { state: "ok", note: note(v) } }));
      return v;
    } catch (e) {
      write(`Fehler bei ${id}: ${errorDetail(e)}`);
      setSteps((s) => ({ ...s, [id]: { state: "bad", note: errorText(e) } }));
      throw e;
    }
  }, [write]);

  const loadNight = useCallback(async () => {
    const c = current.current;
    if (!c) return;
    await step("night", async () => {
      const since = Math.floor(Date.now() / 1000) - 3 * 86400;
      const records = await c.history.all(HistoryType.SLEEP, since, parseSleep);
      write(`${records.length} Schlafeinträge, ${records.filter((r) => r.night).length} mit Nacht`);
      const found = lastNight(records);
      if (!found) { setNight(null); return null; }
      // Scheitert nur die HRV, ist die Nacht trotzdem da.
      const samples = await c.history.all(HistoryType.HRV, found.start, parseHrv).catch((e) => {
        if (e instanceof DisconnectedError) throw e;
        write(`HRV nicht abrufbar: ${errorDetail(e)}`);
        return [];
      });
      write(`${samples.length} HRV-Werte`);
      setNight({ night: found, hrv: nightHrv(samples, found) });
      return found;
    }, (n) => (n ? "Abgerufen" : "Abruf klappt, aber keine Nacht in den letzten drei Tagen")).catch(() => {});
  }, [step, write]);

  const startPulse = useCallback((c: Connection) => step("pulse", async () => {
    const stop = await liveHeartRate(c.session, c.link, (v) => { if (!resting.current) setBpm(v); pulse.current(v); }, write);
    if (c.lost || resting.current) stop(); else c.stopPulse = stop;
  }, () => undefined).catch(() => {}), [step, write]);
  /** Nur in der App: Live-Puls aus, solange sie im Hintergrund ist. */
  const rest = useCallback((on: boolean) => {
    if (resting.current === on) return;
    resting.current = on;
    const c = current.current;
    if (!c) return;
    if (on) { c.stopPulse(); c.stopPulse = () => {}; setBpm(null); } else void startPulse(c);
  }, [startPulse]);

  /** Der Strap ist schon gewählt, darum braucht ein neuer Versuch keinen Fingertipp. */
  const retry = useCallback(() => {
    const a = again.current;
    if (!a || (a.tries >= RETRY.length && !insists.current())) { setNeedsTap(true); return; }
    clearTimeout(timer.current);
    const wait = RETRY[Math.min(a.tries++, RETRY.length - 1)] * 1000;
    setRetryAt(Date.now() + wait);
    timer.current = setTimeout(() => void connectRef.current(a.key, false, () => {}, a.chosen), wait);
  }, []);

  const resume = useCallback(() => {
    const a = again.current;
    if (!a) return false;
    a.tries = 0;
    clearTimeout(timer.current);
    void connectRef.current(a.key, false, () => {}, a.chosen);
    return true;
  }, []);

  const disconnect = useCallback(() => {
    again.current = null;
    clearTimeout(timer.current);
    setRetryAt(null);
    setNeedsTap(true);
    const c = current.current;
    if (!c) return;
    c.stopPulse();
    c.link.close();
  }, []);

  useEffect(() => disconnect, [disconnect]);

  const connect = useCallback(async (key: Uint8Array, all: boolean, accepted: () => void, known?: Chosen) => {
    clearTimeout(timer.current);
    if (!known) again.current = null;
    else again.current ??= { key, chosen: known, tries: 0 };
    setNeedsTap(false);
    setRejected(false);
    setRetryAt(null);
    const mine = ++attempt.current;
    setError(null);
    setSteps(IDLE);
    setBpm(null);
    setPhase(known ? "connecting" : "choosing");
    let link: StrapRadio | null = null;
    try {
      const chosen = known ?? (await chooseStrap(all));
      setPhase("connecting");
      let c: Connection | null = null, lost = false;
      link = await step("radio", () => chosen.open(write, () => {
        lost = true;
        write("Verbindung getrennt");
        if (c) { c.lost = true; c.stopPulse(); c.session.close(new DisconnectedError()); }
        // Die Abmeldung eines alten Versuchs darf den neuen nicht stören.
        if (attempt.current !== mine) return;
        current.current = null;
        setBpm(null);
        setPhase("off");
        retry();
      }), () => undefined);
      const session = new Session(link, write);
      c = { link, session, history: new History(session, link.history, write), stopPulse: () => {}, lost };
      if (lost) throw new DisconnectedError();
      const open = c, radio = link;
      await step("login", () => session.handshake(key), () => undefined);
      accepted();
      rememberStrap(chosen.id);
      again.current = { key, chosen, tries: 0 };
      current.current = open;
      setPhase("on");
      await radio.firmware().then((v) => write(`Firmware ${v}`), () => write("Firmware nicht lesbar"));
      await step("battery", () => readBattery(session), (v) => `${v} %`).catch(() => {});
      if (!resting.current) await startPulse(open);
      // Erst der Abruf für die Seiten. Die Probe für die Strap-Seite fragt dasselbe noch einmal und hielte ihn sonst auf.
      if (!open.lost) await ready.current(open.history, write);
      if (!open.lost) await loadNight();
    } catch (e) {
      write(`Abbruch: ${errorDetail(e)}`);
      link?.close();
      if (attempt.current !== mine) return;
      setError(errorText(e));
      setPhase("off");
      // Status 5: Auf dem Strap läuft gerade ein Training. Der Schlüssel stimmt also.
      if (e instanceof RadioError && e.reason === "neu wählen") { again.current = null; setNeedsTap(true); }
      else if (known && e instanceof AuthError && e.status === 5 && insists.current()) retry();
      else if (e instanceof AuthError) { again.current = null; if (e.status === 5) setNeedsTap(true); else setRejected(true); } else if (known) retry(); else setNeedsTap(true);
    }
  }, [loadNight, retry, startPulse, step, write]);
  useEffect(() => { connectRef.current = connect; }, [connect]);

  /** Verbindet beim Öffnen der Seite mit dem zuletzt benutzten Strap. */
  const auto = useCallback(async (key: Uint8Array) => {
    const before = attempt.current;
    const found = await recallStrap().catch((e) => errorDetail(e));
    if (attempt.current !== before) return;
    if (typeof found === "string") { write(`Automatisch verbinden geht nicht: ${found}`); setNeedsTap(true); return; }
    write("Verbinde automatisch");
    await connect(key, false, () => {}, found);
  }, [connect, write]);

  return { auto, needsTap, rejected, retryAt, phase, steps, error, bpm, night, log, connect, disconnect, resume, rest, loadNight, write, history: () => current.current?.history ?? null };
}
