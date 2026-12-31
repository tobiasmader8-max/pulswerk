import { Bike, ChevronRight, HeartPulse, MapPin, Play, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { releaseTrainer, resumeTrainer, useTrainer } from "../bike/trainer";
import type { Item } from "../lib/activities";
import { dayName, km, num, span, speed, speedUnit } from "../lib/format";
import { feel } from "../lib/haptics";
import { bandOf, zoneBounds, zoneOf, type Day } from "../lib/metrics";
import type { DayKey, Profile } from "../lib/model";
import { recorder, type GpsState } from "../lib/recorder";
import { endSearch, searchGps } from "../lib/search";
import { adviceFor } from "../lib/rest";
import { nameOf, sportOf } from "../lib/sports";
import { tilesFor, tilesOf } from "../lib/tiles";
import { hasBluetooth, IN_APP } from "../platform";
import { Drawer } from "../ui/drawer";
import { BAND_COLOR, Card, primary, quiet, SportIcon, Value } from "../ui/parts";
import { Track } from "../ui/sheet";
import { Back } from "./activities";
import { BikeState, GPS } from "./record";
import { ScreenToggle, TileEditor } from "./tiles";

function State({ icon: Icon, name, text, tone, children }: { icon: LucideIcon; name: string; text: string; tone: "gut" | "warte" | "aus"; children?: ReactNode }) {
  return (
    <li className="py-3"><p className="flex items-center gap-3"><Icon className="size-5 shrink-0 text-soft" aria-hidden /><span className="flex-1">{name}</span><span className={`flex items-center gap-2 text-right ${tone === "gut" ? "font-medium text-gut" : tone === "warte" ? "text-soft" : "text-warm"}`} role="status">{text}</span></p>{children}</li>
  );
}

type Props = { sport: string; bpm: number | null; connected: boolean; connecting: boolean; day: Day | undefined; days: Map<DayKey, Day>; last: Item | undefined; profile: Profile; tiles: Record<string, string[]>; setTiles: (t: Record<string, string[]>) => void; /** Bildschirm anlassen. */ screen: { on: boolean; change: (on: boolean) => void }; countdown: boolean; unsaved: boolean; back: () => void; other: () => void; connect: () => void; begin: () => void };
/** Überblick vor dem Start: Was ist verbunden, was passt heute, wie war es beim letzten Mal. */
export function Ready({ sport: id, bpm, connected, connecting, day, days, last, profile, tiles, setTiles, countdown, screen, unsaved, back, other, connect, begin }: Props) {
  const sport = sportOf(id), bike = id === "spin", [gps, setGps] = useState<GpsState>("sucht"), [editing, setEditing] = useState(false), [left, setLeft] = useState<number | null>(null), trainer = useTrainer(), started = useRef(false);
  useEffect(() => { if (!sport.gps) return; searchGps(setGps); return () => void endSearch(); }, [sport.gps]);
  useEffect(() => { if (!bike) return; void resumeTrainer(); return () => { if (!recorder.get()) releaseTrainer(); }; }, [bike]);
  const run = useRef(begin);
  useEffect(() => { run.current = begin; });
  const start = () => { if (started.current) return; started.current = true; run.current(); };
  useEffect(() => {
    if (left === null) return;
    const t = setTimeout(() => { if (left > 1) { feel("leicht"); setLeft(left - 1); } else if (!started.current) { started.current = true; run.current(); } }, 1000);
    return () => clearTimeout(t);
  }, [left]);
  const score = day?.recovery?.score ?? null, advice = useMemo(() => (day ? adviceFor(day, days, Date.now() / 1000) : null), [day, days]), target = advice?.target, strain = day?.strain ?? 0, zone = bpm === null ? 0 : zoneOf(bpm, zoneBounds(profile));
  const names = tilesOf(tiles, id).map((t) => tilesFor(id).find((x) => x.id === t)!.name), kind = sport.speed;
  const w = last?.workout, s = last?.stats;
  const facts: [string, string][] = w && s ? [["Dauer", span(s.active / 60)], ...(w.distance ? [["Strecke", `${km(w.distance)} km`] as [string, string]] : []), ...(w.distance && kind ? [["Im Schnitt", `${speed(w.distance, s.moving, kind)} ${speedUnit(kind)}`] as [string, string]] : []), ...(s.ride?.average != null ? [["Leistung", `${num(s.ride.average)} Watt`] as [string, string]] : []), ...(s.average !== null ? [["Puls", `${num(s.average)} bpm`] as [string, string]] : []), ...(s.strain !== null ? [["Belastung", num(s.strain, 1)] as [string, string]] : [])] : [];
  if (left !== null) return (
    <button type="button" className="grid min-h-[calc(100dvh-4rem)] w-full place-content-center text-center" onClick={() => { setLeft(null); }}><span className="figure block text-[9rem] leading-none" role="timer" aria-live="assertive">{left}</span><span className="mt-4 block text-soft">Tippe zum Abbrechen</span></button>
  );
  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col">
      <div className="flex items-center justify-between"><Back onClick={back} /><button type="button" className={`${quiet} text-sm`} onClick={other}>Andere Sportart</button></div>
      <h1 className="mt-3 flex items-center gap-3 text-3xl font-medium"><SportIcon sport={id} className="size-8 text-strain" />{sport.name}</h1>

      <Card className="mt-5" title="Verbindungen">
        <ul className="-my-3 divide-y divide-line">
          <State icon={HeartPulse} name="Puls vom Strap" tone={connected ? (bpm === null ? "warte" : "gut") : connecting ? "warte" : "aus"} text={connected ? (bpm === null ? "Warte auf Puls" : `${bpm} bpm${zone ? `, Zone ${zone}` : ""}`) : connecting ? "Verbindet …" : "Nicht verbunden"}>{!connected && !connecting && <p className="mt-1 pl-8 text-sm text-soft">Es geht auch ohne, der Puls wird beim nächsten Abruf ergänzt.<button type="button" className="block min-h-11 text-ink underline underline-offset-4" onClick={connect}>Verbinden</button></p>}</State>
          {sport.gps && <State icon={MapPin} name="GPS" tone={gps === "gut" ? "gut" : gps === "sucht" || gps === "schwach" ? "warte" : "aus"} text={{ aus: "", sucht: "Wird gesucht …", gut: "Bereit", schwach: "Noch ungenau", verboten: "Nicht erlaubt", fehlt: "Nicht vorhanden" }[gps]}>{(gps === "verboten" || gps === "fehlt") && <p className="mt-1 pl-8 text-sm text-soft">{GPS[gps]}{gps === "fehlt" && "."} Ohne GPS fehlen Strecke und Tempo.</p>}</State>}
          {bike && <State icon={Bike} name="Rad" tone={trainer.phase === "an" ? "gut" : trainer.phase === "verbindet" || trainer.phase === "weg" ? "warte" : "aus"} text={trainer.phase === "an" ? (trainer.now?.[1] != null ? `${num(trainer.now[1])} Watt` : "Bereit") : trainer.phase === "aus" ? (hasBluetooth() ? "Nicht verbunden" : "Geht hier nicht") : "Verbindet …"}><div className="pl-8"><BikeState /></div></State>}
        </ul>
      </Card>

      {advice && target && (
        <Card className="mt-3" title="Passt das heute?">
          <p className="font-medium">{advice.title}</p>
          <p className="mt-1 text-soft">{score !== null && <><b className="figure text-base" style={{ color: BAND_COLOR[bandOf(score)] }}>{score}%</b> Erholung. </>}{advice.text}</p>
          <Track className="mt-3" share={strain / 21} range={[target[0] / 21, target[1] / 21]} mark={(target[0] + target[1]) / 42} color="var(--color-strain)" />
        </Card>
      )}

      {w && (
        <Card className="mt-3" title="Beim letzten Mal">
          <p className="-mt-2 text-sm text-soft">{nameOf(w)}, {dayName(last!.day)}</p>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-4">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-soft caps">{k}</dt><dd className="figure mt-0.5 text-xl whitespace-nowrap max-[350px]:text-base"><Value text={v} /></dd></div>)}</dl>
        </Card>
      )}

      <button type="button" className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-panel p-4 text-left active:opacity-80" onClick={() => setEditing(true)}><span className="min-w-0 flex-1"><span className="block text-sm caps">Ansicht unterwegs</span><span className="mt-1 block text-soft">{names.length ? names.join(", ") : "Nur die Uhr"}</span></span><ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></button>

      <div className="mt-3"><ScreenToggle {...screen} sport={id} /></div>

      {sport.gps && <p className="mt-4 text-sm text-soft">{IN_APP ? "Du kannst das iPhone unterwegs sperren. Schließ Pulswerk nur nicht ganz." : "Lass die Seite offen und den Bildschirm an. Im Hintergrund stoppt der Browser das GPS."}</p>}
      {unsaved && <p className="mt-4 text-sm text-soft">Deine unterbrochene Aktivität wird beim Start gespeichert.</p>}
      <div className="sticky bottom-0 -mx-5 mt-auto bg-linear-to-t from-ground from-70% to-transparent px-5 pt-8 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" className={`${primary} min-h-16 w-full text-base`} onClick={() => { if (countdown) { feel("leicht"); setLeft(3); } else start(); }}><Play className="size-5 fill-current" aria-hidden />Starten</button>
      </div>
      {editing && <Drawer title="Ansicht unterwegs" close={() => setEditing(false)}><TileEditor sport={id} tiles={tiles} setTiles={setTiles} /></Drawer>}
    </div>
  );
}
