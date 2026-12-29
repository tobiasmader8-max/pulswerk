import { clock, hours, num } from "../lib/format";
import type { Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import type { StageKind } from "../strap/history";
import { BarChart, LineChart } from "../ui/charts";
import { Empty, List, Ring, Row, Section } from "../ui/parts";
import { average, Trend } from "../ui/trend";

const LANES: [StageKind, string][] = [["wach", "Wach"], ["rem", "REM"], ["leicht", "Leicht"], ["tief", "Tief"]];

function Hypnogram({ day }: { day: Day }) {
  const { night } = day.sleep!, span = night.end - night.start;
  return (
    <div className="grid grid-cols-[3.5rem_1fr] gap-x-2">
      <div className="grid h-40 grid-rows-4 items-center text-sm text-soft">{LANES.map(([k, name]) => <span key={k}>{name}</span>)}</div>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-40 w-full" role="img" aria-label="Schlafphasen im Verlauf der Nacht">
        {[1, 2, 3].map((i) => <line key={i} x1={0} x2={100} y1={i * 10} y2={i * 10} stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />)}
        {night.stages.map((s) => <rect key={s.start} x={((s.start - night.start) / span) * 100} width={Math.max(0.3, ((s.end - s.start) / span) * 100 - 0.15)} y={LANES.findIndex(([k]) => k === s.kind) * 10 + 2} height={6} fill={`var(--color-${s.kind})`} />)}
      </svg>
      <span /><div className="mt-1 flex justify-between text-sm text-soft tabular-nums"><span>{clock(night.start)}</span><span>{clock((night.start + night.end) / 2)}</span><span>{clock(night.end)}</span></div>
    </div>
  );
}

export function SleepView({ day, days, data, profile }: { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile }) {
  const s = day.sleep;
  const trend = (
    <Trend title="Schlafdauer" days={days} day={day.key}>
      {(list) => {
        const avg = average(list.map((l) => l.day?.sleep?.asleep));
        return <BarChart label="Schlafdauer der letzten Nächte" max={600} ticks={[0, 240, 480]} goal={{ value: profile.sleepGoal, name: "Ziel" }} format={(v) => `${hours(v)} h`}
          idle={avg === null ? "Noch keine Nächte" : `Im Schnitt ${hours(avg)} h, Ziel ${hours(profile.sleepGoal)} h gestrichelt`} bars={list.map((l) => ({ ...l, y: l.day?.sleep?.asleep ?? null, color: "var(--color-sleep)" }))} />;
      }}
    </Trend>
  );
  if (!s) return <><div className="mt-6"><Empty>Für diese Nacht liegen keine Schlafdaten vor. Verbinde den Strap, um sie abzurufen.</Empty></div>{trend}</>;
  const { night } = s, m = night.minutes, inBed = Math.max(1, (night.end - night.start) / 60), restoring = m.tief + (m.rem ?? 0);
  const points: { label: string; y: number | null }[] = [];
  for (let t = night.start; t < night.end; t += 300) {
    points.push({ label: clock(t), y: average([0, 1, 2, 3, 4].map((i) => data.minutes.hr(t + i * 60))) });
  }
  return (
    <>
      <div className="mt-4">
        <Ring share={day.sleepScore! / 100} color="var(--color-sleep)" size={232} width={16} label={`Schlafwert ${day.sleepScore} von 100`}>
          <span className="figure text-7xl leading-none">{day.sleepScore}</span><span className="mt-1 font-medium text-soft">Schlafwert</span>
        </Ring>
      </div>
      <dl className="mt-2 grid grid-cols-3 text-center">
        {([["Geschlafen", hours(s.asleep)], ["Ziel", hours(profile.sleepGoal)], ["Im Bett", hours(inBed)]] as const).map(([k, v]) => <div key={k}><dd className="figure text-2xl">{v}</dd><dt className="text-sm text-soft">{k}</dt></div>)}
      </dl>
      <Section title="Verlauf der Nacht"><Hypnogram day={day} /></Section>
      <Section title="Schlafphasen">
        <List>
          {LANES.map(([k, name]) => { const v = m[k]; return <Row key={k} name={name} value={v === null ? "–" : hours(v)} unit={`h, ${Math.round(((v ?? 0) / inBed) * 100)} %`} meter={v === null ? undefined : (v / inBed) * 100} color={`var(--color-${k})`} />; })}
        </List>
      </Section>
      <Section title="Qualität">
        <List>
          <Row name="Schlafeffizienz" value={num(s.efficiency)} unit="%" note="Anteil der Zeit im Bett, in der du geschlafen hast" />
          <Row name="Tiefschlaf und REM" value={hours(restoring)} unit="h" note={`${Math.round((restoring / Math.max(1, s.asleep)) * 100)} % deines Schlafs`} />
          <Row name="Schlafmangel" value={day.shortfall === null ? "–" : hours(day.shortfall)} unit="h" note={day.shortfall === null ? "Ab 7 Nächten" : "Fehlen im Schnitt pro Nacht, letzte 14 Tage"} />
        </List>
      </Section>
      {points.some((p) => p.y !== null) && (
        <Section title="Puls in der Nacht">
          <LineChart label="Puls in der Nacht" points={points} color="var(--color-sleep)" format={(v) => `${num(v)} bpm`} idle={s.rhr ? `Ruhepuls ${s.rhr} bpm, die ruhigste halbe Stunde` : "Puls je fünf Minuten"}
            ticks={[0, 0.5, 1].map((p) => ({ at: Math.round(p * (points.length - 1)), text: clock(night.start + p * (night.end - night.start)) }))} />
        </Section>
      )}
      {trend}
    </>
  );
}
