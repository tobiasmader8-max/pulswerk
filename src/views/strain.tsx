import type { Card as Reading } from "../lib/coach";
import { useMemo, useState } from "react";
import { exact, num, timer } from "../lib/format";
import { profileAt, pulseCurve, restingOf, strainTarget, zoneBounds, zoneOf, zoneRange, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { pulseScale, SignalChart, zoneSteps, type Signal } from "../ui/charts";
import { progressOf } from "../lib/progress";
import { adviceFor } from "../lib/rest";
import { ColumnChart } from "../ui/columns";
import { Card, Empty, Events, Section, Value } from "../ui/parts";
import { CoachCard, Hero, Lane, Lanes, Line, Lines, RangeKey, Sheet, Track, typical } from "../ui/sheet";
import { average } from "../ui/trend";
import { before } from "./home";
import { KeyRows, WeekTrends } from "./marks";

const zoneColor = (z: number) => `var(--color-zone${z})`;
/** Stunden und Minuten groß, Sekunden klein dahinter. */
export function Exact({ minutes }: { minutes: number }) { const t = Math.round(minutes * 60), two = (v: number) => String(v).padStart(2, "0"); return <>{Math.floor(t / 3600)}:{two(Math.floor(t / 60) % 60)}<span className="text-[0.7em] font-medium text-soft">:{two(t % 60)}</span></>; }

/** Jede Zone eine Karte mit Balken, auch wenn sie leer blieb. Antippen hebt die Zone in der Kurve hervor. `usual`: Zonen früherer Aktivitäten derselben Sportart. */
export function Zones({ name, zones, usual, profile, active, chosen, choose }: { /** Sportart. */ name: string; zones: number[]; usual: number[][]; profile: Profile; /** Dauer in Minuten. */ active: number; chosen: number | null; choose: (z: number | null) => void }) {
  const share = (list: number[], z: number) => list[z] / Math.max(1, list.reduce((a, b) => a + b, 0)), first = zoneRange(1, profile)[0];
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-soft"><span>{usual.length >= SOME ? <RangeKey>Üblich bei {name}</RangeKey> : `Üblicher Bereich ab der ${SOME + 1}. Aktivität ${name}`}</span><span className="caps">Dauer <b className="figure text-base text-ink"><Exact minutes={active} /></b></span></div>
      <ul className="space-y-2">
        {[5, 4, 3, 2, 1, ...(zones[0] > 0 ? [0] : [])].map((z) => {
          const [lo, hi] = z ? zoneRange(z, profile) : [0, first], range = typical(usual.map((u) => share(u, z)), SOME), mean = usual.length >= SOME ? average(usual.map((u) => u[z])) : null, none = zones[z] * 60 < 0.5, on = chosen === z, card = "block w-full rounded-xl px-4 pt-2.5 pb-3 text-left";
          const inner = <>
            <span className={`flex items-baseline gap-x-2.5 text-sm caps ${none ? "text-soft" : ""}`}>Zone {z}<span className="font-medium tracking-normal text-soft normal-case tabular-nums">{z ? `${lo}–${hi}` : `unter ${first}`} bpm</span><span className="figure text-base" style={{ color: none ? undefined : z ? zoneColor(z) : "var(--color-ink)" }}>{Math.round(share(zones, z) * 100)}%</span><span className="figure ml-auto text-xl normal-case"><Exact minutes={zones[z]} /></span></span>
            <Track className="mt-1" share={none ? null : share(zones, z)} range={range} color={z ? zoneColor(z) : "var(--color-ink)"} />
            {range && <span className="sr-only">üblich {Math.round(range[0] * 100)} bis {Math.round(range[1] * 100)} Prozent</span>}
            {mean !== null && <span className="mt-1 flex justify-between text-sm text-soft"><span>Im Schnitt</span><span className="figure"><Exact minutes={mean} /></span></span>}
          </>;
          return <li key={z}>{none ? <div className={`${card} bg-panel`}>{inner}</div> : <button type="button" aria-pressed={on} className={`${card} ${on ? "bg-raised" : "bg-panel"}`} onClick={() => choose(on ? null : z)}>{inner}</button>}</li>;
        })}
      </ul>
    </>
  );
}
/** Ab so vielen früheren Aktivitäten derselben Sportart gibt es einen Vergleich. */
const SOME = 3;

/** Minutenwerte des Tages, während Aktivitäten ersetzt durch die genaueren Werte der Aufzeichnung. */
function finePulse(minutes: Signal, day: Day): Signal {
  const fine = day.workouts.filter(({ workout: w }) => w.hr.length).map(({ workout: w, stats }) => { const c = pulseCurve(w, stats.hr); return { w, points: c.values.flatMap((v, i): Signal => (v === null ? [] : [[w.start + i * c.step, v]])) }; });
  return [...minutes.filter(([t]) => !fine.some(({ w }) => t >= w.start && t < w.end)), ...fine.flatMap((f) => f.points.filter(([t]) => t >= day.start && t < day.end))].sort((a, b) => a[0] - b[0]);
}

const total = (d: Day) => d.zones.slice(1).reduce((n, z) => n + z, 0);

export function StrainView({ day, days, data, profile: now, go, today, ask }: { /** Öffnet das Gespräch zu dieser Seite. */ ask: (card: Reading) => void; day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; go: (to: string) => void; today: boolean }) {
  // Alte Tage zeigen die Zonen, mit denen sie gerechnet sind.
  const profile = profileAt(now, day.key);
  const [chosen, setChosen] = useState<number | null>(null), score = day.recovery?.score ?? null, advice = useMemo(() => (today ? adviceFor(day, days, Date.now() / 1000) : null), [today, day, days]), target = advice ? advice.target : score === null ? null : strainTarget(score, day.key, days), v = day.strain;
  const past = before(days, day.key, 30).filter((d) => d.strain !== null), row = { day, past }, bounds = zoneBounds(profile), range = chosen === null ? null : zoneRange(chosen, profile);
  const hr = useMemo(() => finePulse(data.minutes.pulse(day.start, day.end - 60), day), [data, day]), blue = "var(--color-strain)", usual = average(past.map((d) => d.strain));
  const peak = (d: Day) => Math.max(0, ...data.minutes.pulse(d.start, d.end - 60).map((p) => p[1]), ...d.workouts.map((w) => w.stats.peak ?? 0)) || null;
  return (
    <>
      <Hero title={today ? "Belastung heute" : "Belastung an diesem Tag"} name="Belastung" value={v === null ? null : num(v, 1)} share={v === null ? null : v / 21} color={blue} target={target ? [target[0] / 21, target[1] / 21] : undefined} usual={usual === null ? null : num(usual, 1)} />
      <KeyRows ids={["zonen13", "zonen45", "kraft", "steps"]} day={day} days={days} past={past} today={today} go={go} />
      {advice ? <CoachCard title={advice.title} text={advice.text} ask={ask} /> : target && v !== null && <CoachCard title={v < target[0] ? "Unter dem Ziel" : v <= target[1] ? "Im Zielbereich" : "Über dem Ziel"} text={`Zu deiner Erholung an diesem Tag passte eine Belastung von ${target[0]} bis ${target[1]}.`} ask={ask} />}
      <Section title={today ? "Heutige Aktivitäten" : "Aktivitäten"}>{day.workouts.length ? <Events day={day} go={go} sleep={false} /> : <Empty>An diesem Tag gibt es keine Aufzeichnung.</Empty>}</Section>
      <WeekTrends group="belastung" day={day} days={days} go={go} />
      <ProgressCard day={day} days={days} />
      <div className="mt-9"><Sheet title="Puls und Zonen" usual={null} format={(x) => num(x, 1)} good={0} least={0.5} info="Die Belastung geht von 0 bis 21 und wächst mit Puls und Dauer. In den Zonen zählen Trainings und Minuten, in denen dein Puls bei Bewegung oder länger erhöht ist. Der gestrichelte Bereich umfasst die mittlere Hälfte der letzten 30 Tage. Tippe auf einen Kreis, um eine Zone in der Kurve zu sehen.">
        <div className="mt-3">{hr.length > 1 ? <SignalChart key={day.key} from={day.start} to={day.end} points={hr} scale={pulseScale(hr)} color="var(--color-curve)" label="Puls über den Tag" idle={day.workouts.length ? "Puls über den Tag, Aktivitäten hinterlegt" : "Puls über den Tag"} format={(x) => `${num(x)} bpm`}
          edges={[]} hoursAt={[0, 0.25, 0.5, 0.75, 1].map((p) => day.start + p * (day.end - day.start))} spans={day.workouts.map(({ workout: w }) => ({ start: w.start, end: Math.min(w.end, day.end), color: "#fff" }))}
          band={range ?? undefined} steps={zoneSteps(bounds)} chosen={range ? { color: zoneColor(chosen!), match: (_, x) => zoneOf(x, bounds) === chosen } : undefined} /> : <p className="grid min-h-32 place-content-center text-center text-soft">Für diesen Tag liegt kein Puls je Minute vor.</p>}</div>
        <Lanes aside={<>Dauer<span className="figure text-xl text-ink normal-case"><Value text={exact(total(day))} /></span></>}>
          {[5, 4, 3, 2, 1].map((z) => { const of = (d: Day) => (total(d) ? d.zones[z] / total(d) : 0), [lo, hi] = zoneRange(z, profile); return <Lane key={z} name={`Zone ${z}`} note={`${lo}–${hi}`} color={zoneColor(z)} share={total(day) ? of(day) : null} range={typical(past.filter(total).map(of))} value={exact(day.zones[z])} on={chosen === z} onClick={() => setChosen(chosen === z ? null : z)} />; })}
        </Lanes>
        <Lines count={past.length}>
          {target && <li className="flex min-h-18 items-center gap-3"><span className="size-4 shrink-0 rounded-xs bg-field" aria-hidden /><span className="flex-1 text-sm caps">Zielbereich</span><span className="figure text-xl">{target[0] ? `${target[0]}–${target[1]}` : `bis ${target[1]}`}</span></li>}
          <Line {...row} name="Höchster Puls" mark={blue} pick={peak} format={(x) => num(x)} good={0} least={3} />
        </Lines>
      </Sheet></div>
    </>
  );
}

const MONTH = (key: string, month: "short" | "long") => new Date(`${key}-15T12:00`).toLocaleDateString("de-DE", { month }).replace(".", "");
/** Tempo und Watt bei gleichem Puls, je Monat ein Punkt. Dieselbe Linie wie bei allen anderen Werten. */
function ProgressCard({ day, days }: { day: Day; days: Map<DayKey, Day> }) {
  const list = useMemo(() => progressOf(days, day.key, restingOf([...days.values()].filter((d) => d.key <= day.key).flatMap((d) => d.sleep ?? []))), [days, day.key]);
  if (!list.length) return <Card title="Fortschritt bei gleichem Puls" className="mt-3"><p className="text-soft">Hier siehst du je Monat, wie schnell du bei gleichem Puls läufst oder wie viel Watt du trittst. Dafür braucht es Läufe mit GPS oder Fahrten mit Leistungsmessung, in denen du mindestens einige Minuten gleichmäßig unterwegs bist.</p></Card>;
  return <>{list.map(({ kind, pulse, months }) => {
    const run = kind === "lauf", known = months.filter((m) => m.value !== null), now = known.at(-1)!, was = known.at(-2), values = known.map((m) => m.value!), low = Math.min(...values), high = Math.max(...values), show = (v: number) => (run ? timer(Math.round(v)) : num(v)), unit = run ? "min/km" : "Watt";
    const step = (run ? [10, 15, 30, 60, 120] : [5, 10, 20, 50, 100]).find((x) => (high - low) / x <= 3) ?? 120, min = Math.max(0, Math.floor(low / step - 0.6) * step), max = Math.ceil(high / step + 0.6) * step, gap = was ? Math.round(now.value!) - Math.round(was.value!) : 0;
    return <Card key={kind} title={`${run ? "Lauftempo" : "Watt auf dem Rad"} bei ${pulse} bpm`} className="mt-3">
      <p className="mb-4 text-soft"><span className="figure mr-1.5 text-3xl text-ink">{show(now.value!)}</span>{unit} im {MONTH(now.key, "long")}. {!was ? "Ab dem zweiten Monat siehst du, wie es sich verändert." : gap ? `${run ? `${Math.abs(gap)} Sekunden ${gap < 0 ? "schneller" : "langsamer"}` : `${Math.abs(gap)} Watt ${gap > 0 ? "mehr" : "weniger"}`} als im ${MONTH(was.key, "long")}.` : `Gleich wie im ${MONTH(was.key, "long")}.`}</p>
      <ColumnChart plain flat label={`${run ? "Tempo" : "Leistung"} bei ${pulse} Schlägen je Monat`} min={min} max={max} down={run} ticks={Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step)} axis={show} lit={now.key}
        columns={months.map((m) => ({ key: m.key, tick: MONTH(m.key, "short"), label: MONTH(m.key, "long"), text: m.value === null ? null : `${show(m.value)} ${unit}` }))} tracks={[{ name: "bei gleichem Puls", color: "var(--color-curve)", values: months.map((m) => m.value), format: show }]} />
      <p className="mt-3 text-sm text-soft">{run ? "Höher heißt schneller." : "Höher heißt mehr Leistung."} Gezählt werden nur gleichmäßige Abschnitte{run ? ", Steigungen sind eingerechnet" : ""}. Hitze, Müdigkeit und Koffein verschieben den Puls, achte darum auf mehrere Monate.</p>
    </Card>;
  })}</>;
}
