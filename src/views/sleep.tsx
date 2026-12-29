import { Info } from "lucide-react";
import { useState } from "react";
import { clock, dayName, hours, num } from "../lib/format";
import type { Day } from "../lib/metrics";
import type { Data, DayKey } from "../lib/model";
import type { StageKind } from "../strap/history";
import { BarChart, NightChart } from "../ui/charts";
import { Arrow, Empty, Insight } from "../ui/parts";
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

/** Mittlere Hälfte der letzten Nächte, ab sieben Nächten. */
function typical(values: number[]) {
  if (values.length < 7) return null;
  const s = [...values].sort((a, b) => a - b), at = (p: number) => s[Math.round(p * (s.length - 1))];
  return [at(0.25), at(0.75)] as const;
}
const share = (d: Day, k: StageKind) => (d.sleep!.night.minutes[k] ?? 0) / Math.max(1, (d.sleep!.night.end - d.sleep!.night.start) / 60);

/** Wachzeit vor dem ersten Schlaf. Beginnt die Nacht des Straps schon mit Schlaf, ist sie unbekannt. */
function latency(d: Day) {
  const first = d.sleep!.night.stages[0];
  return first?.kind === "wach" ? (first.end - first.start) / 60 : null;
}

export function SleepView({ day, days, data, today }: { day: Day; days: Map<DayKey, Day>; data: Data; today: boolean }) {
  const [chosen, setChosen] = useState<StageKind | null>(null), [info, setInfo] = useState(false), s = day.sleep;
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
  const { night } = s, inBed = (night.end - night.start) / 60, p = day.performance!;
  const past = before(days, day.key, 30).filter((d) => d.sleep), usual = (pick: (d: Day) => number | null) => average(past.map(pick));
  const from = night.start - 1800, hr = Array.from({ length: Math.round((night.end - night.start) / 60) + 61 }, (_, i) => data.minutes.hr(from + i * 60)), measured = hr.some((v) => v !== null);
  const line = (name: string, mark: string, pick: (d: Day) => number | null, format: (v: number) => string, good: 1 | -1, least: number) => {
    const v = pick(day), u = usual(pick);
    return (
      <li className="flex min-h-18 items-center gap-3">
        <span className="size-4 shrink-0 rounded-xs" style={{ background: mark }} aria-hidden /><span className="flex-1 text-sm caps">{name}</span>
        {v !== null && u !== null && <Arrow value={v} usual={u} good={good} least={least} />}
        <span className="figure text-right"><span className="block text-2xl leading-tight">{v === null ? "–" : format(v)}</span>{u !== null && <span className="block text-sm text-soft"><span className="sr-only">üblich </span>{format(u)}</span>}</span>
      </li>
    );
  };
  const own = "var(--color-sleep)", asleep = usual((d) => d.sleep!.asleep);
  return (
    <>
      <div className="mt-6"><h1 className="text-2xl font-medium">{today ? "Schlaf letzte Nacht" : "Schlaf in dieser Nacht"}</h1><p className="text-soft"><span className="text-ink">{today ? "Heute" : dayName(day.key)}</span> und die 30 Tage davor</p></div>
      <section className="mt-4 rounded-2xl bg-panel p-4">
        <div className="flex items-center justify-between"><h2 className="text-sm caps">Schlafdauer</h2><button type="button" className="-m-2.5 grid size-11 place-items-center text-soft" aria-label="Erklärung" aria-expanded={info} onClick={() => setInfo(!info)}><Info className="size-6" /></button></div>
        <p className="figure mt-1 flex items-center gap-3 text-5xl leading-none">{hours(s.asleep)}{asleep !== null && <Arrow value={s.asleep} usual={asleep} good={1} least={1} />}</p>
        {asleep !== null && <p className="figure mt-1 text-soft"><span className="sr-only">üblich </span>{hours(asleep)}</p>}
        {info && <p className="mt-3 text-soft">Kleine Zahlen sind dein Schnitt der letzten 30 Tage. Der gestrichelte Bereich umfasst die mittlere Hälfte deiner Nächte. Tippe auf einen Kreis, um eine Phase in der Kurve zu sehen.</p>}
        <div className="mt-3">{measured ? <NightChart key={night.start} from={from} start={night.start} end={night.end} hr={hr} stages={night.stages} chosen={chosen} /> : <><p className="mb-3 text-sm text-soft">Für diese Nacht liegt kein Puls je Minute vor. Du siehst den Verlauf der Phasen.</p><Hypnogram day={day} chosen={chosen} /></>}</div>

        <div className="mt-5 flex items-center justify-between border-t border-line pt-5 text-sm text-soft caps"><span className="flex items-center gap-2.5"><span className="h-5 w-5 border-x-2 border-dashed border-ink/60 bg-ink/15" aria-hidden />Üblicher Bereich</span><span className="flex items-baseline gap-2">Dauer<span className="figure text-xl text-ink">{hours(inBed)}</span></span></div>
        <ul className="mt-3 space-y-3">
          {LANES.map(([k, name]) => {
            const min = night.minutes[k], v = share(day, k), range = typical(past.map((d) => share(d, k))), on = chosen === k;
            return (
              <li key={k}>
                <button type="button" aria-pressed={on} className="block w-full text-left" onClick={() => setChosen(on ? null : k)}>
                  <span className="flex min-h-11 items-center gap-2.5 text-sm caps"><span className="mr-1 grid size-8 place-items-center rounded-full border-[2.5px] border-ink">{on && <span className="size-4.5 rounded-full" style={{ background: `var(--color-${k})` }} />}</span>{name}<span className="figure text-base" style={{ color: `var(--color-${k})` }}>{min === null ? "" : `${Math.round(v * 100)}%`}</span><span className="figure ml-auto text-xl">{min === null ? "–" : hours(min)}</span></span>
                  <span className="relative mt-1 block h-7" aria-hidden><span className="absolute inset-x-0 inset-y-1 rounded-md hatch" /><span className="absolute inset-y-1 left-0 rounded-md" style={{ width: `${v * 100}%`, background: `var(--color-${k})` }} />{range && <span className="absolute inset-y-0 border-x-2 border-dashed border-ink/80 bg-ink/20" style={{ left: `${range[0] * 100}%`, width: `max(8px, ${(range[1] - range[0]) * 100}%)` }} />}</span>
                  {range && <span className="sr-only">üblich {Math.round(range[0] * 100)} bis {Math.round(range[1] * 100)} Prozent</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <ul className="mt-5 border-t border-line pt-2">
          {line("Erholsamer Schlaf", "linear-gradient(135deg, var(--color-rem) 50%, var(--color-tief) 50%)", (d) => d.sleep!.night.minutes.tief + (d.sleep!.night.minutes.rem ?? 0), hours, 1, 5)}
          {line("Einschlafdauer", "var(--color-wach)", latency, hours, -1, 3)}
          {line("Wachphasen", "var(--color-wach)", (d) => d.sleep!.night.stages.filter((x, i) => i > 0 && x.kind === "wach").length, (v) => num(v), -1, 1)}
          {line("Schlafeffizienz", own, (d) => d.sleep!.efficiency, (v) => `${num(v)}%`, 1, 1)}
          {line("Schlafleistung", own, (d) => d.performance, (v) => `${num(v)}%`, 1, 2)}
          {line("Schlafbedarf", own, (d) => d.need, hours, -1, 5)}
          {line("Schlafmangel", own, (d) => d.shortfall, hours, -1, 5)}
          {night.score !== null && line("Wert des Straps", own, (d) => d.sleep!.night.score, (v) => num(v), 1, 2)}
        </ul>
      </section>
      <Insight title={p >= 85 ? "Guter Schlaf" : p >= 70 ? "Etwas zu kurz" : "Zu wenig Schlaf"}>{p >= 85 ? "Du hast fast deinen ganzen Schlafbedarf gedeckt." : `Dir fehlen ${hours(day.need - s.asleep)} Stunden zu deinem Bedarf.${today ? " Geh heute etwas früher ins Bett." : ""}`} Der Bedarf ist dein Schlafziel plus ein Teil dessen, was zuletzt fehlte.</Insight>
      <div className="mt-8">{trend}</div>
    </>
  );
}
