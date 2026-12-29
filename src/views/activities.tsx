import { ChevronLeft, Play, Plus } from "lucide-react";
import { useState } from "react";
import { climb, project, splits } from "../lib/geo";
import { clock, dayName, km, num, speed, speedUnit, timer } from "../lib/format";
import { zoneBounds, type Day } from "../lib/metrics";
import { dayKey, type DayKey, type Profile, type Workout } from "../lib/model";
import { nameOf, SPORTS, sportOf } from "../lib/sports";
import { LineChart, Route, zoneSteps } from "../ui/charts";
import { Card, Empty, Events, primary, quiet, secondary, Section, SportIcon } from "../ui/parts";
import { RangeKey, Track, typical } from "../ui/sheet";
import { Zones } from "./strain";

export function Activities({ days, go, recording }: { days: Map<DayKey, Day>; go: (to: string) => void; recording: boolean }) {
  const list = [...days.values()].filter((d) => d.workouts.length).reverse(), [count, setCount] = useState(15);
  return (
    <>
      <h1 className="mt-4 text-2xl font-medium">Aktivitäten</h1>
      <button type="button" className={`${primary} mt-5 min-h-14 w-full`} onClick={() => go(recording ? "aufnahme" : "start")}><Play className="size-5 fill-current" aria-hidden />{recording ? "Zur laufenden Aktivität" : "Aktivität starten"}</button>
      <button type="button" className={`${secondary} mt-2 w-full`} onClick={() => go("nachtragen")}><Plus className="size-4" aria-hidden />Nachtragen</button>
      {!list.length && <div className="mt-8"><Empty>Hier erscheinen deine Aktivitäten mit Strecke, Puls und Belastung. Was der Strap selbst aufgezeichnet hat, kommt beim nächsten Abruf dazu.</Empty></div>}
      {list.slice(0, count).map((d) => <Card key={d.key} title={dayName(d.key)} className="mt-3"><Events day={d} go={go} sleep={false} /></Card>)}
      {list.length > count && <button type="button" className={`${secondary} mt-6 w-full`} onClick={() => setCount(count + 30)}>Ältere zeigen</button>}
    </>
  );
}

export function Start({ back, begin }: { back: () => void; begin: (sport: string) => void }) {
  const group = (gps: boolean) => (
    <div className="grid grid-cols-2 gap-2">
      {SPORTS.filter((s) => s.gps === gps).map((s) => <button key={s.id} type="button" className="flex min-h-16 items-center gap-3 rounded-2xl bg-panel px-4 text-left font-medium active:bg-raised" onClick={() => begin(s.id)}><SportIcon sport={s.id} className="size-6 text-strain" />{s.name}</button>)}
    </div>
  );
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Was machst du?</h1>
      <p className="mt-1 text-soft">Ein Tipp startet die Aufzeichnung.</p>
      <Section title="Mit GPS vom iPhone">{group(true)}<p className="mt-3 text-sm text-soft">Lass die Seite offen und den Bildschirm an. Im Hintergrund stoppt der Browser das GPS.</p></Section>
      <Section title="Ohne Strecke">{group(false)}</Section>
    </>
  );
}

export const Back = ({ onClick }: { onClick: () => void }) => <button type="button" className="-ml-2 inline-flex min-h-11 items-center gap-1 pr-3 text-soft" onClick={onClick}><ChevronLeft className="size-5" aria-hidden />Zurück</button>;

export function Detail({ item, days, profile, back, remove, change }: { item: Day["workouts"][number]; days: Map<DayKey, Day>; profile: Profile; back: () => void; remove?: () => void; change: (w: Workout) => void }) {
  const { workout: w, stats: s } = item, sport = sportOf(w.sport), [sure, setSure] = useState(false);
  const lines = project(w.track, w.pauses, 340, 250, 24), up = climb(w.track), parts = sport.speed === "pace" ? splits(w.track, w.pauses) : [];
  const fastest = Math.min(...parts.filter((p) => p.meters === 1000).map((p) => p.seconds)), slowest = Math.max(...parts.map((p) => p.seconds / p.meters));
  const facts: [string, string, string?][] = [["Dauer", timer(s.active)]];
  if (w.distance) facts.push(["Strecke", km(w.distance), "km"]);
  if (w.distance && sport.speed) facts.push([sport.speed === "pace" ? "Tempo" : "Schnitt", speed(w.distance, s.active, sport.speed), speedUnit(sport.speed)]);
  facts.push(["Puls im Schnitt", s.average === null ? "–" : String(s.average), "bpm"], ["Höchster Puls", s.peak === null ? "–" : String(s.peak), "bpm"]);
  if (s.kcal !== null) facts.push(["Energie", num(s.kcal), "kcal"]);
  if (up !== null && w.distance) facts.push(["Aufstieg", num(up), "m"]);
  return (
    <>
      <Back onClick={back} />
      <div className="mt-2 flex items-start justify-between gap-4">
        <div><h1 className="text-2xl font-medium">{nameOf(w)}</h1><p className="text-soft tabular-nums">{dayName(dayKey(w.start))}, {clock(w.start)} bis {clock(w.end)}</p>{w.strap && <p className="text-sm text-soft">Vom Strap aufgezeichnet</p>}</div>
        <div className="text-right"><p className="figure text-4xl leading-none text-strain">{s.strain === null ? "–" : num(s.strain, 1)}</p><p className="mt-1 text-sm text-soft">Belastung</p></div>
      </div>
      {lines.length > 0 && <div className="mt-5"><Route lines={lines} width={340} height={250} /></div>}
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {facts.map(([k, v, unit]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="figure text-3xl leading-tight">{v}{unit && v !== "–" && <span className="ml-1 text-base font-normal text-soft">{unit}</span>}</dd></div>)}
      </dl>
      {s.source === null ? <Section title="Puls"><Empty>Für diese Zeit liegt kein Puls vor. Rufst du den Strap innerhalb von etwa 43 Stunden ab, wird er ergänzt.</Empty></Section> : (
        <>
          <Section title="Puls"><LineChart label="Puls während der Aktivität" points={s.hr.map((y, i) => ({ y, label: `nach ${i} min` }))} color="var(--color-strain)" scale={zoneSteps(zoneBounds(profile))} format={(v) => `${num(v)} bpm`} idle={w.strap && s.source === "live" ? "Vom Strap jede Sekunde gemessen" : s.source === "live" ? "Mitgeschrieben während der Aktivität" : "Aus den Minutenwerten des Straps ergänzt"}
            ticks={[0, 0.5, 1].map((p) => { const at = Math.round(p * (s.hr.length - 1)); return { at, text: `${at} min` }; })} /></Section>
          <Section title="Zeit in Pulszonen"><Zones zones={s.zones} usual={[...days.values()].flatMap((d) => d.workouts.filter((x) => x.workout.start < w.start && nameOf(x.workout) === nameOf(w) && x.stats.source !== null).map((x) => x.stats.zones)).slice(-30)} profile={profile} /></Section>
        </>
      )}
      {parts.length > 1 && (
        <Section title="Kilometer">
          {parts.length >= 7 && <p className="mb-3 text-sm text-soft"><RangeKey>Übliches Tempo in dieser Aktivität</RangeKey></p>}
          <ul className="space-y-2">
            {parts.map((p) => { const pace = p.seconds / p.meters; return (
              <li key={p.km} className="grid grid-cols-[3rem_1fr_4rem] items-center gap-3"><span className="text-soft tabular-nums">{p.meters === 1000 ? p.km : num(p.meters / 1000, 2)}</span>
                <Track share={pace / slowest} range={typical(parts.map((x) => x.seconds / x.meters / slowest))} color={p.seconds === fastest ? "var(--color-strain)" : "color-mix(in oklab, var(--color-strain) 60%, var(--color-ground))"} />
                <span className="figure text-right">{timer(Math.round(pace * 1000))}</span></li>
            ); })}
          </ul>
          <p className="mt-3 text-sm text-soft">Minuten pro Kilometer, der schnellste ist hervorgehoben.</p>
        </Section>
      )}
      {w.strap && (
        <label className="mt-10 block">Sportart ändern
          <select className="mt-1.5 block min-h-12 w-full appearance-none rounded-xl border border-field bg-ground px-3" value={w.name ? "" : w.sport} onChange={(e) => change({ ...w, sport: e.target.value, name: undefined })}>
            {w.name && <option value="" disabled>{w.name}</option>}
            {SPORTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      )}
      {remove && <div className="mt-10">{sure ? <div className="flex flex-wrap gap-3"><button type="button" className={`${secondary} text-bad`} onClick={remove}>Endgültig löschen</button><button type="button" className={secondary} onClick={() => setSure(false)}>Behalten</button></div> : <button type="button" className={quiet} onClick={() => setSure(true)}>Aktivität löschen</button>}</div>}
    </>
  );
}

/** Aktivität ohne Aufzeichnung. Den Puls ergänzen die Minutenwerte des Straps, soweit vorhanden. */
export function AddPast({ back, save }: { back: () => void; save: (w: Workout) => void }) {
  const [sport, setSport] = useState("run"), [from, setFrom] = useState(() => { const d = new Date(Date.now() - 3600_000); return `${dayKey(d.getTime() / 1000)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }), [min, setMin] = useState("45");
  const start = new Date(from).getTime() / 1000, length = Number(min), error = !Number.isFinite(start) ? "Gib Tag und Uhrzeit an." : !(length >= 1 && length <= 1440) ? "Die Dauer muss zwischen 1 und 1440 Minuten liegen." : start + length * 60 > Date.now() / 1000 ? "Die Aktivität liegt noch in der Zukunft." : "", [shown, setShown] = useState(false);
  const input = "mt-1.5 block min-h-12 w-full min-w-0 appearance-none rounded-xl border border-field bg-ground px-3";
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Aktivität nachtragen</h1>
      <p className="mt-1 text-soft">Lag der Strap an, kommt der Puls aus seinen Minutenwerten dazu.</p>
      <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); if (error) setShown(true); else save({ id: `m-${start}-${sport}`, sport, start, end: start + length * 60, pauses: [], hr: [], track: [], distance: null }); }}>
        <label className="block">Sportart<select className={input} value={sport} onChange={(e) => setSport(e.target.value)}>{SPORTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="block">Beginn<input type="datetime-local" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="block">Dauer in Minuten<input inputMode="numeric" className={input} value={min} onChange={(e) => setMin(e.target.value)} /></label>
        {shown && error && <p role="alert" className="text-bad">{error}</p>}
        <button type="submit" className={`${primary} w-full`}>Speichern</button>
      </form>
    </>
  );
}
