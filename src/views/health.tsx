import { HABITS } from "../lib/habits";
import { HabitEffects } from "./habits";
import { Scale } from "lucide-react";
import { useState } from "react";
import { clock, dayName, num, span } from "../lib/format";
import { goalsOf, NIGHTS_NEEDED, planProgress, stressBand, stressOf, type Day, type StressBand } from "../lib/metrics";
import { shiftDay, type Data, type DayKey, type Journal, type Profile, type Weights } from "../lib/model";
import { latestWeight, weightTrend } from "../lib/weight";
import { LineChart } from "../ui/charts";
import { Card, Empty, Insight, Section, Stat, Value, STRESS_COLOR } from "../ui/parts";
import { WayIcon } from "./weight";
import { NORMAL, RangeKey, Track, typical, vitalLook, vitalShare } from "../ui/sheet";
import { Back } from "./activities";
import { before, JournalWeek, METRICS, MetricRow, PlanList, vitalsOf } from "./home";

export function Health({ day, days, weights, today, go }: { weights: Weights; today: DayKey; day: Day; days: Map<DayKey, Day>; go: (to: string) => void }) {
  const list = vitalsOf(day, days), known = list.filter((v) => v.state), odd = known.filter((v) => v.state === "auffällig"), last = latestWeight(weights), trend = weightTrend(weights, today);
  return (
    <>
      <h1 className="mt-6 text-center text-xl caps">Gesundheits­monitor</h1>
      <p className="mt-1 text-center text-soft">{known.length ? `${known.length - odd.length} von ${known.length} Werten in deiner normalen Spanne` : `Braucht ${NIGHTS_NEEDED} Nächte zum Vergleich`}</p>
      <div className="mt-6 space-y-2">
        {list.map((v) => {
          const m = METRICS[v.id], Icon = m.icon, [word, color] = vitalLook(v);
          return (
            <button key={v.id} type="button" className="block w-full rounded-2xl bg-panel p-4 text-left active:opacity-80" onClick={() => go(`wert/${v.id}`)}>
              <span className="flex flex-wrap items-center gap-x-3"><Icon className="size-5 text-soft" aria-hidden /><span className="flex-[1_0_auto] max-w-[80%] text-sm caps">{m.name}</span><span className="figure text-2xl">{v.value === null ? "–" : m.format(v.value)}<span className="ml-1 text-sm text-soft">{m.unit}</span></span></span>
              {v.range && <Track className="mt-3" share={vitalShare(v)} range={NORMAL} color={color} />}
              <span className="mt-2 flex justify-between text-sm text-soft"><span style={{ color }}>{word}</span>{v.range && <span className="tabular-nums">normal {m.format(v.range[0])} bis {m.format(v.range[1])}</span>}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-soft">Deine normale Spanne folgt aus den letzten 60 Tagen. „Am Rand“ kommt immer wieder vor, „Auffällig“ nur selten. Kein medizinischer Befund.</p>
      <Section title="Alltag"><div className="space-y-2"><MetricRow id="asleep" day={day} days={days} go={go} /><MetricRow id="steps" day={day} days={days} go={go} />
        <Stat icon={Scale} name="Gewicht" value={last ? `${num(last.kg, 1)} kg` : "Eintragen"} arrow={trend !== null && <WayIcon perWeek={trend} className="size-4 text-soft" />} onClick={() => go("gewicht")} /></div></Section>
    </>
  );
}

const BANDS: StressBand[] = ["niedrig", "mittel", "hoch"];
const TEXT: Record<StressBand, string> = { niedrig: "Dein Körper ist entspannt. Gute Zeit, um dich zu erholen.", mittel: "Dein Körper ist mäßig aktiviert. Das ist im Alltag normal.", hoch: "Dein Körper ist stark aktiviert. Eine Pause oder ruhiges Atmen kann helfen." };
export function StressView({ day, days, data, today, back }: { day: Day; days: Map<DayKey, Day>; data: Data; today: boolean; back: () => void }) {
  const s = stressOf(day, data), value = today ? s.now?.value ?? null : s.average, band = value === null ? null : stressBand(value);
  const past = before(days, day.key, 28).map((d) => stressOf(d, data)).filter((x) => x.total >= 360);
  const angle = value === null ? 0 : (-120 + (Math.min(3, value) / 3) * 240) * (Math.PI / 180), at = (r: number) => ({ x: 150 + r * Math.sin(angle), y: 140 - r * Math.cos(angle) }), a = at(108), b = at(134);
  const arc = (r: number, from: number, to: number) => { const p = (d: number) => `${150 + r * Math.sin((d * Math.PI) / 180)} ${140 - r * Math.cos((d * Math.PI) / 180)}`; return `M${p(from)}A${r} ${r} 0 0 1 ${p(to)}`; };
  return (
    <>
      <Back onClick={back} />
      <h1 className="text-center caps">Stressmonitor</h1>
      <div className="relative mx-auto mt-4 max-w-[300px]" role="img" aria-label={`Stress ${value === null ? "ohne Wert" : num(value, 1)} von 3`}>
        <svg viewBox="0 0 300 222" aria-hidden>
          {BANDS.map((k, i) => <g key={k} fill="none" stroke={STRESS_COLOR[k]}><path d={arc(130, -120 + i * 80 + (i ? 1 : 0), -40 + i * 80 - (i < 2 ? 1 : 0))} strokeWidth={5} /><path d={arc(120, -120 + i * 80 + (i ? 1 : 0), -40 + i * 80 - (i < 2 ? 1 : 0))} strokeWidth={14} opacity={0.3} /></g>)}
          {value !== null && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fff" strokeWidth={9} />}
          <text x={52} y={219} className="fill-soft text-sm">0,0</text><text x={228} y={219} className="fill-soft text-sm">3,0</text>
        </svg>
        <div className="absolute inset-x-0 top-[34%] text-center" aria-hidden><p className="figure text-6xl leading-none">{value === null ? "–" : num(value, 1)}</p>{band && <p className="mt-2 caps" style={{ color: STRESS_COLOR[band] }}>{band}</p>}<p className="mt-1 text-sm text-soft">{today && s.now ? `Zuletzt ${clock(s.now.time)}` : band ? "Tagesschnitt" : "Keine Messung"}</p></div>
      </div>
      {s.total > 0 ? (
        <>
          <div className="mt-4"><LineChart label="Stress über den Tag" height={200} low={0} high={3} points={s.points.map((y, i) => ({ y, label: clock(day.start + i * 600) }))} bridge={3} color="var(--color-curve)" scale={[[0, "#6fb2e2"], [0.9, "#6fb2e2"], [1.2, "#1fe08f"], [1.8, "#1fe08f"], [2.2, "#ffab3d"], [3, "#ffab3d"]]} format={(v) => num(v, 1)} idle="Schlaf hinterlegt, gestrichelt ohne Messung"
            marks={[...days.values()].flatMap((d) => (d.sleep && d.sleep.night.end > day.start && d.sleep.night.start < day.end ? [{ from: (Math.max(d.sleep.night.start, day.start) - day.start) / 600, to: (Math.min(d.sleep.night.end, day.end) - day.start) / 600 }] : []))} ticks={[0, 6, 12, 18].map((h) => ({ at: h * 6, text: `${h} Uhr` }))} /></div>
          <p className="text-sm text-soft">Bei Bewegung und beim Training misst der Strap keinen Stress. Diese Zeiten sind gestrichelt verbunden.</p>
          {band && <Insight title={`Stress ${band}`}>{TEXT[band]}</Insight>}
          <Card title="Verteilung" className="mt-6">
            {past.length >= 7 && <p className="mb-3 text-sm text-soft"><RangeKey>Üblicher Bereich der letzten vier Wochen</RangeKey></p>}
            <ul className="space-y-3">{BANDS.map((k) => { const range = typical(past.map((x) => x.minutes[k] / x.total)), own = s.minutes[k] / s.total; return (
              <li key={k}><span className="flex flex-wrap items-baseline gap-x-2.5 text-sm caps">{k}<span className="figure text-base" style={{ color: STRESS_COLOR[k] }}>{Math.round(own * 100)}%</span><span className="figure ml-auto text-xl"><Value text={span(s.minutes[k])} /></span></span>
                <Track className="mt-1" share={own} range={range} color={STRESS_COLOR[k]} />{range && <span className="sr-only">üblich {Math.round(range[0] * 100)} bis {Math.round(range[1] * 100)} Prozent</span>}</li>
            ); })}</ul>
          </Card>
        </>
      ) : <Empty>Für diesen Tag hat der Strap keinen Stress gemessen. Nach dem nächsten Abruf kann er hier erscheinen.</Empty>}
    </>
  );
}

/** Vormittags geht es um den Abend davor: Ein Eintrag gilt für die Nacht danach, und die war gerade erst. */
export const journalDay = (day: DayKey, today: DayKey, journal: Journal, hour: number) => (day === today && hour < 12 && !journal[shiftDay(today, -1)] ? shiftDay(today, -1) : day);
export type JournalChange = (day: DayKey, change: (tags: string[] | undefined) => string[] | null) => Promise<void>;
export function JournalView({ from, today, days, data, demo, back, save }: { from: DayKey; today: DayKey; days: Map<DayKey, Day>; data: Data; demo: boolean; back: () => void; save: JournalChange }) {
  const [day, setDay] = useState(() => journalDay(from, today, data.journal, new Date().getHours())), tags = data.journal[day], [failed, setFailed] = useState(false), name = dayName(day);
  const put = (change: Parameters<JournalChange>[1]) => void save(day, change).then(() => setFailed(false), () => setFailed(true));
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Mein Tagebuch</h1>
      <p className="mt-1 text-soft">Was traf auf {name === "Heute" || name === "Gestern" ? name.toLowerCase() : name} zu? {tags ? "" : "Noch nicht ausgefüllt."}</p>
      {demo && <p className="mt-1 text-sm text-soft">Mit Beispieldaten wird nichts davon gespeichert.</p>}
      <Card className="mt-5"><JournalWeek day={day} end={day > shiftDay(today, -7) ? today : shiftDay(day, 3)} journal={data.journal} onPick={setDay} /></Card>
      <ul className="mt-3 space-y-2">{HABITS.map(([id, name]) => { const on = !!tags?.includes(id); return <li key={id}><button type="button" aria-pressed={on} onClick={() => put((old) => (old?.includes(id) ? old.filter((t) => t !== id) : [...(old ?? []), id]))} className={`flex min-h-14 w-full items-center justify-between rounded-2xl px-4 text-left text-lg font-medium ${on ? "bg-gut text-ground" : "bg-panel"}`}>{name}<span className={`text-sm caps ${tags ? "" : "text-soft"}`}>{on ? "Ja" : tags ? "Nein" : "Offen"}</span></button></li>; })}</ul>
      <button type="button" className="mt-3 min-h-14 w-full rounded-2xl bg-raised text-sm caps" onClick={() => put(() => (tags ? null : []))}>{tags ? "Eintrag löschen" : "Nichts davon"}</button>
      {failed && <p role="alert" className="mt-3 text-bad">Der Eintrag ließ sich nicht speichern.</p>}
      <HabitEffects days={days} journal={data.journal} until={today} />
    </>
  );
}

const range = (from: number, to: number, step: number) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
export function PlanView({ day, days, profile, setProfile, back }: { day: DayKey; days: Map<DayKey, Day>; profile: Profile; setProfile: (p: Profile) => void; back: () => void }) {
  const goals = profile.plan, plan = planProgress(days, day, goalsOf(profile));
  const field = (id: keyof Profile["plan"], name: string, values: number[], text: (v: number) => string) => <label key={id} className="flex min-h-14 items-center justify-between gap-3"><span className="min-w-0 hyphens-auto">{name}</span><select className="min-h-11 max-w-[55%] rounded-lg border border-field bg-ground px-3" value={goals[id] ?? ""} onChange={(e) => setProfile({ ...profile, plan: { ...goals, [id]: e.target.value ? Number(e.target.value) : null } })}>{id === "sleep" && <option value="">Schlafziel, {span(profile.sleepGoal)}</option>}{values.map((v) => <option key={v} value={v}>{text(v)}</option>)}</select></label>;
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Mein Plan</h1>
      <p className="mt-1 text-soft">Montag bis Sonntag, {Math.round(plan.share * 100)} % geschafft.</p>
      <Card title="Diese Woche" className="mt-5"><PlanList plan={plan.parts} goals={goalsOf(profile)} /></Card>
      <Card title="Ziele ändern" className="mt-3"><div className="divide-y divide-line">
        {field("steps", "Schritte am Tag", range(3000, 15000, 1000), (v) => num(v))}
        {field("sleep", "Schlaf pro Nacht", range(360, 540, 30), span)}
        {field("zone", "Zone 1 bis 3 pro Woche", range(30, 300, 30), span)}
        {field("strength", "Krafttraining pro Woche", range(1, 6, 1), (v) => `${v}-mal`)}
      </div></Card>
    </>
  );
}
