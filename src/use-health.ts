import { useCallback, useEffect, useRef, useState } from "react";
import { loadHealth, planHealth, saveHealth, type HealthState } from "./lib/apple-health";
import { dayStart, type Weights } from "./lib/model";
import { IN_APP } from "./platform";

export type Health = { on: boolean; state: HealthState | null; busy: boolean; turn: (on: boolean) => void };

/** Gleicht das Gewicht mit Apple Health ab. `weights` ist null, solange nichts geladen ist oder nur Beispieldaten zu sehen sind. */
export function useHealth(weights: Weights | null, take: (list: Weights) => Promise<void>, log: (line: string) => void): Health {
  const [on, setOn] = useState(() => IN_APP && loadHealth().on), [state, setState] = useState<HealthState | null>(null), [busy, setBusy] = useState(false);
  const now = useRef({ weights, take }), running = useRef(false), more = useRef(false);
  useEffect(() => { now.current = { weights, take }; });

  const sync = useCallback(async () => {
    if (!IN_APP || !loadHealth().on) return;
    // Was währenddessen eingetragen wird, kommt gleich danach dran.
    if (running.current) { more.current = true; return; }
    running.current = true; setBusy(true);
    try {
      do {
        more.current = false;
        const mine = now.current.weights;
        if (!mine) break;
        const n = await import("./native"), open = await n.openHealth();
        setState(open.state);
        if (open.text) log(`Apple Health: ${open.text}`);
        if (open.state !== "an") { if (open.state === "fehlt") { saveHealth({ ...loadHealth(), on: false }); setOn(false); } break; }
        const before = loadHealth().agreed, plan = planHealth(mine, await n.readHealth(), before, Date.now() / 1000), agreed = { ...plan.agreed };
        const span = (day: string) => ({ from: dayStart(day), to: dayStart(day, 1) });
        // Nur was angekommen ist, gilt als abgeglichen. Alles andere kommt beim nächsten Mal wieder dran.
        const failed = (day: string, e: unknown) => { log(`Apple Health, ${day}: ${e instanceof Error ? e.message : String(e)}`); setState("fehler"); if (day in before) agreed[day] = before[day]; else delete agreed[day]; };
        for (const { day, kg, time } of plan.push) await n.writeHealth(span(day), { kg, time }).catch((e) => failed(day, e));
        for (const day of plan.remove) await n.writeHealth(span(day)).catch((e) => failed(day, e));
        if (Object.keys(plan.pull).length) await now.current.take(plan.pull);
        saveHealth({ on: loadHealth().on, agreed });
      } while (more.current);
    } catch (e) { setState("fehler"); log(`Apple Health: ${e instanceof Error ? e.message : String(e)}`); }
    finally { running.current = false; setBusy(false); }
  }, [log]);

  useEffect(() => {
    if (!on || !weights) return;
    const back = () => { if (document.visibilityState === "visible") void sync(); }, t = setTimeout(() => void sync(), 300);
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", back); };
  }, [on, weights, sync]);
  const turn = (next: boolean) => { saveHealth({ ...loadHealth(), on: next }); setState(null); setOn(next); };
  return { on, state, busy, turn };
}
