import { useCallback, useEffect, useRef, useState } from "react";
import { errorDetail, errorText } from "./errors";
import { chooseStrap, rememberStrap } from "./platform";
import { DisconnectedError, liveHeartRate, readBattery, type StrapRadio } from "./strap/ble";
import { History, HistoryType, lastNight, nightHrv, parseHrv, parseSleep, type Night } from "./strap/history";
import { Session } from "./strap/session";

export type StepId = "radio" | "login" | "battery" | "pulse" | "night";
export type Step = { state: "idle" | "busy" | "ok" | "bad"; note?: string };
type Steps = Record<StepId, Step>;
const IDLE: Steps = { radio: { state: "idle" }, login: { state: "idle" }, battery: { state: "idle" }, pulse: { state: "idle" }, night: { state: "idle" } };

export type Phase = "off" | "choosing" | "connecting" | "on";
type Connection = { link: StrapRadio; session: Session; history: History; stopPulse: () => void; lost: boolean };

export function useStrap() {
  const [phase, setPhase] = useState<Phase>("off");
  const [steps, setSteps] = useState<Steps>(IDLE);
  const [error, setError] = useState<string | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [night, setNight] = useState<{ night: Night; hrv: number | null } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const current = useRef<Connection | null>(null);
  const attempt = useRef(0);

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

  const disconnect = useCallback(() => {
    const c = current.current;
    if (!c) return;
    c.stopPulse();
    c.link.close();
  }, []);

  useEffect(() => disconnect, [disconnect]);

  const connect = useCallback(async (key: Uint8Array, all: boolean, accepted: () => void) => {
    const mine = ++attempt.current;
    setError(null);
    setSteps(IDLE);
    setBpm(null);
    setPhase("choosing");
    let link: StrapRadio | null = null;
    try {
      const chosen = await chooseStrap(all);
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
      }), () => undefined);
      const session = new Session(link, write);
      c = { link, session, history: new History(session, link.history, write), stopPulse: () => {}, lost };
      if (lost) throw new DisconnectedError();
      const open = c, radio = link;
      await step("login", () => session.handshake(key), () => undefined);
      accepted();
      rememberStrap(chosen.id);
      current.current = open;
      setPhase("on");
      await radio.firmware().then((v) => write(`Firmware ${v}`), () => write("Firmware nicht lesbar"));
      await step("battery", () => readBattery(session), (v) => `${v} %`).catch(() => {});
      await step("pulse", async () => {
        const stop = await liveHeartRate(session, radio, setBpm, write);
        if (open.lost) stop(); else open.stopPulse = stop;
      }, () => undefined).catch(() => {});
      if (!open.lost) await loadNight();
    } catch (e) {
      write(`Abbruch: ${errorDetail(e)}`);
      link?.close();
      if (attempt.current !== mine) return;
      setError(errorText(e));
      setPhase("off");
    }
  }, [loadNight, step, write]);

  return { phase, steps, error, bpm, night, log, connect, disconnect, loadNight };
}
