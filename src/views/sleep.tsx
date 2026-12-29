import { BedDouble, Gauge, Moon, Sparkles, Star } from "lucide-react";
import { clock, hours, num } from "../lib/format";
import { sleepScore, type Day } from "../lib/metrics";
import type { Data, DayKey } from "../lib/model";
import type { StageKind } from "../strap/history";
import { BarChart, LineChart } from "../ui/charts";
import { Arrow, Card, Empty, Events, Insight, Section, Stat } from "../ui/parts";
import { average, Trend } from "../ui/trend";
import { before } from "./home";

const LANES: [StageKind, string][] = [["wach", "Wach"], ["leicht", "Leicht"], ["tief", "Tief"], ["rem", "REM"]];

function Hypnogram({ day }: { day: Day }) {
  const { night } = day.sleep!, span = night.end - night.start, order: StageKind[] = ["wach", "rem", "leicht", "tief"];
  return (
    <div className="grid grid-cols-[3.25rem_1fr] gap-x-2">
      <div className="grid h-36 grid-rows-4 items-center text-xs text-soft caps">{order.map((k) => <span key={k}>{LANES.find((l) => l[0] === k)![1]}</span>)}</div>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-36 w-full" role="img" aria-label="Schlafphasen im Verlauf der Nacht">
        {[1, 2, 3].map((i) => <line key={i} x1={0} x2={100} y1={i * 10} y2={i * 10} stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />)}
        {night.stages.map((s) => <rect key={s.start} x={((s.start - night.start) / span) * 100} width={Math.max(0.3, ((s.end - s.start) / span) * 100 - 0.15)} y={order.indexOf(s.kind) * 10 + 2} height={6} fill={`var(--color-${s.kind})`} />)}
      </svg>
      <span /><div className="mt-1 flex justify-between text-sm text-soft tabular-nums"><span>{clock(night.start)}</span><span>{clock((night.start + night.end) / 2)}</span><span>{clock(night.end)}</span></div>
    </div>
  );
}

/** Mittlere Hälfte der letzten Nächte, ab sieben Nächten. */
function typical(values: number[]) {
  if (values.length < 7) return null;
  const s = [...values].sort((a, b) => a - b), at = (p: number) => s[Math.round(p * (s.length - 1))];
  return [at(0.25), at(0.75)] as const;
}
const share = (d: Day, k: StageKind) => (d.sleep!.night.minutes[k] ?? 0) / Math.max(1, (d.sleep!.night.end - d.sleep!.night.start) / 60);

export function SleepView({ day, days, data, go }: { day: Day; days: Map<DayKey, Day>; data: Data; go: (to: string) => void }) {
  const s = day.sleep;
  const trend = (
    <Trend title="Schlafdauer" days={days} day={day.key}>
      {(list) => {
        const avg = average(list.map((l) => l.day?.sleep?.asleep));
        return <BarChart label="Schlafdauer der letzten Nächte" max={600} ticks={[0, 240, 480]} goal={{ value: day.need, name: "Bedarf" }} format={(v) => `${hours(v)} h`}
          idle={avg === null ? "Noch keine Nächte" : `Im Schnitt ${hours(avg)} h, Bedarf ${hours(day.need)} h gestrichelt`} bars={list.map((l) => ({ ...l, y: l.day?.sleep?.asleep ?? null, color: "var(--color-sleep)" }))} />;
      }}
    </Trend>
  );
  if (!s) return <><div className="mt-8"><Empty>Für diese Nacht liegen keine Schlafdaten vor. Verbinde den Strap, um sie abzurufen.</Empty></div>{trend}</>;
  const { night } = s, inBed = (night.end - night.start) / 60, restoring = night.minutes.tief + (night.minutes.rem ?? 0), p = day.performance!;
  const past = before(days, day.key, 30).filter((d) => d.sleep), usual = (pick: (d: Day) => number | null) => average(past.map(pick));
  const deep = (d: Day) => d.sleep!.night.minutes.tief + (d.sleep!.night.minutes.rem ?? 0), quality = (d: Day) => sleepScore(d.sleep!, 480);
  const points: { label: string; y: number | null }[] = [];
  for (let t = night.start; t < night.end; t += 180) points.push({ label: clock(t), y: average([0, 1, 2].map((i) => data.minutes.hr(t + i * 60))) });
  const stat = (name: string, icon: typeof Moon, pick: (d: Day) => number | null, format: (v: number) => string, good: 1 | -1, least: number) => { const v = pick(day), u = usual(pick); return <Stat icon={icon} name={name} value={v === null ? "–" : format(v)} usual={u === null ? undefined : format(u)} arrow={v !== null && u !== null && <Arrow value={v} usual={u} good={good} least={least} />} />; };
  const longest = usual((d) => d.sleep!.asleep), restUsual = usual(deep);
  return (
    <>
      <h1 className="mt-9 text-center text-lg leading-tight caps">Schlaf&shy;leistung</h1>
      <div className="relative mt-3 pb-1">
        <p className="figure text-center text-8xl leading-none" aria-label={`${p} Prozent`}>{p}<span className="text-5xl">%</span></p>
        <span className="absolute top-11 left-[15%] h-20 w-[13%] rounded-tl-lg border-t-2 border-l-2 border-dashed border-sleep" aria-hidden />
        <span className="absolute top-11 right-[15%] h-20 w-[13%] rounded-tr-lg border-t-2 border-r-2 border-dashed border-gut" aria-hidden />
        <dl className="mt-9 flex justify-between">
          {([["Geschlafen", s.asleep, "text-sleep border-sleep"], ["Bedarf", day.need, "text-gut border-gut"]] as const).map(([name, v, look]) => <div key={name} className={`flex w-[38%] flex-col-reverse items-center gap-2 ${look}`}><dt className={`rounded-full border-2 px-3.5 py-1.5 text-sm caps ${look}`}>{name}</dt><dd className="figure text-5xl">{hours(v)}</dd></div>)}
        </dl>
      </div>
      <Insight title={p >= 85 ? "Guter Schlaf" : p >= 70 ? "Etwas zu kurz" : "Zu wenig Schlaf"}>{p >= 85 ? "Du hast fast deinen ganzen Schlafbedarf gedeckt." : `Dir fehlen ${hours(day.need - s.asleep)} Stunden zu deinem Bedarf. Geh heute etwas früher ins Bett.`} {restUsual !== null && Math.abs(restoring - restUsual) > 15 && `Dein Tiefschlaf und REM ${restoring > restUsual ? "lagen über" : "lagen unter"} dem Üblichen.`}</Insight>

      <Section title="Die Nacht">
        <Events day={day} go={go} workouts={false} />
        <div className="mt-5 grid grid-cols-2 gap-3">
          {([["Geschlafen", s.asleep, longest, "text-sleep"], ["Erholsam", restoring, restUsual, ""]] as const).map(([name, v, u, look]) => <div key={name}><p className={`figure flex items-center gap-2 text-4xl ${look}`}>{hours(v)}{u !== null && <span className="flex items-center gap-1 rounded-md bg-raised px-1.5 py-0.5 text-sm text-ink"><Arrow value={v} usual={u} good={1} least={1} />{hours(u)}</span>}</p><p className="mt-1 text-sm text-soft caps">{name}</p></div>)}
        </div>
        {points.some((x) => x.y !== null) && <div className="mt-4"><LineChart label="Puls in der Nacht" height={200} points={points} color="var(--color-sleep)" format={(v) => `${num(v)} bpm`} idle={s.rhrMeasured ? `Puls, Ruhepuls ${s.rhr} bpm` : "Puls in der Nacht"} ticks={[0, 0.5, 1].map((x) => ({ at: Math.round(x * (points.length - 1)), text: clock(night.start + x * (night.end - night.start)) }))} /></div>}
      </Section>

      <div className="mt-6 mb-3 flex items-center justify-between text-sm text-soft caps"><span className="flex items-center gap-2"><span className="h-5 w-4 border-x-2 border-dashed border-ink/60 bg-ink/15" aria-hidden />Üblicher Bereich</span><span>Im Bett <span className="figure text-ink">{hours(inBed)}</span></span></div>
      <ul className="space-y-2">
        {LANES.map(([k, name]) => {
          const min = night.minutes[k], v = share(day, k), range = typical(past.map((d) => share(d, k)));
          return (
            <li key={k} className="rounded-xl bg-panel px-4 py-3">
              <p className="flex items-baseline gap-2.5 text-sm caps">{name}<span className="tabular-nums" style={{ color: `var(--color-${k})` }}>{min === null ? "" : `${Math.round(v * 100)} %`}</span><span className="figure ml-auto text-xl">{min === null ? "–" : hours(min)}</span></p>
              <div className="relative mt-2 h-6"><span className="absolute inset-x-0 inset-y-0.5 hatch" /><span className="absolute inset-y-0.5 left-0 rounded-xs" style={{ width: `${v * 100}%`, background: `var(--color-${k})` }} />{range && <span className="absolute inset-y-0 border-x-2 border-dashed border-ink/80 bg-ink/20" style={{ left: `${range[0] * 100}%`, width: `max(8px, ${(range[1] - range[0]) * 100}%)` }} />}</div>
              {range && <p className="sr-only">üblich {Math.round(range[0] * 100)} bis {Math.round(range[1] * 100)} Prozent</p>}
            </li>
          );
        })}
      </ul>
      <Card title="Verlauf der Phasen" className="mt-3"><Hypnogram day={day} /></Card>

      <Section title="Schlafwerte" aside={<span className="text-xs text-soft caps">Zu 30 Tagen</span>}>
        <div className="space-y-2">
          {stat("Effizienz", Gauge, (d) => d.sleep!.efficiency, (v) => `${num(v)}%`, 1, 1)}
          {stat("Erholsamer Schlaf", Sparkles, deep, hours, 1, 5)}
          {stat("Im Bett", BedDouble, (d) => (d.sleep!.night.end - d.sleep!.night.start) / 60, hours, 1, 10)}
          {stat("Schlafmangel", Moon, (d) => d.shortfall, hours, -1, 5)}
          {night.score !== null && stat("Wert des Straps", Star, quality, (v) => num(v), 1, 2)}
        </div>
        <p className="mt-3 text-sm text-soft">Der Bedarf ist dein Schlafziel plus ein Teil dessen, was zuletzt fehlte. Schlafmangel ist der Schnitt pro Nacht aus 14 Tagen.</p>
      </Section>
      {trend}
    </>
  );
}
