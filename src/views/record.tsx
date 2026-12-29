import { Bike, ChevronDown, Heart, LayoutGrid, MapPin, Pause, Play, Square } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { connectTrainer, releaseTrainer, resumeTrainer, useTrainer } from "../bike/trainer";
import { climb, project } from "../lib/geo";
import { clock, km, num, span, speed, speedUnit, timer } from "../lib/format";
import { workoutStats, zoneBounds, zoneOf } from "../lib/metrics";
import { Minutes, type Profile } from "../lib/model";
import { activeSeconds, recorder, toWorkout, type GpsState, type Recording } from "../lib/recorder";
import { sportOf } from "../lib/sports";
import { feel } from "../lib/haptics";
import { IN_APP } from "../platform";
import { tilesOf, type TileId } from "../lib/tiles";
import { LiveChart, Route, zoneSteps } from "../ui/charts";
import { Drawer } from "../ui/drawer";
import { Confirm, primary, quiet, secondary, SportIcon } from "../ui/parts";
import { TileEditor } from "./tiles";

export const GPS: Record<GpsState, string> = { aus: "", sucht: "GPS wird gesucht", gut: "GPS gut", schwach: "GPS ungenau", verboten: `GPS ist nicht erlaubt. Erlaube den Standort in den iPhone-Einstellungen für ${IN_APP ? "Pulswerk" : "diesen Browser"}.`, fehlt: "Dieser Browser hat kein GPS" };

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

/** Während der Aufzeichnung zählt nur der mitgeschriebene Puls. */
const NOTHING = new Minutes();
type Props = { rec: Recording; bpm: number | null; connected: boolean; profile: Profile; /** Ruhepuls am Tag. */ rest: number; tiles: Record<string, string[]>; setTiles: (t: Record<string, string[]>) => void; finish: () => void; discard: () => void; connect: () => void; /** Zurück in die App, die Aufzeichnung läuft weiter. */ minimize: () => void };
export function Record({ rec, bpm, connected, profile, rest, tiles, setTiles, finish, discard, connect, minimize }: Props) {
  const now = useClock(), d = rec.draft, sport = sportOf(d.sport), paused = d.pausedSince !== null, bike = d.sport === "spin", [editing, setEditing] = useState(false), t = useTrainer();
  useEffect(() => { if (!bike) return; void resumeTrainer(); return () => { if (!recorder.get()) releaseTrainer(); }; }, [bike]);
  const active = activeSeconds(d, now), zone = bpm === null ? 0 : zoneOf(bpm, zoneBounds(profile)), until = d.pausedSince ?? now, tick = Math.floor(until / 3) * 3;
  // Bei langen Aktivitäten sind das viele Messungen, darum nur alle paar Sekunden.
  const stats = useMemo(() => workoutStats(toWorkout(d, Math.max(d.start + 1, tick)), NOTHING, profile, rest), [d, tick, profile, rest]);
  const ride = d.ride ?? [], live = t.phase === "an" && t.now && now - t.now[0] < 5 ? t.now : null, powered = t.phase === "an" || ride.length > 0;
  // Die Leistung springt mit jedem Tritt, darum der Schnitt der letzten drei Sekunden.
  const last = paused ? [] : ride.slice(-3).flatMap((x) => (now - x[0] < 5 && x[1] !== null ? x[1] : [])), watt = last.length ? last.reduce((a, b) => a + b, 0) / last.length : live?.[1] ?? null;
  const kind = sport.speed ?? "kmh", unit = speedUnit(kind), number = (v: number | null | undefined, digits = 0) => (v == null ? "–" : num(v, digits));
  const box = (name: string, value: string, u?: string) => <><p className="text-sm text-soft">{name}</p><p className="figure mt-1 text-4xl leading-none whitespace-nowrap max-[350px]:text-3xl">{value}{u && <span className="ml-1 text-base font-normal text-soft">{u}</span>}</p></>;
  const chart = (name: string, node: ReactNode) => <><p className="mb-2 text-sm text-soft">{name}</p>{node}</>;
  const show: Record<TileId, () => ReactNode> = {
    puls: () => (
      <>
        <div className="flex items-end justify-between">
          <p className="figure text-6xl leading-none">{bpm ?? "–"}<span className="ml-2 text-lg font-normal text-soft">bpm</span></p>
          <p className="flex items-center gap-1.5 text-soft"><Heart className="size-4" aria-hidden />{bpm === null ? (connected ? "Warte auf Puls" : "Nicht verbunden") : zone ? `Zone ${zone}` : "Unter Zone 1"}</p>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-1" aria-hidden>{[1, 2, 3, 4, 5].map((z) => <span key={z} className="h-2 rounded-sm bg-raised" style={z <= zone ? { background: `var(--color-zone${z})` } : undefined} />)}</div>
        {!connected && <div className="mt-3 text-sm text-soft">Die Aufzeichnung läuft auch so. Fehlender Puls wird beim nächsten Abruf ergänzt.<button type="button" className={`${quiet} block`} onClick={connect}>Strap verbinden</button></div>}
      </>
    ),
    pulsverlauf: () => chart("Pulsverlauf", <LiveChart points={d.hr} from={d.start} to={until} color="var(--color-strain)" steps={zoneSteps(zoneBounds(profile))} label="Pulsverlauf" unit="bpm" least={40} />),
    wattverlauf: () => chart("Wattverlauf", <LiveChart points={ride.flatMap((s): [number, number][] => (s[1] === null ? [] : [[s[0], s[1]]]))} from={d.start} to={until} color="var(--color-strain)" label="Wattverlauf" unit="Watt" least={100} />),
    zonen: () => { const zones = stats.zones.slice(1), sum = zones.reduce((a, b) => a + b, 0); return chart("Zeit in den Zonen", (
      <><div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-raised" aria-hidden>{sum > 0 && zones.map((z, i) => z > 0 && <span key={i} style={{ flexGrow: z, background: `var(--color-zone${i + 1})` }} />)}</div>
        <dl className="mt-3 grid grid-cols-5 gap-1 text-center">{zones.map((z, i) => <div key={i}><dt className="flex items-center justify-center gap-1 text-xs text-soft"><span className="size-2 rounded-xs" style={{ background: `var(--color-zone${i + 1})` }} aria-hidden />Z{i + 1}</dt><dd className="figure mt-0.5 text-lg">{z < 60 ? timer(Math.round(z * 60)) : span(z)}</dd></div>)}</dl></>
    )); },
    watt: () => <div className="flex items-end justify-between"><p className="figure text-6xl leading-none">{number(watt)}<span className="ml-2 text-lg font-normal text-soft">Watt</span></p><p className="text-soft">Ø {number(stats.ride?.average)} Watt</p></div>,
    karte: () => { const lines = project(d.track, d.pauses, 340, 200, 22); return chart("Bisherige Strecke", lines.length ? <Route lines={lines} width={340} height={200} live /> : <p className="grid h-28 place-content-center text-sm text-soft">Die Strecke erscheint, sobald GPS da ist.</p>); },
    strecke: () => box("Strecke", bike && !powered ? "–" : km(rec.distance), "km"),
    tempo: () => (bike ? box("Geschwindigkeit", live?.[2] != null ? num(live[2] * 3.6, 1) : "–", unit) : box(kind === "pace" ? "Tempo gerade" : "Geschwindigkeit", current(rec, now, kind), unit)),
    schnitt: () => box("Im Schnitt", speed(rec.distance, active, kind), unit),
    hoehe: () => box("Anstieg", number(climb(d.track)), "m"),
    tritt: () => box("Trittfrequenz", number(live?.[3]), "U/min"),
    pulsschnitt: () => box("Puls im Schnitt", number(stats.average), "bpm"),
    pulshoch: () => box("Höchster Puls", number(stats.peak), "bpm"),
    belastung: () => box("Belastung", number(stats.strain, 1)),
    energie: () => box("Energie", number(stats.kcal), "kcal"),
    uhrzeit: () => box("Uhrzeit", clock(now)),
  };
  const list = tilesOf(tiles, d.sport), wide = new Set<TileId>(["puls", "pulsverlauf", "zonen", "watt", "wattverlauf", "karte"]);
  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col">
      <div className="flex min-h-11 items-center gap-1"><button type="button" className="-ml-3 grid size-11 place-items-center text-soft" aria-label="Verkleinern, die Aufzeichnung läuft weiter" onClick={minimize}><ChevronDown className="size-7" aria-hidden /></button><h1 className="flex items-center gap-2 text-lg font-semibold"><SportIcon sport={d.sport} />{sport.name}</h1>{paused && <p className="ml-2 rounded-md bg-mittel px-2 py-0.5 text-sm font-semibold text-ground">Pause</p>}<button type="button" className="-mr-3 ml-auto grid size-11 place-items-center text-soft" aria-label="Kacheln ändern" onClick={() => setEditing(true)}><LayoutGrid className="size-6" aria-hidden /></button></div>
      <p className="figure mt-4 text-center text-8xl leading-none max-[350px]:text-7xl" role="timer">{timer(active)}</p>

      <div className="mt-6 grid grid-flow-row-dense grid-cols-2 gap-2">{list.map((id) => <div key={id} className={`min-w-0 rounded-2xl bg-panel p-4 ${wide.has(id) ? "col-span-2" : ""}`}>{show[id]()}</div>)}</div>
      {!list.length && <p className="text-center text-soft">Keine Kachel gewählt. Oben rechts fügst du welche hinzu.</p>}
      {list.includes("energie") && (!profile.age || !profile.weight) && !stats.kcal && <p className="mt-2 text-sm text-soft">Für die Energie braucht Pulswerk Alter und Gewicht in deinem Profil.</p>}

      {bike && <BikeState />}
      {sport.gps && <p className={`mt-3 flex items-start gap-1.5 text-sm ${rec.gps === "verboten" || rec.gps === "fehlt" ? "text-bad" : "text-soft"}`} role="status"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{GPS[rec.gps]}{rec.gaps > 0 && `, ${rec.gaps} ${rec.gaps === 1 ? "Lücke" : "Lücken"}`}</p>}
      {IN_APP && sport.gps && rec.gps !== "verboten" && <p className="mt-4 text-sm text-soft">Du kannst das iPhone sperren, die Strecke läuft weiter. Schließ Pulswerk nur nicht ganz.</p>}
      {!IN_APP && !rec.awake && <p className="mt-4 text-sm text-soft">Der Bildschirm lässt sich hier nicht automatisch anlassen. Stell die automatische Sperre für die Aktivität aus, sonst stoppen GPS und Puls.</p>}

      <div className="sticky bottom-0 -mx-5 mt-auto bg-linear-to-t from-ground from-70% to-transparent px-5 pt-8 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
      {editing && <Drawer title="Kacheln" close={() => setEditing(false)}><TileEditor sport={d.sport} tiles={tiles} setTiles={setTiles} /></Drawer>}
    </div>
  );
}

/** Ob das Rad verbunden ist, und der Knopf dazu. Ohne Rad zeichnet die Fahrt trotzdem Zeit und Puls auf. */
export function BikeState() {
  const t = useTrainer();
  return (
    <div className="mt-3 text-sm text-soft" role="status">
      {t.phase === "an" ? <p className="flex items-center gap-1.5"><Bike className="size-4 shrink-0" aria-hidden />{t.name} verbunden</p>
        : t.phase === "weg" ? <p>Verbindung zu {t.name} verloren, Pulswerk verbindet neu.</p>
          : t.phase === "verbindet" ? <p>{t.name || "Rad"} wird verbunden …</p>
            : <><p>{t.error || "Verbinde dein Rad für Watt, Kilometer und Trittfrequenz, zum Beispiel ein Wahoo KICKR Bike."}</p><button type="button" className={`${secondary} mt-2`} onClick={() => void connectTrainer()}><Bike className="size-5" aria-hidden />Rad verbinden</button></>}
    </div>
  );
}
