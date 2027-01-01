import { Bluetooth } from "lucide-react";
import { useEffect, useState } from "react";
import { clock, dayName } from "../lib/format";
import { dayKey } from "../lib/model";
import { go } from "../lib/nav";
import type { useStrap } from "../use-strap";
import { primary } from "./parts";

const PLACE = "pulswerk.stand";
export const loadStand = () => { try { return Number(localStorage.getItem(PLACE)) || null; } catch { return null; } };
export const saveStand = (t: number) => { try { localStorage.setItem(PLACE, String(t)); } catch { /* gilt nur bis zum Schließen */ } };

/** Der letzte bekannte Akkustand in Prozent, auch wenn der Strap gerade nicht verbunden ist. */
const CHARGE = "pulswerk.akku";
export const loadCharge = () => { try { const v = localStorage.getItem(CHARGE); return v === null ? null : Number(v); } catch { return null; } };
export const saveCharge = (v: number) => { try { localStorage.setItem(CHARGE, String(v)); } catch { /* gilt nur bis zum Schließen */ } };

const line = "mt-2 min-h-6 text-center text-sm text-soft tabular-nums";
/** Sagt auf jeder Seite, von wann die Werte sind, was die Verbindung gerade tut und was hilft, wenn sie nicht klappt. */
export function StrapStatus({ strap: { phase, error, rejected, needsTap, retryAt }, syncing, late, stand, note, connect, now }: { /** Verbunden, aber der Strap hat die letzte Nacht noch nicht geliefert. */ late: boolean; strap: ReturnType<typeof useStrap>; syncing: string | null; stand: number | null; note: string; /** Mit einem Fingertipp verbinden. */ connect: () => void; /** Den nächsten Versuch vorziehen. */ now: () => void }) {
  if (phase === "off" && rejected) return <div className="mt-3 rounded-2xl bg-panel p-4" role="alert"><p className="font-medium">Der Strap lässt sich nicht verbinden</p><p className="mt-1 text-bad">{error}</p><button type="button" className={`${primary} mt-4 w-full`} onClick={() => go("mehr/strap")}>Schlüssel prüfen</button></div>;
  if (phase === "off" && needsTap) return (
    <div className="mt-3"><button type="button" className={`${primary} w-full`} onClick={connect}><Bluetooth className="size-5" aria-hidden />Strap verbinden</button>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error} <button type="button" className="min-h-11 text-ink underline underline-offset-4" onClick={() => go("mehr/strap")}>Einzelheiten</button></p>}
      {!error && <p className={line} role="status">{note || (stand ? standText(stand) : "")}</p>}
    </div>
  );
  if (phase === "off" && retryAt) return <Retry at={retryAt} now={now} />;
  const text = phase === "choosing" ? "Suche den Strap …" : phase === "connecting" ? "Verbinde mit dem Strap …" : syncing ? `Hole ${syncing} …` : note || (late ? "Der Strap ist mit der Nacht noch nicht fertig. Pulswerk fragt jede Minute nach." : stand ? standText(stand) : "");
  return text ? <p className={line} role="status">{text}</p> : null;
}
export function standText(t: number, now = Date.now() / 1000) {
  const day = dayName(dayKey(t), now);
  return `Stand ${day === "Heute" ? "" : `${day.toLowerCase() === "gestern" ? "gestern" : day}, `}${clock(t)}`;
}
function Retry({ at, now }: { at: number; now: () => void }) {
  const [left, setLeft] = useState(() => Math.ceil((at - Date.now()) / 1000));
  useEffect(() => { const t = setInterval(() => setLeft(Math.ceil((at - Date.now()) / 1000)), 500); return () => clearInterval(t); }, [at]);
  return <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-panel px-4 py-1.5 text-sm"><p><span role="status">Strap nicht erreichbar.</span> <span className="text-soft tabular-nums">Neuer Versuch in {Math.max(0, left)} s</span></p><button type="button" className="min-h-11 shrink-0 underline underline-offset-4" onClick={now}>Jetzt verbinden</button></div>;
}
