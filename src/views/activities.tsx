import { ChevronLeft, Play } from "lucide-react";
import { useState } from "react";
import { climb, project, splits } from "../lib/geo";
import { clock, dayName, km, num, speed, speedUnit, timer } from "../lib/format";
import { maxHr, type Day } from "../lib/metrics";
import { dayKey, type DayKey, type Profile } from "../lib/model";
import { SPORTS, sportOf } from "../lib/sports";
import { LineChart, Route } from "../ui/charts";
import { Empty, primary, quiet, secondary, Section, SportIcon } from "../ui/parts";
import { WorkoutList, Zones } from "./strain";

export function Activities({ days, go, recording }: { days: Map<DayKey, Day>; go: (to: string) => void; recording: boolean }) {
  const list = [...days.values()].filter((d) => d.workouts.length).reverse(), [count, setCount] = useState(15);
  return (
    <>
      <h1 className="mt-3 text-2xl font-semibold">Aktivitäten</h1>
      <button type="button" className={`${primary} mt-5 min-h-14 w-full text-lg`} onClick={() => go(recording ? "aufnahme" : "start")}><Play className="size-5 fill-current" aria-hidden />{recording ? "Zur laufenden Aktivität" : "Aktivität starten"}</button>
      {!list.length && <div className="mt-8"><Empty>Hier erscheinen deine Aktivitäten mit Strecke, Puls und Belastung.</Empty></div>}
      {list.slice(0, count).map((d) => <Section key={d.key} title={dayName(d.key)}><WorkoutList items={[...d.workouts].reverse()} go={go} /></Section>)}
      {list.length > count && <button type="button" className={`${secondary} mt-6 w-full`} onClick={() => setCount(count + 30)}>Ältere zeigen</button>}
    </>
  );
}

export function Start({ go, begin }: { go: (to: string) => void; begin: (sport: string) => void }) {
  const group = (gps: boolean) => (
    <div className="grid grid-cols-2 gap-2">
      {SPORTS.filter((s) => s.gps === gps).map((s) => <button key={s.id} type="button" className="flex min-h-16 items-center gap-3 rounded-xl bg-panel px-4 text-left font-medium active:bg-raised" onClick={() => begin(s.id)}><SportIcon sport={s.id} className="size-6 text-strain" />{s.name}</button>)}
    </div>
  );
  return (
    <>
      <Back onClick={() => go("aktivitaeten")} />
      <h1 className="mt-2 text-2xl font-semibold">Was machst du?</h1>
      <p className="mt-1 text-soft">Ein Tipp startet die Aufzeichnung.</p>
      <Section title="Mit GPS vom iPhone">{group(true)}<p className="mt-3 text-sm text-soft">Lass die Seite offen und den Bildschirm an. Im Hintergrund stoppt der Browser das GPS.</p></Section>
      <Section title="Ohne Strecke">{group(false)}</Section>
    </>
  );
}

export const Back = ({ onClick }: { onClick: () => void }) => <button type="button" className="-ml-2 inline-flex min-h-11 items-center gap-1 pr-3 text-soft" onClick={onClick}><ChevronLeft className="size-5" aria-hidden />Zurück</button>;

export function Detail({ item, profile, back, remove }: { item: Day["workouts"][number]; profile: Profile; back: () => void; remove?: () => void }) {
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
        <div><h1 className="text-2xl font-semibold">{sport.name}</h1><p className="text-soft tabular-nums">{dayName(dayKey(w.start))}, {clock(w.start)} bis {clock(w.end)}</p></div>
        <div className="text-right"><p className="figure text-4xl leading-none text-strain">{s.strain === null ? "–" : num(s.strain, 1)}</p><p className="mt-1 text-sm text-soft">Belastung</p></div>
      </div>
      {lines.length > 0 && <div className="mt-5"><Route lines={lines} width={340} height={250} /></div>}
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {facts.map(([k, v, unit]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="figure text-3xl leading-tight">{v}{unit && v !== "–" && <span className="ml-1 text-base font-normal text-soft">{unit}</span>}</dd></div>)}
      </dl>
      {s.source === null ? <Section title="Puls"><Empty>Für diese Zeit liegt kein Puls vor. Rufst du den Strap innerhalb von etwa 43 Stunden ab, wird er ergänzt.</Empty></Section> : (
        <>
          <Section title="Puls"><LineChart label="Puls während der Aktivität" points={s.hr.map((y, i) => ({ y, label: `nach ${i} min` }))} color="var(--color-strain)" format={(v) => `${num(v)} bpm`} idle={s.source === "live" ? "Mitgeschrieben während der Aktivität" : "Aus den Minutenwerten des Straps ergänzt"}
            ticks={[0, 0.5, 1].map((p) => { const at = Math.round(p * (s.hr.length - 1)); return { at, text: `${at} min` }; })} /></Section>
          <Section title="Zeit in Pulszonen"><Zones zones={s.zones} max={maxHr(profile)} /></Section>
        </>
      )}
      {parts.length > 1 && (
        <Section title="Kilometer">
          <ul className="space-y-2">
            {parts.map((p) => { const pace = p.seconds / p.meters; return (
              <li key={p.km} className="grid grid-cols-[3rem_1fr_4rem] items-center gap-3"><span className="text-soft tabular-nums">{p.meters === 1000 ? p.km : num(p.meters / 1000, 2)}</span>
                <span className="h-3 rounded-sm bg-raised"><span className="block h-full rounded-sm bg-strain" style={{ width: `${Math.max(8, (pace / slowest) * 100)}%`, opacity: p.seconds === fastest ? 1 : 0.6 }} /></span>
                <span className="figure text-right">{timer(Math.round(pace * 1000))}</span></li>
            ); })}
          </ul>
          <p className="mt-3 text-sm text-soft">Minuten pro Kilometer, der schnellste ist hervorgehoben.</p>
        </Section>
      )}
      {remove && <div className="mt-10">{sure ? <div className="flex flex-wrap gap-3"><button type="button" className={`${secondary} text-bad`} onClick={remove}>Endgültig löschen</button><button type="button" className={secondary} onClick={() => setSure(false)}>Behalten</button></div> : <button type="button" className={quiet} onClick={() => setSure(true)}>Aktivität löschen</button>}</div>}
    </>
  );
}
