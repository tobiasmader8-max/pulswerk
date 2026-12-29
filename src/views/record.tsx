import { Bike, ChevronDown, Heart, MapPin, Pause, Play, Square } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { connectTrainer, releaseTrainer, resumeTrainer, useTrainer } from "../bike/trainer";
import { rideStats } from "../lib/ride";
import { project } from "../lib/geo";
import { km, num, speed, speedUnit, timer } from "../lib/format";
import { zoneBounds, zoneOf } from "../lib/metrics";
import type { Profile } from "../lib/model";
import { activeSeconds, recorder, type GpsState, type Recording } from "../lib/recorder";
import { sportOf } from "../lib/sports";
import { feel } from "../lib/haptics";
import { IN_APP } from "../platform";
import { Route } from "../ui/charts";
import { Confirm, primary, quiet, secondary, SportIcon } from "../ui/parts";

const GPS: Record<GpsState, string> = { aus: "", sucht: "GPS wird gesucht", gut: "GPS gut", schwach: "GPS ungenau", verboten: `GPS ist nicht erlaubt. Erlaube den Standort in den iPhone-Einstellungen für ${IN_APP ? "Pulswerk" : "diesen Browser"}.`, fehlt: "Dieser Browser hat kein GPS" };

export function useClock() {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);
  return now;
}

/** Tempo der letzten halben Minute. */
function current({ draft }: Recording, now: number, kind: "pace" | "kmh") {
  const recent = draft.track.filter((p) => p[0] > now - 30);
  if (recent.length < 2 || draft.pausedSince !== null) return "–";
  let m = 0;
  for (let i = 1; i < recent.length; i++) m += Math.hypot((recent[i][1] - recent[i - 1][1]) * 111_195, (recent[i][2] - recent[i - 1][2]) * 111_195 * Math.cos((recent[i][1] * Math.PI) / 180));
  return speed(m, recent.at(-1)![0] - recent[0][0], kind);
}

export function Record({ rec, bpm, connected, profile, finish, discard, connect, minimize }: { rec: Recording; bpm: number | null; connected: boolean; profile: Profile; finish: () => void; discard: () => void; connect: () => void; /** Zurück in die App, die Aufzeichnung läuft weiter. */ minimize: () => void }) {
  const now = useClock(), d = rec.draft, sport = sportOf(d.sport), paused = d.pausedSince !== null;
  const active = activeSeconds(d, now), zone = bpm === null ? 0 : zoneOf(bpm, zoneBounds(profile)), lines = project(d.track, d.pauses, 340, 200, 22);
  const cell = (name: string, value: string, unit?: string) => <div><p className="text-sm text-soft">{name}</p><p className="figure text-4xl leading-tight">{value}{unit && <span className="ml-1 text-base font-normal text-soft">{unit}</span>}</p></div>;
  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col">
      <div className="flex min-h-11 items-center gap-1"><button type="button" className="-ml-3 grid size-11 place-items-center text-soft" aria-label="Verkleinern, die Aufzeichnung läuft weiter" onClick={minimize}><ChevronDown className="size-7" aria-hidden /></button><h1 className="flex items-center gap-2 text-lg font-semibold"><SportIcon sport={d.sport} />{sport.name}</h1>{paused && <p className="ml-auto rounded-md bg-mittel px-2 py-0.5 text-sm font-semibold text-ground">Pause</p>}</div>
      <p className="figure mt-4 text-center text-8xl leading-none" role="timer">{timer(active)}</p>

      <div className="mt-6 rounded-2xl bg-panel p-4">
        <div className="flex items-end justify-between">
          <p className="figure text-6xl leading-none">{bpm ?? "–"}<span className="ml-2 text-lg font-normal text-soft">bpm</span></p>
          <p className="flex items-center gap-1.5 text-soft"><Heart className="size-4" aria-hidden />{bpm === null ? (connected ? "Warte auf Puls" : "Nicht verbunden") : zone ? `Zone ${zone}` : "Unter Zone 1"}</p>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-1" aria-hidden>{[1, 2, 3, 4, 5].map((z) => <span key={z} className="h-2 rounded-sm bg-raised" style={z <= zone ? { background: `var(--color-zone${z})` } : undefined} />)}</div>
        {!connected && <div className="mt-3 text-sm text-soft">Die Aufzeichnung läuft auch so. Fehlender Puls wird beim nächsten Abruf ergänzt.<button type="button" className={`${quiet} block`} onClick={connect}>Strap verbinden</button></div>}
      </div>

      {d.sport === "spin" && <Ride rec={rec} active={active} now={now} cell={cell} />}

      {sport.gps && (
        <>
          <div className="mt-5 grid grid-cols-2 gap-4">
            {cell("Strecke", km(rec.distance), "km")}
            {cell(sport.speed === "pace" ? "Tempo gerade" : "Geschwindigkeit", current(rec, now, sport.speed!), speedUnit(sport.speed!))}
            {cell("Im Schnitt", speed(rec.distance, active, sport.speed!), speedUnit(sport.speed!))}
            {cell("GPS-Punkte", num(d.track.length))}
          </div>
          <p className={`mt-3 flex items-start gap-1.5 text-sm ${rec.gps === "verboten" || rec.gps === "fehlt" ? "text-bad" : "text-soft"}`} role="status"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{GPS[rec.gps]}{rec.gaps > 0 && `, ${rec.gaps} ${rec.gaps === 1 ? "Lücke" : "Lücken"}`}</p>
          {lines.length > 0 && <div className="mt-4"><Route lines={lines} width={340} height={200} live /></div>}
        </>
      )}
      {IN_APP && sport.gps && rec.gps !== "verboten" && <p className="mt-4 text-sm text-soft">Du kannst das iPhone sperren, die Strecke läuft weiter. Schließ Pulswerk nur nicht ganz.</p>}
      {!IN_APP && !rec.awake && <p className="mt-4 text-sm text-soft">Der Bildschirm lässt sich hier nicht automatisch anlassen. Stell die automatische Sperre für die Aktivität aus, sonst stoppen GPS und Puls.</p>}

      <div className="mt-auto pt-8">
        {paused ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className={`${secondary} min-h-16 text-base`} onClick={() => { feel("mittel"); recorder.resume(); }}><Play className="size-5 fill-current" aria-hidden />Weiter</button>
              <button type="button" className={`${primary} min-h-16 text-base`} onClick={finish}><Square className="size-4 fill-current" aria-hidden />Speichern</button>
            </div>
            <div className="mt-2 text-center"><Confirm label="Verwerfen" question="Diese Aufzeichnung endgültig verwerfen?" yes="Verwerfen" run={discard} /></div>
          </>
        ) : <button type="button" className={`${primary} min-h-16 w-full text-base`} onClick={() => { feel("mittel"); recorder.pause(); }}><Pause className="size-5 fill-current" aria-hidden />Pause</button>}
      </div>
    </div>
  );
}

/** Watt und Kilometer vom Rad. Ohne Rad zeichnet die Fahrt trotzdem Zeit und Puls auf. */
function Ride({ rec, active, now, cell }: { rec: Recording; active: number; now: number; cell: (name: string, value: string, unit?: string) => ReactNode }) {
  const t = useTrainer(), d = rec.draft, on = t.phase === "an", ride = d.ride ?? [], paused = d.pausedSince !== null;
  useEffect(() => { void resumeTrainer(); return () => { if (!recorder.get()) releaseTrainer(); }; }, []);
  const s = rideStats({ ride, pauses: d.pauses, start: d.start, end: d.pausedSince ?? now }), fresh = on && t.now && now - t.now[0] < 5 ? t.now : null;
  // Die Leistung springt mit jedem Tritt, darum der Schnitt der letzten drei Sekunden.
  const last = paused ? [] : ride.slice(-3).flatMap((x) => (now - x[0] < 5 && x[1] !== null ? x[1] : [])), watt = last.length ? last.reduce((a, b) => a + b, 0) / last.length : fresh?.[1] ?? null;
  return (
    <>
      {(on || ride.length > 0) && (
        <>
          <div className="mt-3 flex items-end justify-between rounded-2xl bg-panel p-4">
            <p className="figure text-6xl leading-none">{watt === null ? "–" : num(watt)}<span className="ml-2 text-lg font-normal text-soft">Watt</span></p>
            <p className="text-soft">Ø {s?.average ?? "–"} Watt</p>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4">
            {cell("Strecke", km(rec.distance), "km")}
            {cell("Geschwindigkeit", fresh?.[2] != null ? num(fresh[2] * 3.6, 1) : "–", "km/h")}
            {cell("Im Schnitt", speed(rec.distance, active, "kmh"), "km/h")}
            {cell("Trittfrequenz", fresh?.[3] != null ? num(fresh[3]) : "–", "U/min")}
          </div>
        </>
      )}
      <div className="mt-3 text-sm text-soft" role="status">
        {on ? <p className="flex items-center gap-1.5"><Bike className="size-4 shrink-0" aria-hidden />{t.name} verbunden</p>
          : t.phase === "weg" ? <p>Verbindung zu {t.name} verloren, Pulswerk verbindet neu.</p>
            : t.phase === "verbindet" ? <p>{t.name || "Rad"} wird verbunden …</p>
              : <><p>{t.error || "Verbinde dein Rad für Watt, Kilometer und Trittfrequenz, zum Beispiel ein Wahoo KICKR Bike."}</p><button type="button" className={`${secondary} mt-2`} onClick={() => void connectTrainer()}><Bike className="size-5" aria-hidden />Rad verbinden</button></>}
      </div>
    </>
  );
}
