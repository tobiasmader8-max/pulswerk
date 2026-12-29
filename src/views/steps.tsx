import { useMemo } from "react";
import { clock, dayName, num, span } from "../lib/format";
import { influences } from "../lib/habits";
import { goalsOf, type Day } from "../lib/metrics";
import { shiftDay, type Data, type DayKey, type Profile } from "../lib/model";
import { recoveryBySteps, stepDay, stepsUntil } from "../lib/steps";
import { BarChart } from "../ui/charts";
import { BAND_COLOR, Card, Empty, Section, Value } from "../ui/parts";
import { RangeKey, Track, typical } from "../ui/sheet";
import { average, Trend } from "../ui/trend";
import { bandOf } from "../lib/metrics";
import { Back } from "./activities";
import { EffectRow } from "./habits";
import { before } from "./home";

const BLUE = "var(--color-strain)", WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const weekday = (d: Day) => (new Date(d.start * 1000).getDay() + 6) % 7;
const top = (values: number[], least: number) => Math.max(least, Math.ceil(Math.max(0, ...values) / 1000) * 1000);

export function StepsView({ day, days, data, profile, today, back }: { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; today: boolean; back: () => void }) {
  const v = day.steps, goal = goalsOf(profile).steps;
  const now = today ? Math.floor((Date.now() / 1000 - day.start) / 600) * 600 : null;
  const f = useMemo(() => {
    // Nur Tage, an denen der Strap überwiegend getragen wurde.
    const past = before(days, day.key, 30).filter((d) => d.steps !== null && d.seen >= 480), all = [...days.values()].filter((d) => d.steps !== null && d.key <= day.key), own = stepDay(day, data);
    const pairs = [...days.values()].flatMap((d) => { const next = d.key < day.key && d.key > shiftDay(day.key, -91) ? days.get(shiftDay(d.key, 1))?.recovery?.score : null; return next != null && d.steps !== null && d.seen >= 480 ? [{ steps: d.steps, next }] : []; });
    return {
      own, past, best: all.reduce<Day | null>((a, b) => (a && a.steps! >= b.steps! ? a : b), null), groups: recoveryBySteps(pairs),
      byNow: now === null ? null : average(past.map((d) => stepsUntil(d, data, now))), moving: average(past.map((d) => stepDay(d, data).moving)), effect: influences(days, data, day.key).find((e) => e.id === "schritte")!,
    };
  }, [day, days, data, now]);
  const usual = average(f.past.map((d) => d.steps)), range = typical(f.past.map((d) => d.steps)), most = Math.max(goal * 1.4, (range?.[1] ?? 0) * 1.3, v ?? 0);
  const word = v === null || !range ? null : v < range[0] ? "Unter deinem üblichen Bereich" : v > range[1] ? "Über deinem üblichen Bereich" : "In deinem üblichen Bereich";
  const peak = f.own.hours.indexOf(Math.max(...f.own.hours)), week = average(before(days, day.key, 7).map((d) => d.steps)), earlier = average(before(days, shiftDay(day.key, -7), 7).map((d) => d.steps));
  const reached = f.past.filter((d) => d.steps! >= goal).length, weekdays = WEEKDAYS.map((_, i) => average(f.past.filter((d) => weekday(d) === i).map((d) => d.steps)));
  const ahead = f.byNow === null || v === null ? null : v - f.byNow;
  const facts: [string, string, string][] = [
    ["In Bewegung", span(f.own.moving), f.moving === null ? "ab 60 Schritten je Minute" : `üblich ${span(f.moving)}`],
    ["Zügig gegangen", span(f.own.brisk), "ab 100 Schritten je Minute"],
    ["Aktivste Stunde", f.own.hours[peak] ? `${peak}–${peak + 1} Uhr` : "–", f.own.hours[peak] ? `${num(f.own.hours[peak])} Schritte` : ""],
    ["Längste Ruhezeit", f.own.still ? span(f.own.still.minutes) : "–", f.own.still ? `ab ${clock(f.own.still.from)} Uhr, wach` : ""],
  ];
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-4 text-center caps">Schritte</h1>
      <p className="figure mt-2 text-center text-7xl max-[350px]:text-6xl">{v === null ? "–" : num(v)}</p>
      <p className="text-center text-soft">{dayName(day.key)}, {v === null ? "keine Messung" : `${Math.round((v / goal) * 100)} % von ${num(goal)}`}</p>
      {v !== null && (
        <div className="mt-5 rounded-2xl bg-panel p-4">
          <Track share={v / most} range={range && [range[0] / most, range[1] / most]} mark={goal / most} color={BLUE} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-soft">{range ? <RangeKey>Üblich {num(range[0])} bis {num(range[1])}</RangeKey> : <span>Dein üblicher Bereich erscheint ab sieben Tagen.</span>}<span className="flex items-center gap-2"><span className="h-5 w-1 rounded-full bg-ink" aria-hidden />Ziel {num(goal)}</span></div>
          {word && <p className="mt-3 text-lg font-medium">{today && ahead !== null ? (Math.abs(ahead) < 300 ? "So viel wie sonst um diese Zeit" : `${num(Math.abs(ahead))} ${ahead > 0 ? "mehr" : "weniger"} als sonst um diese Zeit`) : word}</p>}
        </div>
      )}
      {v !== null && f.own.hours.some(Boolean) && (
        <Card className="mt-3" title="Über den Tag">
          <BarChart label="Schritte je Stunde" height={150} max={top(f.own.hours, 1000)} ticks={[0, top(f.own.hours, 1000) / 2, top(f.own.hours, 1000)]} format={(x) => num(x)} idle="Schritte je Stunde" bars={f.own.hours.map((y, i) => ({ key: String(i), tick: String(i), label: `${i} bis ${i + 1} Uhr`, y, color: BLUE }))} />
          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 border-t border-line pt-4">{facts.map(([k, x, note]) => <div key={k}><dt className="text-xs text-soft caps">{k}</dt><dd className="figure mt-0.5 text-2xl"><Value text={x} /></dd><dd className="text-sm text-soft">{note}</dd></div>)}</dl>
        </Card>
      )}

      <Section title="Schritte und Erholung">
        <div className="rounded-2xl bg-panel p-4">
          {f.effect.diff ? <ul><EffectRow e={f.effect} more /></ul> : <p className="text-soft">Für einen Vergleich braucht es fünf Tage mit und fünf ohne {num(10000)} Schritte, jeweils mit einer Erholung am Morgen danach.</p>}
          {f.groups.length > 1 && (
            <><p className="mt-5 border-t border-line pt-4 text-sm text-soft">Erholung am Morgen danach, im Schnitt</p>
              <ul className="mt-2 space-y-3">{f.groups.map((g) => <li key={g.from}><p className="flex items-baseline justify-between gap-3"><span>{g.to === Infinity ? `Ab ${num(g.from)}` : g.from ? `${num(g.from)} bis ${num(g.to)}` : `Unter ${num(g.to)}`}<span className="ml-2 text-sm text-soft">{g.days} Tage</span></span><span className="figure text-xl">{num(g.recovery)}%</span></p><Track className="mt-0.5" share={g.recovery / 100} color={BAND_COLOR[bandOf(g.recovery)]} /></li>)}</ul></>
          )}
          <p className="mt-4 text-sm text-soft">Aus den letzten 90 Tagen. Ein Zusammenhang ist kein Beweis, an Tagen mit vielen Schritten ist oft auch sonst mehr los.</p>
        </div>
      </Section>

      <div className="mt-8"><Trend title="Verlauf" days={days} day={day.key}>{(list) => {
        const y = list.map((l) => l.day?.steps ?? null), avg = average(y);
        if (avg === null) return <Empty>In diesem Zeitraum gibt es keine Werte.</Empty>;
        const max = top([goal, ...y.map((x) => x ?? 0)], 10000);
        return <BarChart label="Schritte der letzten Tage" max={max} ticks={[0, max / 2, max]} format={(x) => num(x)} goal={{ value: goal, name: "Ziel" }} idle={`Im Schnitt ${num(avg)}, Ziel gestrichelt`} bars={list.map((l, i) => ({ ...l, y: y[i], color: BLUE }))} />;
      }}</Trend></div>
      {f.past.length >= 7 && (
        <Card className="mt-3" title="Deine letzten 30 Tage">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-4">{([["Schnitt", num(usual!), ""], ["Ziel erreicht", `${reached}`, `von ${f.past.length} Tagen`], ["Letzte 7 Tage", week === null ? "–" : num(week), week === null || earlier === null ? "" : `davor ${num(earlier)}`], ["Dein Rekord", f.best ? num(f.best.steps!) : "–", f.best ? dayName(f.best.key) : ""]] as const).map(([k, x, note]) => <div key={k}><dt className="text-xs text-soft caps">{k}</dt><dd className="figure mt-0.5 text-2xl">{x}</dd><dd className="text-sm text-soft">{note}</dd></div>)}</dl>
          <div className="mt-5 border-t border-line pt-3"><BarChart label="Schritte je Wochentag im Schnitt" height={140} max={top(weekdays.map((x) => x ?? 0), 10000)} ticks={[0, top(weekdays.map((x) => x ?? 0), 10000)]} format={(x) => num(x)} idle="Im Schnitt je Wochentag" bars={weekdays.map((y, i) => ({ key: WEEKDAYS[i], tick: WEEKDAYS[i], label: WEEKDAYS[i], y, color: BLUE }))} /></div>
        </Card>
      )}
      <p className="mt-4 text-sm text-soft">Der Strap zählt am Arm. Beim Radfahren oder mit ruhigen Armen zählt er weniger, als du dich bewegst.</p>
    </>
  );
}
