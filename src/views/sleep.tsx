import { useState } from "react";
import { clock, hours, num, span } from "../lib/format";
import type { Day } from "../lib/metrics";
import type { Data, DayKey } from "../lib/model";
import type { StageKind } from "../strap/history";
import { BarChart, pulseScale, SignalChart } from "../ui/charts";
import { Empty, Insight, Value } from "../ui/parts";
import { Head, Lane, Lanes, Line, Lines, Sheet, typical } from "../ui/sheet";
import { average, Trend } from "../ui/trend";
import { before } from "./home";

const LANES: [StageKind, string][] = [["wach", "Wach"], ["leicht", "Leicht"], ["tief", "Tief"], ["rem", "REM"]];

function Hypnogram({ day, chosen }: { day: Day; chosen: StageKind | null }) {
  const { night } = day.sleep!, span = night.end - night.start, order: StageKind[] = ["wach", "rem", "leicht", "tief"];
  return (
    <div className="grid grid-cols-[3.25rem_1fr] gap-x-2">
      <div className="grid h-36 grid-rows-4 items-center text-xs text-soft caps">{order.map((k) => <span key={k}>{LANES.find((l) => l[0] === k)![1]}</span>)}</div>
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

export function SleepView({ day, days, data, today }: { day: Day; days: Map<DayKey, Day>; data: Data; today: boolean }) {
  const [chosen, setChosen] = useState<StageKind | null>(null), s = day.sleep;
  const trend = (
    <Trend title="Schlafdauer" days={days} day={day.key}>
      {(list) => {
        const avg = average(list.map((l) => l.day?.sleep?.asleep));
        return <BarChart label="Schlafdauer der letzten Nächte" max={600} ticks={[0, 240, 480]} goal={{ value: day.need, name: "Bedarf" }} format={span} axis={hours}
          idle={avg === null ? "Noch keine Nächte" : `Im Schnitt ${span(avg)}, Bedarf ${span(day.need)} gestrichelt`} bars={list.map((l) => ({ ...l, y: l.day?.sleep?.asleep ?? null, color: "var(--color-sleep)" }))} />;
      }}
    </Trend>
  );
  // Minutenwerte hält der Strap nur etwa 43 Stunden.
  if (!s) return <><Head title={today ? "Schlaf letzte Nacht" : "Schlaf in dieser Nacht"} day={day} today={today} /><div className="mt-4"><Empty>{Date.now() / 1000 - day.end < 43 * 3600 ? "Für diese Nacht liegen keine Schlafdaten vor. Verbinde den Strap, um sie abzurufen." : "Für diese Nacht liegen keine Schlafdaten vor."}</Empty></div>{trend}</>;
  const { night } = s, inBed = (night.end - night.start) / 60, p = day.sleepScore!;
  const past = before(days, day.key, 30).filter((d) => d.sleep), row = { day, past }, picked = night.stages.filter((x) => x.kind === chosen);
  const from = night.start - 1800, to = night.end + 1800, hr = data.minutes.pulse(from, to);
  const own = "var(--color-sleep)", asleep = average(past.map((d) => d.sleep!.asleep)), usual = average(past.map((d) => d.sleepScore));
  return (
    <>
      <Head title={today ? "Schlaf letzte Nacht" : "Schlaf in dieser Nacht"} day={day} today={today} aside={<p className="shrink-0 text-right"><span className="figure block text-4xl leading-none text-sleep">{p}</span><span className="mt-1 block text-sm text-soft">Schlafwert{usual !== null && `, Ø ${num(usual)}`}</span></p>} />
      <Sheet title="Schlafdauer" value={s.asleep} usual={asleep} format={span} good={1} least={1} info="Ø ist dein Schnitt der letzten 30 Tage. Der gestrichelte Bereich umfasst die mittlere Hälfte deiner Nächte. Tippe auf einen Kreis, um eine Phase in der Kurve zu sehen.">
        <div className="mt-3">{hr.length ? <SignalChart key={night.start} from={from} to={to} points={hr} scale={pulseScale(hr)} color={own} label={`Puls in der Nacht von ${clock(night.start)} bis ${clock(night.end)}`} idle="Puls in der Nacht" format={(v) => `${num(v)} bpm`} solid={[night.start, night.end]} edges={[{ time: night.start, text: clock(night.start) }, { time: night.end, text: clock(night.end) }]}
          spans={picked.map((x) => ({ ...x, color: `var(--color-${x.kind})` }))} chosen={chosen ? { color: `var(--color-${chosen})`, match: (t) => picked.some((x) => t >= x.start && t <= x.end) } : undefined} />
          : <><p className="mb-3 text-sm text-soft">Für diese Nacht liegt kein Puls je Minute vor. Du siehst den Verlauf der Phasen.</p><Hypnogram day={day} chosen={chosen} /></>}</div>
        <Lanes aside={<>Dauer<span className="figure text-xl text-ink normal-case"><Value text={span(inBed)} /></span></>}>
          {LANES.map(([k, name]) => { const min = night.minutes[k]; return <Lane key={k} name={name} color={`var(--color-${k})`} share={min === null ? null : share(day, k)} range={typical(past.map((d) => share(d, k)))} value={min === null ? "–" : span(min)} on={chosen === k} onClick={() => setChosen(chosen === k ? null : k)} />; })}
        </Lanes>
        <Lines>
          <Line {...row} name="Erholsamer Schlaf" mark="linear-gradient(135deg, var(--color-rem) 50%, var(--color-tief) 50%)" pick={(d) => d.sleep!.night.minutes.tief + (d.sleep!.night.minutes.rem ?? 0)} format={span} good={1} least={5} />
          <Line {...row} name="Einschlafdauer" mark="var(--color-wach)" pick={latency} format={span} good={-1} least={3} />
          <Line {...row} name="Wachphasen" mark="var(--color-wach)" pick={(d) => d.sleep!.night.stages.filter((x, i) => i > 0 && x.kind === "wach").length} format={(v) => num(v)} good={-1} least={1} />
          <Line {...row} name="Schlafeffizienz" mark={own} pick={(d) => d.sleep!.efficiency} format={(v) => `${num(v)}%`} good={1} least={1} />
          <Line {...row} name="Bedarf gedeckt" mark={own} pick={(d) => d.covered} format={(v) => `${num(v)}%`} good={1} least={2} />
          <Line {...row} name={today ? "Bedarf letzte Nacht" : "Bedarf in dieser Nacht"} mark={own} pick={(d) => d.need} format={span} good={-1} least={5} />
          <Line {...row} name="Schlafmangel" mark={own} pick={(d) => d.shortfall} format={span} good={-1} least={5} />
        </Lines>
      </Sheet>
      <Insight title={p >= 80 && day.need - s.asleep > 30 ? "Gute Qualität, aber zu kurz" : p >= 80 ? "Guter Schlaf" : p >= 60 ? "Mittlerer Schlaf" : "Schlechter Schlaf"}>{s.asleep >= day.need ? "Du hast deinen Schlafbedarf gedeckt." : `Dir fehlen ${span(day.need - s.asleep)} zu deinem Bedarf.${today ? " Geh heute etwas früher ins Bett." : ""}`} {night.score !== null ? `Dein Strap bewertet die Nacht mit ${p} von 100 Punkten.` : `Dauer und Unterbrechungen ergeben ${p} von 100 Punkten.`}</Insight>
      <div className="mt-8">{trend}</div>
    </>
  );
}
