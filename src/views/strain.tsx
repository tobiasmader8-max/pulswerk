import { useState } from "react";
import { hours, num, timer } from "../lib/format";
import { maxHr, strainTarget, zoneOf, zoneRange, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { BarChart, pulseScale, SignalChart } from "../ui/charts";
import { Empty, Events, Insight, Section } from "../ui/parts";
import { Head, Lane, Lanes, Line, Lines, Sheet, typical } from "../ui/sheet";
import { average, Trend } from "../ui/trend";
import { before } from "./home";

/** Ein Farbton, der mit der Zone heller wird. */
const ZONE_OPACITY = [0.3, 0.4, 0.55, 0.7, 0.85, 1];
export function Zones({ zones, max }: { zones: number[]; max: number }) {
  const total = Math.max(1, zones.slice(1).reduce((a, b) => a + b, 0));
  return (
    <ul className="space-y-3">
      {[5, 4, 3, 2, 1].map((z) => { const [lo, hi] = zoneRange(z, max); return (
        <li key={z} className="grid grid-cols-[4.75rem_1fr_3.25rem] items-center gap-3">
          <span><span className="block leading-tight font-medium">Zone {z}</span><span className="text-sm text-soft tabular-nums">{lo} bis {hi}</span></span>
          <span className="h-3 rounded-sm bg-raised"><span className="block h-full rounded-sm bg-strain" style={{ width: `${(zones[z] / total) * 100}%`, opacity: ZONE_OPACITY[z] }} /></span>
          <span className="figure text-right">{timer(Math.round(zones[z] * 60))}</span>
        </li>
      ); })}
    </ul>
  );
}

const total = (d: Day) => d.zones.slice(1).reduce((n, z) => n + z, 0);
const training = (d: Day) => d.workouts.reduce((n, w) => n + w.stats.active / 60, 0);

export function StrainView({ day, days, data, profile, go, today }: { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; go: (to: string) => void; today: boolean }) {
  const [chosen, setChosen] = useState<number | null>(null), score = day.recovery?.score ?? null, target = score === null ? undefined : strainTarget(score), v = day.strain;
  const past = before(days, day.key, 30).filter((d) => d.strain !== null), row = { day, past }, max = maxHr(profile), range = chosen === null ? null : zoneRange(chosen, max);
  const hr = data.minutes.pulse(day.start, day.end - 60), blue = "var(--color-strain)";
  const peak = (d: Day) => Math.max(0, ...data.minutes.pulse(d.start, d.end - 60).map((p) => p[1]), ...d.workouts.map((w) => w.stats.peak ?? 0)) || null;
  return (
    <>
      <Head title={today ? "Belastung heute" : "Belastung an diesem Tag"} day={day} today={today} />
      <Sheet title="Belastung" value={v} usual={average(past.map((d) => d.strain))} format={(x) => num(x, 1)} good={0} least={0.5} info="Die Belastung geht von 0 bis 21 und wächst mit Puls und Dauer. In den Zonen zählen Trainings und Minuten, in denen dein Puls bei Bewegung oder länger erhöht ist. Der gestrichelte Bereich umfasst die mittlere Hälfte der letzten 30 Tage. Tippe auf einen Kreis, um eine Zone in der Kurve zu sehen.">
        <div className="mt-3">{hr.length > 1 ? <SignalChart key={day.key} from={day.start} to={day.end} points={hr} scale={pulseScale(hr)} color={blue} label="Puls über den Tag" idle={day.workouts.length ? "Puls über den Tag, Aktivitäten hinterlegt" : "Puls über den Tag"} format={(x) => `${num(x)} bpm`}
          edges={[]} hoursAt={[0, 0.25, 0.5, 0.75, 1].map((p) => day.start + p * (day.end - day.start))} spans={day.workouts.map(({ workout: w }) => ({ start: w.start, end: Math.min(w.end, day.end), color: "#fff" }))}
          band={range ?? undefined} chosen={range ? { color: "#fff", match: (_, x) => zoneOf(x, max) === chosen } : undefined} /> : <p className="grid min-h-32 place-content-center text-center text-soft">Für diesen Tag liegt kein Puls je Minute vor.</p>}</div>
        <Lanes aside={<>Dauer<span className="figure text-xl text-ink">{hours(total(day))}</span></>}>
          {[5, 4, 3, 2, 1].map((z) => { const of = (d: Day) => (total(d) ? d.zones[z] / total(d) : 0), [lo, hi] = zoneRange(z, max); return <Lane key={z} name={`Zone ${z}`} note={`${lo}–${hi}`} color={`color-mix(in oklab, ${blue} ${100 - z * 9}%, ${z > 3 ? "#fff" : "#8fd0ff"})`} share={total(day) ? of(day) : null} range={typical(past.filter(total).map(of))} value={hours(day.zones[z])} on={chosen === z} onClick={() => setChosen(chosen === z ? null : z)} />; })}
        </Lanes>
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
