import { ChevronRight } from "lucide-react";
import { clock, num, timer } from "../lib/format";
import { maxHr, strainTarget, zoneRange, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { sportOf } from "../lib/sports";
import { BarChart, LineChart } from "../ui/charts";
import { Empty, List, Ring, Row, Section, SportIcon } from "../ui/parts";
import { average, Trend } from "../ui/trend";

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

export function WorkoutList({ items, go }: { items: Day["workouts"]; go: (to: string) => void }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map(({ workout: w, stats }) => (
        <li key={w.id}><button type="button" onClick={() => go(`training/${w.id}`)} className="flex min-h-18 w-full items-center gap-4 py-2 text-left">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-panel"><SportIcon sport={w.sport} /></span>
          <span className="min-w-0 flex-1"><span className="block font-medium">{sportOf(w.sport).name}</span><span className="block text-sm text-soft tabular-nums">{clock(w.start)}, {timer(stats.active)}{w.distance ? `, ${num(w.distance / 1000, 2)} km` : ""}</span></span>
          <span className="text-right"><span className="figure block text-xl leading-tight">{stats.strain === null ? "–" : num(stats.strain, 1)}</span><span className="text-sm text-soft">Belastung</span></span>
          <ChevronRight className="size-5 shrink-0 text-soft" aria-hidden />
        </button></li>
      ))}
    </ul>
  );
}

export function StrainView({ day, days, data, profile, go }: { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; go: (to: string) => void }) {
  const score = day.recovery?.score ?? null, target = score === null ? undefined : strainTarget(score), v = day.strain;
  const points: { label: string; y: number | null }[] = [], count = Math.round((day.end - day.start) / 600);
  for (let i = 0; i < count; i++) {
    const t = day.start + i * 600;
    points.push({ label: clock(t), y: average(Array.from({ length: 10 }, (_, k) => data.minutes.hr(t + k * 60))) });
  }
  const has = points.some((p) => p.y !== null);
  return (
    <>
      <div className="mt-4">
        <Ring share={v === null ? null : v / 21} color="var(--color-strain)" size={232} width={16} target={target && [target[0] / 21, target[1] / 21]} label={`Belastung ${v === null ? "ohne Wert" : num(v, 1)} von 21`}>
          <span className="figure text-7xl leading-none">{v === null ? "–" : num(v, 1)}</span><span className="mt-1 font-medium text-soft">von 21</span>
        </Ring>
      </div>
      <p className="text-center text-soft">{target ? `Passend zu deiner Erholung: ${target[0]} bis ${target[1]}` : "Ein Zielbereich erscheint, sobald es einen Erholungswert gibt."}</p>

      <Section title="Puls über den Tag">
        {has ? <LineChart label="Puls über den Tag" points={points} color="var(--color-strain)" format={(x) => `${num(x)} bpm`} idle={day.workouts.length ? "Aktivitäten sind hinterlegt" : "Mittel je zehn Minuten"}
          marks={day.workouts.map(({ workout: w }) => ({ from: (w.start - day.start) / 600, to: (Math.min(w.end, day.end) - day.start) / 600 }))}
          ticks={[0, 6, 12, 18].map((h) => ({ at: h * 6, text: `${h} Uhr` }))} /> : <Empty>Für diesen Tag liegt kein Puls vor.</Empty>}
      </Section>

      <Section title="Aktivitäten">{day.workouts.length ? <WorkoutList items={day.workouts} go={go} /> : <Empty>An diesem Tag gibt es keine Aufzeichnung.</Empty>}</Section>
      <Section title="Zeit in Pulszonen"><Zones zones={day.zones} max={maxHr(profile)} /></Section>
      <Section title="Alltag"><List><Row name="Schritte" value={day.steps === null ? "–" : num(day.steps)} /></List></Section>

      <Trend title="Belastung" days={days} day={day.key}>
        {(list) => { const avg = average(list.map((l) => l.day?.strain)); return <BarChart label="Belastung der letzten Tage" max={21} ticks={[0, 7, 14, 21]} format={(x) => num(x, x % 1 ? 1 : 0)} idle={avg === null ? "Noch keine Werte" : `Im Schnitt ${num(avg, 1)}`} bars={list.map((l) => ({ ...l, y: l.day?.strain ?? null, color: "var(--color-strain)" }))} />; }}
      </Trend>
      <Trend title="Schritte" days={days} day={day.key}>
        {(list) => { const v = list.map((l) => l.day?.steps ?? null), avg = average(v), top = Math.max(10000, ...v.map((x) => x ?? 0)); return <BarChart label="Schritte der letzten Tage" max={top} ticks={[0, 5000, 10000]} format={(x) => num(x)} idle={avg === null ? "Noch keine Werte" : `Im Schnitt ${num(avg)}`} bars={list.map((l, i) => ({ ...l, y: v[i], color: "var(--color-strain)" }))} />; }}
      </Trend>
    </>
  );
}
