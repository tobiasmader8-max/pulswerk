import { useMemo, useState } from "react";
import { exact, num, span } from "../lib/format";
import { pulseCurve, strainTarget, zoneBounds, zoneOf, zoneRange, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { BarChart, pulseScale, SignalChart, zoneSteps, type Signal } from "../ui/charts";
import { readyText, restAfter } from "../lib/rest";
import { Empty, Events, Insight, Section, Value } from "../ui/parts";
import { Head, Lane, Lanes, Line, Lines, RangeKey, Sheet, Track, typical } from "../ui/sheet";
import { average, Trend } from "../ui/trend";
import { before } from "./home";
import { MuscleWeek } from "./strength";

const zoneColor = (z: number) => `var(--color-zone${z})`;
/** `usual`: Zonen früherer Aktivitäten derselben Sportart. */
export function Zones({ zones, usual, profile }: { zones: number[]; usual: number[][]; profile: Profile }) {
  const share = (list: number[], z: number) => list[z] / Math.max(1, list.slice(1).reduce((a, b) => a + b, 0)), ranges = [0, 1, 2, 3, 4, 5].map((z) => typical(usual.map((u) => share(u, z))));
  return (
    <>
      <p className="mb-3 text-sm text-soft">{ranges[1] ? <RangeKey>Üblich bei dieser Sportart</RangeKey> : "Dein üblicher Bereich erscheint ab sieben Aktivitäten dieser Sportart."}</p>
      <ul className="space-y-3">
        {[5, 4, 3, 2, 1].map((z) => { const [lo, hi] = zoneRange(z, profile), range = ranges[z]; return (
          <li key={z}>
            <span className="flex items-baseline gap-2.5 text-sm caps">Zone {z}<span className="font-normal tracking-normal text-soft tabular-nums">{lo}–{hi}</span><span className="figure text-base" style={{ color: zoneColor(z) }}>{Math.round(share(zones, z) * 100)}%</span><span className="figure ml-auto text-xl"><Value text={exact(zones[z])} /></span></span>
            <Track className="mt-1" share={share(zones, z)} range={range} color={zoneColor(z)} />
            {range && <span className="sr-only">üblich {Math.round(range[0] * 100)} bis {Math.round(range[1] * 100)} Prozent</span>}
          </li>
        ); })}
      </ul>
    </>
  );
}

/** Minutenwerte des Tages, während Aktivitäten ersetzt durch die genaueren Werte der Aufzeichnung. */
function finePulse(minutes: Signal, day: Day): Signal {
  const fine = day.workouts.filter(({ workout: w }) => w.hr.length).map(({ workout: w, stats }) => { const c = pulseCurve(w, stats.hr); return { w, points: c.values.flatMap((v, i): Signal => (v === null ? [] : [[w.start + i * c.step, v]])) }; });
  return [...minutes.filter(([t]) => !fine.some(({ w }) => t >= w.start && t < w.end)), ...fine.flatMap((f) => f.points.filter(([t]) => t >= day.start && t < day.end))].sort((a, b) => a[0] - b[0]);
}

const total = (d: Day) => d.zones.slice(1).reduce((n, z) => n + z, 0);
const training = (d: Day) => d.workouts.reduce((n, w) => n + w.stats.active / 60, 0);

export function StrainView({ day, days, data, profile, go, today }: { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; go: (to: string) => void; today: boolean }) {
  const [chosen, setChosen] = useState<number | null>(null), score = day.recovery?.score ?? null, target = score === null ? undefined : strainTarget(score), v = day.strain;
  const past = before(days, day.key, 30).filter((d) => d.strain !== null), row = { day, past }, bounds = zoneBounds(profile), range = chosen === null ? null : zoneRange(chosen, profile);
  const hr = useMemo(() => finePulse(data.minutes.pulse(day.start, day.end - 60), day), [data, day]), blue = "var(--color-strain)", rest = useMemo(() => restAfter(days), [days]), now = Date.now() / 1000;
  const peak = (d: Day) => Math.max(0, ...data.minutes.pulse(d.start, d.end - 60).map((p) => p[1]), ...d.workouts.map((w) => w.stats.peak ?? 0)) || null;
  return (
    <>
      <Head title={today ? "Belastung heute" : "Belastung an diesem Tag"} day={day} today={today} />
      <Sheet title="Belastung" value={v} usual={average(past.map((d) => d.strain))} format={(x) => num(x, 1)} good={0} least={0.5} info="Die Belastung geht von 0 bis 21 und wächst mit Puls und Dauer. In den Zonen zählen Trainings und Minuten, in denen dein Puls bei Bewegung oder länger erhöht ist. Der gestrichelte Bereich umfasst die mittlere Hälfte der letzten 30 Tage. Tippe auf einen Kreis, um eine Zone in der Kurve zu sehen.">
        <div className="mt-3">{hr.length > 1 ? <SignalChart key={day.key} from={day.start} to={day.end} points={hr} scale={pulseScale(hr)} color={blue} label="Puls über den Tag" idle={day.workouts.length ? "Puls über den Tag, Aktivitäten hinterlegt" : "Puls über den Tag"} format={(x) => `${num(x)} bpm`}
          edges={[]} hoursAt={[0, 0.25, 0.5, 0.75, 1].map((p) => day.start + p * (day.end - day.start))} spans={day.workouts.map(({ workout: w }) => ({ start: w.start, end: Math.min(w.end, day.end), color: "#fff" }))}
          band={range ?? undefined} steps={zoneSteps(bounds)} chosen={range ? { color: zoneColor(chosen!), match: (_, x) => zoneOf(x, bounds) === chosen } : undefined} /> : <p className="grid min-h-32 place-content-center text-center text-soft">Für diesen Tag liegt kein Puls je Minute vor.</p>}</div>
        <Lanes aside={<>Dauer<span className="figure text-xl text-ink normal-case"><Value text={exact(total(day))} /></span></>}>
          {[5, 4, 3, 2, 1].map((z) => { const of = (d: Day) => (total(d) ? d.zones[z] / total(d) : 0), [lo, hi] = zoneRange(z, profile); return <Lane key={z} name={`Zone ${z}`} note={`${lo}–${hi}`} color={zoneColor(z)} share={total(day) ? of(day) : null} range={typical(past.filter(total).map(of))} value={exact(day.zones[z])} on={chosen === z} onClick={() => setChosen(chosen === z ? null : z)} />; })}
        </Lanes>
        <Lines>
          {target && <li className="flex min-h-18 items-center gap-3"><span className="size-4 shrink-0 rounded-xs bg-field" aria-hidden /><span className="flex-1 text-sm caps">Zielbereich</span><span className="figure text-2xl">{target[0]}–{target[1]}</span></li>}
          <Line {...row} name="Trainingszeit" mark={blue} pick={training} format={span} good={0} least={5} />
          <Line {...row} name="Höchster Puls" mark={blue} pick={peak} format={(x) => num(x)} good={0} least={3} />
          <Line {...row} onClick={() => go("wert/steps")} name="Schritte" mark="var(--color-wach)" pick={(d) => d.steps} format={(x) => num(x)} good={1} least={300} />
        </Lines>
      </Sheet>
      <Insight title={!target || v === null ? "Noch kein Ziel" : v < target[0] ? "Unter dem Ziel" : v <= target[1] ? "Im Zielbereich" : "Über dem Ziel"}>{target ? `Zu deiner Erholung passt eine Belastung von ${target[0]} bis ${target[1]}.` : "Ein Zielbereich erscheint, sobald es einen Erholungswert gibt."}</Insight>
      {today && rest && rest.ready > now && <Insight title="Nächste harte Einheit">Am besten {readyText(rest.ready, now)}. Bis dahin passt lockeres Training.</Insight>}
      <Section title="Aktivitäten">{day.workouts.length ? <Events day={day} go={go} sleep={false} /> : <Empty>An diesem Tag gibt es keine Aufzeichnung.</Empty>}</Section>
      <MuscleWeek days={days} day={day.key} />
      <div className="mt-8" />

      <Trend title="Belastung" days={days} day={day.key}>
        {(list) => { const avg = average(list.map((l) => l.day?.strain)); return <BarChart label="Belastung der letzten Tage" max={21} ticks={[0, 7, 14, 21]} format={(x) => num(x, x % 1 ? 1 : 0)} idle={avg === null ? "Noch keine Werte" : `Im Schnitt ${num(avg, 1)}`} bars={list.map((l) => ({ ...l, y: l.day?.strain ?? null, color: "var(--color-strain)" }))} />; }}
      </Trend>
    </>
  );
}
