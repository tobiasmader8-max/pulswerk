import { Bike, ChevronDown, Heart, LayoutGrid, Pause, Play, Square, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { chooseBike, connectTrainer, releaseTrainer, resumeTrainer, useTrainer } from "../bike/trainer";
import { climb, legs } from "../lib/geo";
import { clock, km, num, speed, speedUnit, timer } from "../lib/format";
import { workoutStats, zoneBounds, zoneOf } from "../lib/metrics";
import { Minutes, type Profile } from "../lib/model";
import { activeSeconds, recorder, toWorkout, type GpsState, type Recording } from "../lib/recorder";
import { currentSpeed } from "../lib/live";
import { sportOf } from "../lib/sports";
import { feel } from "../lib/haptics";
import { hasBluetooth, IN_APP } from "../platform";
import { pagesOf, tilesOf, type Block, type TileId } from "../lib/tiles";
import { LiveChart, useSize, zoneSteps } from "../ui/charts";
import { Drawer } from "../ui/drawer";
import { LiveMap } from "../ui/map";
import { primary, quiet, secondary, SportIcon } from "../ui/parts";
import { ScreenToggle, TileEditor } from "./tiles";

export const GPS: Record<GpsState, string> = { aus: "", sucht: "GPS wird gesucht", gut: "GPS gut", schwach: "GPS ungenau", verboten: `GPS ist nicht erlaubt. Erlaube den Standort in den iPhone-Einstellungen für ${IN_APP ? "Pulswerk" : "diesen Browser"}.`, fehlt: "Dieser Browser hat kein GPS" };

export function useClock() {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);
  return now;
}

/** Während der Aufzeichnung zählt nur der mitgeschriebene Puls. */
const NOTHING = new Minutes();
/** Mit größerer Schrift brauchen die Kacheln mehr Höhe, dann werden es mehr Seiten. */
const fontScale = () => Math.max(1, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
/** Kacheln über die ganze Breite mit der Höhe, die sie mindestens brauchen. */
const WIDE: Record<string, number> = { puls: 112, pulsverlauf: 150, wattverlauf: 150, karte: 170, zonen: 116, watt: 88 };
/** Nur diese nutzen allen übrigen Platz, Zahlen werden sonst zu großen leeren Flächen. */
const GROWS = new Set(["pulsverlauf", "wattverlauf", "karte"]);
type Props = { rec: Recording; bpm: number | null; connected: boolean; /** Der Strap verbindet sich gerade oder gleich wieder. */ connecting: boolean; profile: Profile; /** Ruhepuls am Tag. */ rest: number; tiles: Record<string, string[]>; setTiles: (t: Record<string, string[]>) => void; /** Bildschirm anlassen. */ screen: { on: boolean; change: (on: boolean) => void }; finish: () => void; discard: () => void; connect: () => void; /** Zurück in die App, die Aufzeichnung läuft weiter. */ minimize: () => void };
export function Record({ rec, bpm, connected, connecting, profile, rest, tiles, setTiles, screen, finish, discard, connect, minimize }: Props) {
  const now = useClock(), d = rec.draft, sport = sportOf(d.sport), paused = d.pausedSince !== null, bike = d.sport === "spin", [editing, setEditing] = useState(false), t = useTrainer();
  useEffect(() => { if (!bike) return; void resumeTrainer(); return () => { if (!recorder.get()) releaseTrainer(); }; }, [bike]);
  const active = activeSeconds(d, now), zone = bpm === null ? 0 : zoneOf(bpm, zoneBounds(profile)), until = d.pausedSince ?? now, tick = Math.floor(until / 3) * 3;
  // Bei langen Aktivitäten sind das viele Messungen, darum nur alle paar Sekunden.
  const stats = useMemo(() => workoutStats(toWorkout(d, Math.max(d.start + 1, tick)), NOTHING, profile, rest), [d, tick, profile, rest]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- alle drei Sekunden reicht für die Karte
  const track = useMemo(() => legs(d.track, d.pauses), [d.id, tick, d.track.length > 1]);
  const ride = d.ride ?? [], live = t.phase === "an" && t.now && now - t.now[0] < 5 ? t.now : null, powered = t.phase === "an" || ride.length > 0;
  // Die Leistung springt mit jedem Tritt, darum der Schnitt der letzten drei Sekunden.
  const last = paused ? [] : ride.slice(-3).flatMap((x) => (now - x[0] < 5 && x[1] !== null ? x[1] : [])), watt = last.length ? last.reduce((a, b) => a + b, 0) / last.length : live?.[1] ?? null;
  const kind = sport.speed ?? "kmh", unit = speedUnit(kind), number = (v: number | null | undefined, digits = 0) => (v == null ? "–" : num(v, digits));
  const box = (name: string, value: string, u?: string) => <><p className="text-sm text-soft">{name}</p><p className="figure mt-1 text-3xl leading-none whitespace-nowrap max-[350px]:text-3xl">{value}{u && <span className="ml-1 text-base font-normal text-soft">{u}</span>}</p></>;
  const chart = (name: string, node: ReactNode) => <><p className="mb-2 text-sm text-soft">{name}</p>{node}</>;
  const show: Record<TileId, () => ReactNode> = {
    puls: () => (
      <>
        <div className="flex items-end justify-between">
          <p className="figure text-6xl leading-none">{bpm ?? "–"}<span className="ml-2 text-base font-normal text-soft">bpm</span></p>
          <p className="flex items-center gap-1.5 text-soft"><Heart className="size-4" aria-hidden />{bpm === null ? (connected ? "Warte auf Puls" : connecting ? "Verbindet …" : "Nicht verbunden") : zone ? `Zone ${zone}` : "Unter Zone 1"}</p>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-1" aria-hidden>{[1, 2, 3, 4, 5].map((z) => <span key={z} className="h-2 rounded-sm bg-raised" style={z <= zone ? { background: `var(--color-zone${z})` } : undefined} />)}</div>
        {!connected && !connecting && <button type="button" className={`${quiet} -mb-3 self-start text-sm`} onClick={connect}>Strap verbinden</button>}
      </>
    ),
    pulsverlauf: () => chart("Pulsverlauf", <LiveChart points={d.hr} from={d.start} to={until} color="var(--color-strain)" steps={zoneSteps(zoneBounds(profile))} label="Pulsverlauf" unit="bpm" least={40} />),
    wattverlauf: () => chart("Wattverlauf", <LiveChart points={ride.flatMap((s): [number, number][] => (s[1] === null ? [] : [[s[0], s[1]]]))} from={d.start} to={until} color="var(--color-strain)" label="Wattverlauf" unit="Watt" least={100} />),
    zonen: () => { const zones = stats.zones.slice(1), sum = zones.reduce((a, b) => a + b, 0); return chart("Zeit in den Zonen", (
      <><div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-raised" aria-hidden>{sum > 0 && zones.map((z, i) => z > 0 && <span key={i} style={{ flexGrow: z, background: `var(--color-zone${i + 1})` }} />)}</div>
        <dl className="mt-3 grid grid-cols-5 gap-1 text-center">{zones.map((z, i) => <div key={i}><dt className="flex items-center justify-center gap-1 text-sm text-soft"><span className="size-2 rounded-xs" style={{ background: `var(--color-zone${i + 1})` }} aria-hidden />Z{i + 1}</dt><dd className="figure mt-0.5 text-base">{timer(Math.round(z * 60))}</dd></div>)}</dl></>
    )); },
    watt: () => <div className="flex items-end justify-between"><p className="figure text-6xl leading-none">{number(watt)}<span className="ml-2 text-base font-normal text-soft">Watt</span></p><p className="text-soft">Ø {number(stats.ride?.average)} Watt</p></div>,
    karte: () => (track.length ? <LiveMap legs={track} /> : chart("Bisherige Strecke", <p className="grid flex-1 place-content-center text-center text-sm text-soft">Die Strecke erscheint, sobald GPS da ist.</p>)),
    strecke: () => box("Strecke", bike && !powered ? "–" : km(rec.distance), "km"),
    tempo: () => (bike ? box("Tempo", live?.[2] != null ? num(live[2] * 3.6, 1) : "–", unit) : box("Tempo", paused ? "–" : currentSpeed(d.track, now, kind), unit)),
    schnitt: () => box("Ø Tempo", speed(rec.distance, active, kind), unit),
    hoehe: () => box("Aufstieg", number(climb(d.track)), "m"),
    tritt: () => box("Trittfrequenz", number(live?.[3]), "U/min"),
    pulsschnitt: () => box("Puls im Schnitt", number(stats.average), "bpm"),
    pulshoch: () => box("Höchster Puls", number(stats.peak), "bpm"),
    belastung: () => box("Belastung", number(stats.strain, 1)),
    energie: () => (profile.age && profile.weight ? box("Energie", number(stats.kcal), "kcal") : box("Energie", "–", "Profil fehlt")),
    uhrzeit: () => box("Uhrzeit", clock(now)),
  };
  const list = tilesOf(tiles, d.sport), [pager, room] = useSize(), strip = useRef<HTMLDivElement>(null), [at, setAt] = useState(0), [dropping, setDropping] = useState(false), again = useRef<HTMLButtonElement>(null);
  const noGps = sport.gps && (rec.gps === "verboten" || rec.gps === "fehlt"), noBike = bike && t.phase !== "an", sleepy = !IN_APP && !rec.awake;
  const note = (text: string) => <p className="text-sm text-soft">{text}</p>;
  // Hinweise sind selbst Kacheln, damit auch sie nie unter den Rand rutschen.
  const notes: Record<string, ReactNode> = {
    rad: <BikeState />, gps: <p className="text-sm text-bad">{GPS[rec.gps]}</p>, leer: note("Keine Kachel gewählt. Oben rechts fügst du welche hinzu."),
  };
  const blocks: Block[] = [
    ...(noBike ? [{ id: "rad", wide: true, height: !hasBluetooth() ? 112 : t.phase !== "aus" ? 124 : t.error ? 232 : 156 }] : []), ...(noGps ? [{ id: "gps", wide: true, height: 84 }] : []),
    ...list.map((id) => ({ id, wide: id in WIDE, height: WIDE[id] ?? 80 })).map((b) => (b.id === "puls" && !connected && !connecting ? { ...b, height: b.height + 40 } : b)),
    ...(list.length ? [] : [{ id: "leer", wide: true, height: 64 }]),
  ];
  const pages = room.height ? pagesOf(blocks.map((b) => ({ ...b, height: b.height * fontScale() })), room.height, 8) : [], page = Math.min(at, Math.max(0, pages.length - 1));
  const turn = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const state = [sport.gps && !noGps && GPS[rec.gps] + (rec.gaps > 0 ? `, ${rec.gaps} ${rec.gaps === 1 ? "Lücke" : "Lücken"}` : ""), bike && !noBike && `${t.name} verbunden`, sleepy && "Bildschirm kann ausgehen"].filter(Boolean).join(", ");
  return (
    <>
      <div className="flex min-h-11 items-center gap-1"><button type="button" className="-ml-3 grid size-11 shrink-0 place-items-center text-soft" aria-label="Verkleinern, die Aufzeichnung läuft weiter" onClick={minimize}><ChevronDown className="size-7" aria-hidden /></button><h1 className="flex min-w-0 items-center gap-2 text-base font-semibold"><SportIcon sport={d.sport} className="size-5 shrink-0" /><span className="truncate">{sport.name}</span></h1>{paused && <p className="ml-2 rounded-md bg-mittel px-2 py-0.5 text-sm font-semibold text-ground">Pause</p>}<button type="button" className="-mr-3 ml-auto grid size-11 shrink-0 place-items-center text-soft" aria-label="Ansicht ändern" onClick={() => setEditing(true)}><LayoutGrid className="size-6" aria-hidden /></button></div>
      <p className="figure text-center text-[clamp(3.5rem,12dvh,6rem)] leading-none max-[350px]:text-[clamp(3rem,11dvh,4.5rem)]" role="timer">{timer(active)}</p>
      <p className="mt-1 mb-2 min-h-5 truncate text-center text-sm text-soft" role="status">{state}</p>

      <div ref={pager} className="-mx-5 min-h-0 flex-1">
        <div ref={strip} className="pages flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain" tabIndex={pages.length > 1 ? 0 : undefined} role="group" aria-label="Kacheln, seitlich blättern" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
          {pages.map((rows, i) => (
            <div key={i} className="flex h-full w-full shrink-0 snap-center snap-always flex-col gap-2 px-5">{rows.map((row) => (
              <div key={row[0].id} className="flex min-h-0 gap-2" style={{ flex: `${row[0].height} 1 ${Math.max(...row.map((b) => b.height))}px`, maxHeight: GROWS.has(row[0].id) ? undefined : row[0].height * 1.5 }}>{row.map((b) => <div key={b.id} className="flex min-w-0 flex-1 flex-col justify-center overflow-hidden rounded-2xl bg-panel px-4 py-3">{notes[b.id] ?? show[b.id as TileId]()}</div>)}</div>
            ))}</div>
          ))}
        </div>
      </div>

      <div className="flex h-[44px] shrink-0 items-center justify-center">{pages.length > 1 && pages.map((_, i) => <button key={i} type="button" className="grid size-[44px] place-items-center" aria-label={`Seite ${i + 1} von ${pages.length}`} aria-current={i === page || undefined} onClick={() => turn(i)}><span className={`size-2 rounded-full ${i === page ? "bg-ink" : "bg-field"}`} /></button>)}</div>
      {paused ? (
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" ref={again} className={`${secondary} min-h-[64px] flex-1 px-2 text-base`} onClick={() => { feel("mittel"); recorder.resume(); }}><Play className="size-5 fill-current max-[350px]:hidden" aria-hidden />Weiter</button>
          <button type="button" className={`${primary} min-h-[64px] flex-1 px-2 text-base`} onClick={finish}><Square className="size-4 fill-current max-[350px]:hidden" aria-hidden />Speichern</button>
          <button type="button" className={`${secondary} min-h-[64px] w-[56px] shrink-0 px-0! text-bad!`} aria-label="Verwerfen" onClick={() => { feel("warnung"); setDropping(true); }}><Trash2 className="size-5" aria-hidden /></button>
        </div>
      ) : <button type="button" className={`${primary} min-h-[64px] w-full shrink-0 text-base`} onClick={() => { feel("mittel"); recorder.pause(); requestAnimationFrame(() => again.current?.focus({ preventScroll: true })); }}><Pause className="size-5 fill-current" aria-hidden />Pause</button>}
      {editing && <Drawer title="Ansicht unterwegs" close={() => setEditing(false)}><div className="mb-4"><ScreenToggle {...screen} sport={d.sport} /></div><TileEditor sport={d.sport} tiles={tiles} setTiles={(x) => { strip.current?.scrollTo({ left: 0 }); setTiles(x); }} /></Drawer>}
      {dropping && <Drawer title="Verwerfen?" close={() => setDropping(false)}><p className="text-soft">Diese Aufzeichnung ist danach endgültig weg.</p><div className="mt-5 grid grid-cols-2 gap-2"><button type="button" className={primary} onClick={() => setDropping(false)}>Behalten</button><button type="button" className={`${secondary} text-bad`} onClick={discard}>Verwerfen</button></div></Drawer>}
    </>
  );
}

/** Ob das Rad verbunden ist, und der Knopf dazu. Ohne Rad zeichnet die Fahrt trotzdem Zeit und Puls auf. */
export function BikeState() {
  const t = useTrainer();
  return (
    <div className="mt-3 text-sm text-soft">
      {!hasBluetooth() ? <p>Dieser Browser kann kein Bluetooth. Öffne Pulswerk in Bluefy oder in der App, dann geht auch dein Rad.</p>
        : t.phase === "an" ? <p role="status" className="flex items-center gap-1.5"><Bike className="size-4 shrink-0" aria-hidden />{t.name} verbunden</p>
        : t.phase === "weg" ? <><p role="status">Verbindung zu {t.name} verloren, Pulswerk verbindet neu.</p><button type="button" className={`${secondary} mt-2`} onClick={() => void connectTrainer()}>Anderes Rad</button></>
          : t.phase === "verbindet" ? <><p role="status">{t.name || "Rad"} wird verbunden …</p><button type="button" className={`${secondary} mt-2`} onClick={releaseTrainer}>Abbrechen</button></>
            : <><p role={t.error ? "alert" : undefined}>{t.error || "Verbinde dein Rad für Watt, Kilometer und Trittfrequenz, zum Beispiel ein Wahoo KICKR Bike."}</p><button type="button" className={`${secondary} mt-2`} onClick={() => void connectTrainer()}><Bike className="size-5" aria-hidden />Rad verbinden</button></>}
      {t.found && <Drawer title="Rad wählen" close={() => chooseBike(null)}>
        {t.found.length > 0 && <ul className="space-y-2">{t.found.map((b) => <li key={b.id}><button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-panel px-4 text-left text-base text-ink active:opacity-80" onClick={() => chooseBike(b.id)}><Bike className="size-5 shrink-0 text-strain" aria-hidden />{b.name}</button></li>)}</ul>}
        <p className="mt-4 text-base">{t.found.length ? "Dein Rad ist nicht dabei? Tritt ein paar Sekunden, dann meldet es sich." : "Suche Räder … Tritt ein paar Sekunden, damit deines aufwacht."}</p>
      </Drawer>}
    </div>
  );
}
