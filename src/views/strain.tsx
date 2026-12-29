import { Pencil } from "lucide-react";
import { useState } from "react";
import { hours, num, timer } from "../lib/format";
import { strainTarget, zoneBounds, zoneOf, zoneRange, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { validZones } from "../lib/profile";
import { BarChart, pulseScale, SignalChart, zoneSteps } from "../ui/charts";
import { Empty, Events, Insight, primary, quiet, secondary, Section } from "../ui/parts";
import { Head, Lane, Lanes, Line, Lines, Sheet, typical } from "../ui/sheet";
import { average, Trend } from "../ui/trend";
import { before } from "./home";

const zoneColor = (z: number) => `var(--color-zone${z})`;
export function Zones({ zones, profile }: { zones: number[]; profile: Profile }) {
  const total = Math.max(1, zones.slice(1).reduce((a, b) => a + b, 0));
  return (
    <ul className="space-y-3">
      {[5, 4, 3, 2, 1].map((z) => { const [lo, hi] = zoneRange(z, profile); return (
        <li key={z} className="grid grid-cols-[4.75rem_1fr_3.25rem] items-center gap-3">
          <span><span className="block leading-tight font-medium">Zone {z}</span><span className="text-sm text-soft tabular-nums">{lo} bis {hi}</span></span>
          <span className="h-3 rounded-sm bg-raised"><span className="block h-full rounded-sm" style={{ width: `${(zones[z] / total) * 100}%`, background: zoneColor(z) }} /></span>
          <span className="figure text-right">{timer(Math.round(zones[z] * 60))}</span>
        </li>
      ); })}
    </ul>
  );
}

/** Untergrenzen der Zonen. Die Obergrenze ergibt sich aus der nächsten Zone. */
function ZoneForm({ profile, save, close }: { profile: Profile; save: (zones: number[] | null) => void; close: () => void }) {
  const [text, setText] = useState(() => zoneBounds(profile).map(String)), [shown, setShown] = useState(false);
  const values = text.map((t) => (/^\d+$/.test(t.trim()) ? Number(t) : NaN)), ok = validZones(values);
  return (
    <form className="mt-5 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); if (ok) save(values); else setShown(true); }}>
      <h3 className="text-sm caps">Zonen bearbeiten</h3>
      <p className="mt-1 text-soft">Trag ein, ab welchem Puls jede Zone beginnt.</p>
      <ul className="mt-3 space-y-2">
        {[5, 4, 3, 2, 1].map((z) => (
          <li key={z}><label className="flex items-center gap-3"><span className="size-4 shrink-0 rounded-xs" style={{ background: zoneColor(z) }} aria-hidden /><span className="w-16 font-medium">Zone {z}</span><span className="text-soft">ab</span>
            <input inputMode="numeric" className="figure min-h-12 w-20 rounded-xl border border-field bg-ground px-3 text-lg" value={text[z - 1]} onChange={(e) => setText(text.map((t, i) => (i === z - 1 ? e.target.value : t)))} />
            <span className="text-soft tabular-nums">{z === 5 ? "und mehr" : values[z] > values[z - 1] ? `bis ${values[z] - 1}` : ""}</span></label></li>
        ))}
      </ul>
      {shown && !ok && <p role="alert" className="mt-3 text-bad">Jede Zone muss höher beginnen als die davor, alle Werte zwischen 40 und 230.</p>}
      <div className="mt-4 flex flex-wrap gap-2"><button type="submit" className={primary}>Speichern</button><button type="button" className={secondary} onClick={close}>Abbrechen</button></div>
      {profile.zones && <button type="button" className={`${quiet} mt-2 text-sm`} onClick={() => save(null)}>Wieder aus dem Höchstpuls berechnen</button>}
      <p className="mt-2 text-sm text-soft">Gilt für alle Tage und Aktivitäten. Der Belastungswert selbst ändert sich dadurch nicht, er folgt direkt deinem Puls.</p>
    </form>
  );
}

const total = (d: Day) => d.zones.slice(1).reduce((n, z) => n + z, 0);
const training = (d: Day) => d.workouts.reduce((n, w) => n + w.stats.active / 60, 0);

export function StrainView({ day, days, data, profile, setProfile, go, today }: { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; setProfile: (p: Profile) => void; go: (to: string) => void; today: boolean }) {
  const [chosen, setChosen] = useState<number | null>(null), [editing, setEditing] = useState(false), score = day.recovery?.score ?? null, target = score === null ? undefined : strainTarget(score), v = day.strain;
  const past = before(days, day.key, 30).filter((d) => d.strain !== null), row = { day, past }, bounds = zoneBounds(profile), range = chosen === null ? null : zoneRange(chosen, profile);
  const hr = data.minutes.pulse(day.start, day.end - 60), blue = "var(--color-strain)";
  const peak = (d: Day) => Math.max(0, ...data.minutes.pulse(d.start, d.end - 60).map((p) => p[1]), ...d.workouts.map((w) => w.stats.peak ?? 0)) || null;
  return (
    <>
      <Head title={today ? "Belastung heute" : "Belastung an diesem Tag"} day={day} today={today} />
      <Sheet title="Belastung" value={v} usual={average(past.map((d) => d.strain))} format={(x) => num(x, 1)} good={0} least={0.5} info="Die Belastung geht von 0 bis 21 und wächst mit Puls und Dauer. In den Zonen zählen Trainings und Minuten, in denen dein Puls bei Bewegung oder länger erhöht ist. Der gestrichelte Bereich umfasst die mittlere Hälfte der letzten 30 Tage. Tippe auf einen Kreis, um eine Zone in der Kurve zu sehen.">
        <div className="mt-3">{hr.length > 1 ? <SignalChart key={day.key} from={day.start} to={day.end} points={hr} scale={pulseScale(hr)} color={blue} label="Puls über den Tag" idle={day.workouts.length ? "Puls über den Tag, Aktivitäten hinterlegt" : "Puls über den Tag"} format={(x) => `${num(x)} bpm`}
          edges={[]} hoursAt={[0, 0.25, 0.5, 0.75, 1].map((p) => day.start + p * (day.end - day.start))} spans={day.workouts.map(({ workout: w }) => ({ start: w.start, end: Math.min(w.end, day.end), color: "#fff" }))}
          band={range ?? undefined} steps={zoneSteps(bounds)} chosen={range ? { color: zoneColor(chosen!), match: (_, x) => zoneOf(x, bounds) === chosen } : undefined} /> : <p className="grid min-h-32 place-content-center text-center text-soft">Für diesen Tag liegt kein Puls je Minute vor.</p>}</div>
        <Lanes aside={<>Dauer<span className="figure text-xl text-ink">{hours(total(day))}</span></>}>
          {[5, 4, 3, 2, 1].map((z) => { const of = (d: Day) => (total(d) ? d.zones[z] / total(d) : 0), [lo, hi] = zoneRange(z, profile); return <Lane key={z} name={`Zone ${z}`} note={`${lo}–${hi}`} color={zoneColor(z)} share={total(day) ? of(day) : null} range={typical(past.filter(total).map(of))} value={hours(day.zones[z])} on={chosen === z} onClick={() => setChosen(chosen === z ? null : z)} />; })}
        </Lanes>
        {editing ? <ZoneForm profile={profile} close={() => setEditing(false)} save={(zones) => { setProfile({ ...profile, zones }); setEditing(false); }} /> : <button type="button" className={`${secondary} mt-5 w-full`} onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden />Zonen bearbeiten</button>}
        <Lines>
          {target && <li className="flex min-h-18 items-center gap-3"><span className="size-4 shrink-0 rounded-xs bg-field" aria-hidden /><span className="flex-1 text-sm caps">Zielbereich</span><span className="figure text-2xl">{target[0]}–{target[1]}</span></li>}
          <Line {...row} name="Trainingszeit" mark={blue} pick={training} format={hours} good={0} least={5} />
          <Line {...row} name="Höchster Puls" mark={blue} pick={peak} format={(x) => num(x)} good={0} least={3} />
          <Line {...row} name="Schritte" mark="var(--color-wach)" pick={(d) => d.steps} format={(x) => num(x)} good={1} least={300} />
        </Lines>
      </Sheet>
      <Insight title={!target || v === null ? "Noch kein Ziel" : v < target[0] ? "Unter dem Ziel" : v <= target[1] ? "Im Zielbereich" : "Über dem Ziel"}>{target ? `Zu deiner Erholung passt eine Belastung von ${target[0]} bis ${target[1]}.` : "Ein Zielbereich erscheint, sobald es einen Erholungswert gibt."}</Insight>
      <Section title="Aktivitäten">{day.workouts.length ? <Events day={day} go={go} sleep={false} /> : <Empty>An diesem Tag gibt es keine Aufzeichnung.</Empty>}</Section>
      <div className="mt-8" />

      <Trend title="Belastung" days={days} day={day.key}>
        {(list) => { const avg = average(list.map((l) => l.day?.strain)); return <BarChart label="Belastung der letzten Tage" max={21} ticks={[0, 7, 14, 21]} format={(x) => num(x, x % 1 ? 1 : 0)} idle={avg === null ? "Noch keine Werte" : `Im Schnitt ${num(avg, 1)}`} bars={list.map((l) => ({ ...l, y: l.day?.strain ?? null, color: "var(--color-strain)" }))} />; }}
      </Trend>
    </>
  );
}
