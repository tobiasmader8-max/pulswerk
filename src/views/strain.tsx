import { num, timer, clock } from "../lib/format";
import { maxHr, strainTarget, zoneRange, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { BarChart, LineChart } from "../ui/charts";
import { Empty, Card, Events, Insight, Ring, Section } from "../ui/parts";
import { average, Trend } from "../ui/trend";
import { MetricRow } from "./home";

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
      <h1 className="mt-9 mb-4 text-center text-lg caps">Belastung</h1>
      <div>
        <Ring share={v === null ? null : v / 21} color="var(--color-strain)" size={232} width={15} target={target && [target[0] / 21, target[1] / 21]} label={`Belastung ${v === null ? "ohne Wert" : num(v, 1)} von 21`}>
          <span className="figure text-7xl leading-none">{v === null ? "–" : num(v, 1)}</span><span className="mt-1 font-medium text-soft">von 21</span>
        </Ring>
      </div>
      <Insight title={!target || v === null ? "Noch kein Ziel" : v < target[0] ? "Noch Luft nach oben" : v <= target[1] ? "Im Zielbereich" : "Über dem Ziel"}>{target ? `Zu deiner Erholung passt eine Belastung von ${target[0]} bis ${target[1]}, im Ring grau markiert.` : "Ein Zielbereich erscheint, sobald es einen Erholungswert gibt."}</Insight>

      <Section title="Puls über den Tag">
        {has ? <LineChart label="Puls über den Tag" points={points} color="var(--color-strain)" format={(x) => `${num(x)} bpm`} idle={day.workouts.length ? "Aktivitäten sind hinterlegt" : "Mittel je zehn Minuten"}
          marks={day.workouts.map(({ workout: w }) => ({ from: (w.start - day.start) / 600, to: (Math.min(w.end, day.end) - day.start) / 600 }))}
          ticks={[0, 6, 12, 18].map((h) => ({ at: h * 6, text: `${h} Uhr` }))} /> : <Empty>Für diesen Tag liegt kein Puls vor.</Empty>}
      </Section>

      <Section title="Aktivitäten">{day.workouts.length ? <Events day={day} go={go} sleep={false} /> : <Empty>An diesem Tag gibt es keine Aufzeichnung.</Empty>}</Section>
      <Card title="Zeit in Pulszonen" className="mt-3"><Zones zones={day.zones} max={maxHr(profile)} /></Card>
      <Section title="Alltag"><MetricRow id="steps" day={day} days={days} go={go} /></Section>

      <Trend title="Belastung" days={days} day={day.key}>
        {(list) => { const avg = average(list.map((l) => l.day?.strain)); return <BarChart label="Belastung der letzten Tage" max={21} ticks={[0, 7, 14, 21]} format={(x) => num(x, x % 1 ? 1 : 0)} idle={avg === null ? "Noch keine Werte" : `Im Schnitt ${num(avg, 1)}`} bars={list.map((l) => ({ ...l, y: l.day?.strain ?? null, color: "var(--color-strain)" }))} />; }}
      </Trend>
    </>
  );
}
