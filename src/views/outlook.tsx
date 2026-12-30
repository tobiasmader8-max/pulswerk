import { Activity, ArrowRight, ChevronDown, ChevronRight, Lightbulb, Moon, Sparkles, type LucideIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { briefing, type Step } from "../lib/briefing";
import { BAD_KEY } from "../lib/coach";
import { itemsOf } from "../lib/activities";
import { fallText } from "../lib/cooldown";
import { clock, dayName, hours, num, span } from "../lib/format";
import { bandOf, zoneBounds, type Day } from "../lib/metrics";
import { dayKey, shiftDay, type Data, type DayKey, type Profile } from "../lib/model";
import { nightOver, SETTLE, worthwhile, type Point } from "../lib/readings";
import { dayOver } from "../lib/rest";
import { nameOf } from "../lib/sports";
import { SignalChart, zoneColor, zoneSteps } from "../ui/charts";
import { Arrow, BAND_COLOR, Empty, OpenCard, Ring, secondary, Section, SportIcon, Value } from "../ui/parts";
import { NORMAL, RangeKey, Track, vitalLook, vitalShare } from "../ui/sheet";
import { average } from "../ui/trend";
import { usePulse } from "./activities";
import { before, METRICS, vitalsOf } from "./home";
import { TrendCard } from "./marks";
import { AiNote, Points, useNight, useWorkout, type Shown } from "./readings";
import { Hypnogram } from "./sleep";

type Source = { days: Map<DayKey, Day>; data: Data; profile: Profile; demo: boolean };
const STEP: Record<Step["id"], [LucideIcon, string]> = { training: [Activity, "var(--color-strain)"], schlaf: [Moon, "var(--color-sleep)"], hebel: [Lightbulb, "var(--color-gut)"] };

/** Tagesausblick: Was die KI zu Nacht und Aktivität sagt, jeweils bei der Grafik, die es zeigt. Ohne KI bleiben Grafiken und Plan. */
export function OutlookView({ day, go, ...source }: Source & { day: Day; go: (to: string) => void }) {
  const [wide, setWide] = useState(false);
  const { days, data, profile } = source, now = Date.now() / 1000, late = dayOver(now), plan = useMemo(() => briefing(days, data, profile, day.key), [days, data, profile, day]);
  const night = useNight(day, source, nightOver(day)), tips = late ? null : night.reading?.tipps;
  // Ohne Einheit heute ist die von gestern noch das, was den Tag bestimmt.
  const latest = itemsOf(days).filter((i) => i.workout.start < now && dayKey(i.workout.start) >= shiftDay(day.key, -1)).reduce<Day["workouts"][number] | null>((a, b) => (a && a.workout.end > b.workout.end ? a : b), null);
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">{late ? "Dein Ausblick auf morgen" : "Dein Tagesausblick"}</h1>
      <section className="mt-4"><h2 className="sr-only">{late ? "Dein Abend" : "Dein Plan für heute"}</h2>
        {plan.steps.length ? <div className="rounded-2xl bg-panel px-4"><ul className="divide-y divide-line">{plan.steps.map((s) => { const [Icon, color] = STEP[s.id]; return <li key={s.id}><button type="button" className="flex w-full items-start gap-3 py-4 text-left active:opacity-80" onClick={() => go(s.to)}><Icon className="mt-0.5 size-6 shrink-0" style={{ color }} aria-hidden /><span className="min-w-0 flex-1"><span className="block text-base leading-snug font-medium">{s.title}</span><span className="mt-1 block text-pretty text-soft">{s.text}</span></span><ChevronRight className="mt-1 size-5 shrink-0 text-soft" aria-hidden /></button></li>; })}</ul>
          {tips && <div className="border-t border-line py-4"><h3 className="flex items-center gap-2 text-sm caps"><Sparkles className="size-4 text-curve" aria-hidden />Dazu rät dir die KI</h3><Points list={tips} /></div>}</div>
          : <Empty>Dein Plan erscheint, sobald die ersten Werte vom Strap da sind.</Empty>}
      </section>
      {day.sleep ? <NightPart day={day} shown={night} go={go} days={days} /> : <div className="mt-4"><Empty>Für die letzte Nacht liegen keine Schlafdaten vor.</Empty></div>}
      {latest && <WorkoutPart key={latest.workout.id} item={latest} go={go} {...source} />}
      <Section title="Diese Woche">
        {plan.shifts.length > 0 && <><p className="mb-3 text-sm text-soft">Schnitt der letzten 7 Tage, daneben die 4 Wochen davor.</p>
          <ul className="divide-y divide-line rounded-2xl bg-panel px-4">{plan.shifts.map((s) => <li key={s.id}><button type="button" className="flex min-h-14 w-full flex-wrap items-center gap-x-3 py-2 text-left active:opacity-80" onClick={() => go(s.to)}><span className="flex-1">{s.name}</span><Arrow value={s.now} usual={s.usual} good={s.good} least={s.least} /><span className="figure text-xl"><Value text={s.format(s.now)} /></span><span className="min-w-20 text-right text-sm text-soft tabular-nums">{s.format(s.usual)}</span></button></li>)}</ul></>}
        <details className="group mt-3" onToggle={(e) => setWide(e.currentTarget.open)}><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl bg-panel px-4 font-medium [&::-webkit-details-marker]:hidden">Erholung und Schlaf Tag für Tag<ChevronDown className="size-5 text-soft transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden /></summary>
          {wide && <div className="mt-3 space-y-3"><TrendCard id="erholung" title="Erholung, 7 Tage" day={day} days={days} go={go} /><TrendCard id="dauer" day={day} days={days} go={go} /></div>}</details>
      </Section>
    </>
  );
}

/** Der Satz der KI über den Grafiken, oder warum noch keiner da ist. */
function Lead({ shown: { on, running, error, reading, start }, what, go }: { shown: Shown; what: string; go: (to: string) => void }) {
  if (reading) return <div className="mb-4"><p className="flex gap-2.5 text-xl leading-snug font-semibold text-pretty"><Sparkles className="mt-1 size-4 shrink-0 text-curve" aria-hidden /><span><span className="sr-only">Einschätzung der KI: </span>{reading.fazit}</span></p><AiNote /></div>;
  if (running) return <p className="mb-4 text-soft" role="status">Die KI schaut sich {what} an …</p>;
  const setup = !on || error === BAD_KEY;
  return <div className="mb-4">{error && <p className="mb-2 text-soft" role="alert">{error}</p>}<button type="button" className={secondary} onClick={setup ? () => go("coach/einrichten") : start}><Sparkles className="size-4" aria-hidden />{!on ? "Coach einschalten" : setup ? "Schlüssel neu eintragen" : error ? "Erneut versuchen" : "Von der KI einordnen lassen"}</button></div>;
}
/** Eine Grafik und darunter, was die KI daraus liest. */
const Panel = ({ title, open, points, children }: { title: string; open: () => void; points?: Point[]; children: ReactNode }) => (
  <OpenCard title={title} open={open} className="mt-3">
    {children}
    {points && <div className="mt-4 border-t border-line pt-2"><Points list={points} /></div>}
  </OpenCard>
);
const Tips = ({ title, list }: { title: string; list: Point[] }) => <section className="mt-3 rounded-2xl border border-sleep/70 bg-panel p-4"><h3 className="flex items-center gap-2 text-sm caps"><ArrowRight className="size-4 text-sleep" aria-hidden />{title}</h3><Points list={list} /></section>;

function NightPart({ day, days, shown, go }: { day: Day; days: Map<DayKey, Day>; shown: Shown; go: (to: string) => void }) {
  const { reading } = shown, s = day.sleep!, score = day.recovery?.score ?? null, usual = average(before(days, day.key, 30).map((d) => d.recovery?.score));
  const vitals = vitalsOf(day, days), ranges = vitals.some((v) => v.range), top = Math.max(s.asleep, day.need) * 1.05;
  return (
    <Section title="Deine Nacht">
      <Lead shown={shown} what="deine Nacht" go={go} />
      <Panel title="Schlaf" open={() => go("schlaf")} points={reading?.teile[0]}>
        <Hypnogram day={day} chosen={null} />
        <p className="mt-4 flex items-baseline justify-between gap-3 text-sm text-soft"><span><b className="figure text-xl text-ink">{hours(s.asleep)}</b> h geschlafen</span><span>Bedarf {hours(day.need)} h</span></p>
        <Track className="mt-1" share={s.asleep / top} mark={day.need / top} color="var(--color-sleep)" />
      </Panel>
      <Panel title="Erholung" open={() => go("erholung")} points={reading?.teile[1]}>
        <div className="flex items-center gap-4">
          <Ring share={score === null ? null : score / 100} color={score === null ? "var(--color-field)" : BAND_COLOR[bandOf(score)]} size={104} width={9} label={score === null ? "Erholung ohne Wert" : `Erholung ${score} %`}><span className="figure text-3xl">{score ?? "–"}{score !== null && <span className="text-base">%</span>}</span>{usual !== null && <span className="block text-sm text-soft">Ø {num(usual)} %</span>}</Ring>
          <ul className="min-w-0 flex-1 space-y-2">{(["hrv", "rhr"] as const).map((id) => { const v = vitals.find((x) => x.id === id)!, m = METRICS[id]; return (
            <li key={id}><p className="flex items-baseline justify-between text-sm text-soft"><span>{m.name}</span><b className="figure text-base text-ink">{v.value === null ? "–" : m.format(v.value)}<span className="ml-1 text-sm font-normal text-soft">{m.unit}</span></b></p><Track share={vitalShare(v)} range={v.range && NORMAL} color={v.state ? vitalLook(v)[1] : "var(--color-sleep)"} /></li>
          ); })}</ul>
        </div>
        {ranges && <p className="mt-3 text-sm text-soft"><RangeKey>Deine normale Spanne</RangeKey></p>}
      </Panel>
    </Section>
  );
}

function WorkoutPart({ item, go, ...source }: Source & { item: Day["workouts"][number]; go: (to: string) => void }) {
  // Zehn Minuten nach dem Ende gehört auch die Pulserholung dazu.
  const { workout: w, stats: s } = item, shown = useWorkout(item, source, worthwhile(item) && Date.now() / 1000 > w.end + SETTLE), { reading } = shown, { pulse, scale } = usePulse(item, source.data.minutes), open = () => go(`training/${w.id}`);
  const zones = s.zones.slice(1), total = zones.reduce((a, b) => a + b, 0), on = dayName(dayKey(w.start)), drop = s.cooldown?.drop[0];
  return (
    <Section title={`${nameOf(w)}, ${["Heute", "Gestern"].includes(on) ? on.toLowerCase() : on}`}>
      <Lead shown={shown} what="deine Aktivität" go={go} />
      <Panel title="Pulsverlauf" open={open} points={reading?.teile[0]}>
        <div className="mb-3 flex items-center gap-3"><SportIcon sport={w.sport} className="size-6 text-strain" /><p className="text-soft"><b className="figure text-xl text-ink">{span(s.active / 60)}</b>{s.strain !== null && <>, Belastung <b className="figure text-xl text-ink">{num(s.strain, 1)}</b></>}</p></div>
        {pulse.length > 1 && <SignalChart from={pulse[0][0]} to={pulse.at(-1)![0]} points={pulse} scale={scale} steps={zoneSteps(zoneBounds(source.profile))} color="var(--color-curve)" label="Puls während der Aktivität" idle="Puls, gefärbt nach Zonen" format={(v) => `${num(v)} bpm`} solid={[w.start, w.end]} edges={[{ time: w.start, text: clock(w.start) }, { time: w.end, text: clock(w.end) }]} />}
      </Panel>
      {(total > 0 || reading) && <Panel title="Zeit in Zonen" open={open} points={reading?.teile[1]}>
        {total > 0 && <><div className="flex h-5 gap-0.5 overflow-hidden rounded-md" aria-hidden>{zones.map((z, i) => z > 0 && <span key={i} style={{ flexGrow: z, background: zoneColor(i + 1) }} />)}</div>
          <dl className="mt-3 grid grid-cols-5 text-center">{zones.map((z, i) => <div key={i}><dt className="flex items-center justify-center gap-1 text-sm text-soft"><span className="size-2 rounded-xs" style={{ background: zoneColor(i + 1) }} aria-hidden />Z{i + 1}</dt><dd className="figure text-base">{Math.round((z / total) * 100)}%</dd></div>)}</dl></>}
        {drop != null && <p className="mt-3 text-sm text-soft">Pulserholung <b className="figure text-base text-ink">{fallText(drop)}</b> Schläge in 1 min</p>}
      </Panel>}
      {reading && <Tips title="Wie es weitergeht" list={reading.tipps} />}
    </Section>
  );
}
