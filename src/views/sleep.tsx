import type { Card } from "../lib/coach";
import { useState } from "react";
import { clock, num, span } from "../lib/format";
import { sleepPlan, type Day } from "../lib/metrics";
import { sleepVerdict } from "../lib/verdict";
import type { Data, DayKey, Profile } from "../lib/model";
import type { StageKind } from "../strap/history";
import { pulseScale, SignalChart } from "../ui/charts";
import { Empty, Value } from "../ui/parts";
import { CoachCard, Hero, Lane, Lanes, Line, Lines, Sheet, typical } from "../ui/sheet";
import { average } from "../ui/trend";
import { before } from "./home";
import { EfficiencyCard, NeedCard, RhythmCard, SleepMarks, StressCard, WeekTrends } from "./marks";

const LANES: [StageKind, string][] = [["wach", "Wach"], ["leicht", "Leicht"], ["tief", "Tief"], ["rem", "REM"]];

export function Hypnogram({ day, chosen }: { day: Day; chosen: StageKind | null }) {
  const { night } = day.sleep!, span = night.end - night.start, order: StageKind[] = ["wach", "rem", "leicht", "tief"];
  return (
    <div className="grid grid-cols-[3.25rem_1fr] gap-x-2">
      <div className="grid h-36 grid-rows-4 items-center text-sm text-soft caps">{order.map((k) => <span key={k}>{LANES.find((l) => l[0] === k)![1]}</span>)}</div>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-36 w-full" role="img" aria-label="Schlafphasen im Verlauf der Nacht">
        {[1, 2, 3].map((i) => <line key={i} x1={0} x2={100} y1={i * 10} y2={i * 10} stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />)}
        {night.stages.map((s) => <rect key={s.start} x={((s.start - night.start) / span) * 100} width={Math.max(0.3, ((s.end - s.start) / span) * 100 - 0.15)} y={order.indexOf(s.kind) * 10 + 2} height={6} fill={`var(--color-${s.kind})`} opacity={chosen && chosen !== s.kind ? 0.3 : 1} />)}
      </svg>
      <span /><div className="mt-1 flex justify-between text-sm text-soft tabular-nums"><span>{clock(night.start)}</span><span>{clock((night.start + night.end) / 2)}</span><span>{clock(night.end)}</span></div>
    </div>
  );
}

const share = (d: Day, k: StageKind) => (d.sleep!.night.minutes[k] ?? 0) / Math.max(1, (d.sleep!.night.end - d.sleep!.night.start) / 60);

/** Wachzeit vor dem ersten Schlaf. Beginnt die Nacht des Straps schon mit Schlaf, ist sie unbekannt. */
function latency(d: Day) {
  const first = d.sleep!.night.stages[0];
  return first?.kind === "wach" ? (first.end - first.start) / 60 : null;
}

export function SleepView({ day, days, data, today, profile, go, ask }: { /** Öffnet das Gespräch zu dieser Seite. */ ask: (card: Card) => void; profile: Profile; go: (to: string) => void; day: Day; days: Map<DayKey, Day>; data: Data; today: boolean }) {
  const [chosen, setChosen] = useState<StageKind | null>(null), s = day.sleep, title = today ? "Schlaf letzte Nacht" : "Schlaf in dieser Nacht";
  const trend = <WeekTrends group="schlaf" day={day} days={days} go={go} />;
  // Minutenwerte hält der Strap nur etwa 43 Stunden.
  if (!s) return <><Hero title={title} name="Schlafwert" value={null} share={null} color="var(--color-sleep)" usual={null} /><div className="mt-4"><Empty>{Date.now() / 1000 - day.end < 43 * 3600 ? "Für diese Nacht liegen keine Schlafdaten vor. Verbinde den Strap, um sie abzurufen." : "Für diese Nacht liegen keine Schlafdaten vor."}</Empty></div>{trend}</>;
  const plan = today ? sleepPlan(days, profile, data.journal, day.key) : null;
  const { night } = s, inBed = (night.end - night.start) / 60, p = day.sleepScore!;
  const past = before(days, day.key, 30).filter((d) => d.sleep), row = { day, past }, picked = night.stages.filter((x) => x.kind === chosen);
  const from = night.start - 1800, to = night.end + 1800, hr = data.minutes.pulse(from, to);
  const own = "var(--color-sleep)", asleep = average(past.map((d) => d.sleep!.asleep)), usual = average(past.map((d) => d.sleepScore));
  return (
    <>
      <Hero title={title} name="Schlafwert" value={num(p)} unit="%" share={p / 100} color={own} usual={usual === null ? null : `${num(usual)} %`} />
      <SleepMarks day={day} go={go} />
      <CoachCard {...sleepVerdict(day, plan?.bed ?? null)!} ask={ask} />
      <Sheet title="Schlafdauer" value={s.asleep} usual={asleep} count={past.length} format={span} good={1} least={1} info="Ø ist dein Schnitt der Tage davor, höchstens 30. Der gestrichelte Bereich umfasst die mittlere Hälfte deiner Nächte. Tippe auf einen Kreis, um eine Phase in der Kurve zu sehen.">
        <div className="mt-3">{hr.length ? <SignalChart flat key={night.start} from={from} to={to} points={hr} scale={pulseScale(hr)} color="var(--color-curve)" label={`Puls in der Nacht von ${clock(night.start)} bis ${clock(night.end)}`} idle="Puls in der Nacht" format={(v) => `${num(v)} bpm`} solid={[night.start, night.end]} edges={[{ time: night.start, text: clock(night.start) }, { time: night.end, text: clock(night.end) }]}
          spans={picked.map((x) => ({ ...x, color: `var(--color-${x.kind})` }))} chosen={chosen ? { color: `var(--color-${chosen})`, match: (t) => picked.some((x) => t >= x.start && t <= x.end) } : undefined} />
          : <><p className="mb-3 text-sm text-soft">Für diese Nacht liegt kein Puls je Minute vor. Du siehst den Verlauf der Phasen.</p><Hypnogram day={day} chosen={chosen} /></>}</div>
        <Lanes aside={<>Dauer<span className="figure text-xl text-ink normal-case"><Value text={span(inBed)} /></span></>}>
          {LANES.map(([k, name]) => { const min = night.minutes[k]; return <Lane key={k} name={name} color={`var(--color-${k})`} share={min === null ? null : share(day, k)} range={typical(past.map((d) => share(d, k)))} value={min === null ? "–" : span(min)} on={chosen === k} onClick={() => setChosen(chosen === k ? null : k)} />; })}
        </Lanes>
        <Lines count={past.length}>
          <Line {...row} name="Erholsamer Schlaf" mark="linear-gradient(135deg, var(--color-rem) 50%, var(--color-tief) 50%)" pick={(d) => d.sleep!.night.minutes.tief + (d.sleep!.night.minutes.rem ?? 0)} format={span} good={1} least={5} />
          <Line {...row} name="Einschlafdauer" mark="var(--color-wach)" pick={latency} format={span} good={-1} least={3} />
          <Line {...row} name="Schlafmangel" mark={own} pick={(d) => d.shortfall} format={span} good={-1} least={5} onClick={() => go("wert/mangel")} />
        </Lines>
      </Sheet>
      <NeedCard day={day} past={past} go={go} />
      <RhythmCard day={day} days={days} past={past} go={go} />
      <EfficiencyCard day={day} past={past} go={go} />
      <StressCard day={day} data={data} past={past} go={go} />
      {trend}
    </>
  );
}
