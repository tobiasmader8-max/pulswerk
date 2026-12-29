import { useState } from "react";
import { clock, dayName, hours, num } from "../lib/format";
import { NIGHTS_NEEDED, planProgress, stressBand, stressOf, vitals, type Day, type StressBand } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { BarChart, LineChart } from "../ui/charts";
import { Card, Empty, Insight, Section } from "../ui/parts";
import { average, Trend } from "../ui/trend";
import { Back } from "./activities";
import { AgeCard } from "./age";
import { before, JournalWeek, METRICS, MetricRow, PlanList, STRESS_COLOR, type MetricId } from "./home";

export function Health({ day, days, profile, go }: { day: Day; days: Map<DayKey, Day>; profile: Profile; go: (to: string) => void }) {
  const list = vitals(day.sleep, before(days, day.key, 60).flatMap((d) => d.sleep ?? [])), known = list.filter((v) => v.state), odd = known.filter((v) => v.state === "auffällig");
  return (
    <>
      <h1 className="mt-6 text-center text-xl caps">Gesundheitsmonitor</h1>
      <p className="mt-1 text-center text-soft">{known.length ? `${known.length - odd.length} von ${known.length} Werten im üblichen Bereich` : `Braucht ${NIGHTS_NEEDED} Nächte zum Vergleich`}</p>
      <div className="mt-6 space-y-2">
        {list.map((v) => {
          const m = METRICS[v.id], Icon = m.icon, color = v.state === "gut" ? "var(--color-gut)" : v.state ? "var(--color-warm)" : "var(--color-soft)";
          const wide = v.range && (v.range[1] - v.range[0]) / 2, pos = v.range && v.value !== null ? Math.max(2, Math.min(98, ((v.value - (v.range[0] - wide!)) / (v.range[1] - v.range[0] + 2 * wide!)) * 100)) : null;
          return (
            <button key={v.id} type="button" className="block w-full rounded-2xl bg-panel p-4 text-left active:opacity-80" onClick={() => go(`wert/${v.id}`)}>
              <span className="flex items-center gap-3"><Icon className="size-5 text-soft" aria-hidden /><span className="flex-1 text-sm caps">{m.name}</span><span className="figure text-2xl">{v.value === null ? "–" : m.format(v.value)}<span className="ml-1 text-sm text-soft">{m.unit}</span></span></span>
              {v.range && <span className="relative mt-3 block h-2 rounded-full bg-raised"><span className="absolute inset-y-0 left-1/4 w-1/2 rounded-full bg-field" />{pos !== null && <span className="absolute top-1/2 size-4 -translate-1/2 rounded-full border-2 border-panel" style={{ left: `${pos}%`, background: color }} />}</span>}
              <span className="mt-2 flex justify-between text-sm text-soft"><span style={{ color }}>{v.state === "gut" ? "Im Bereich" : v.state ? "Auffällig" : v.value === null ? "Kein Wert" : "Lernt noch"}</span>{v.range && <span className="tabular-nums">üblich {m.format(v.range[0])} bis {m.format(v.range[1])}</span>}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-soft">Verglichen mit deinen letzten 60 Tagen. Kein medizinischer Befund.</p>
      <Section title="Langfristig"><AgeCard day={day} days={days} profile={profile} go={go} /></Section>
      <Section title="Alltag"><div className="space-y-2"><MetricRow id="asleep" day={day} days={days} go={go} /><MetricRow id="steps" day={day} days={days} go={go} /></div></Section>
    </>
  );
}

export function Metric({ id, day, days, back }: { id: MetricId; day: Day; days: Map<DayKey, Day>; back: () => void }) {
  const m = METRICS[id], v = m.pick(day), unit = (x: number) => `${m.format(x)}${m.unit && ` ${m.unit}`}`;
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-4 text-center caps">{m.name}</h1>
      <p className="figure mt-2 text-center text-7xl">{v === null ? "–" : m.format(v)}<span className="ml-1 text-2xl text-soft">{v !== null && m.unit}</span></p>
      <p className="text-center text-soft">{dayName(day.key)}</p>
      <div className="mt-6"><Trend title="Verlauf" days={days} day={day.key}>{(list) => {
        const y = list.map((l) => l.day && m.pick(l.day)), avg = average(y);
        if (avg === null) return <p className="text-soft">In diesem Zeitraum gibt es keine Werte.</p>;
        if (id === "steps" || id === "asleep") { const top = Math.max(id === "steps" ? 10000 : 600, ...y.map((x) => x ?? 0)); return <BarChart label={m.name} max={top} ticks={id === "steps" ? [0, 5000, 10000] : [0, 240, 480]} format={unit} idle={`Im Schnitt ${unit(avg)}`} bars={list.map((l, i) => ({ ...l, y: y[i], color: id === "steps" ? "var(--color-strain)" : "var(--color-sleep)" }))} />; }
        const every = Math.ceil(list.length / 7);
        return <LineChart label={m.name} points={list.map((l, i) => ({ label: l.label, y: y[i] }))} color="var(--color-gut)" dots usual={avg} format={unit} idle={`Im Schnitt ${unit(avg)}, gestrichelt`} ticks={list.flatMap((l, i) => ((list.length - 1 - i) % every ? [] : [{ at: i, text: l.tick }]))} />;
      }}</Trend></div>
    </>
  );
}

const BANDS: StressBand[] = ["niedrig", "mittel", "hoch"];
const TEXT: Record<StressBand, string> = { niedrig: "Dein Körper ist entspannt. Gute Zeit, um dich zu erholen.", mittel: "Dein Körper ist mäßig aktiviert. Das ist im Alltag normal.", hoch: "Dein Körper ist stark aktiviert. Eine Pause oder ruhiges Atmen kann helfen." };
export function StressView({ day, days, data, today, back }: { day: Day; days: Map<DayKey, Day>; data: Data; today: boolean; back: () => void }) {
  const s = stressOf(day, data), value = today ? s.now?.value ?? null : average(s.points), band = value === null ? null : stressBand(value);
  const past = before(days, day.key, 28).map((d) => stressOf(d, data)).filter((x) => x.total >= 360), usual = past.length >= 7 ? BANDS.map((b) => average(past.map((x) => x.minutes[b] / x.total))!) : null;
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
          <div className="mt-4"><LineChart label="Stress über den Tag" height={200} low={0} high={3} points={s.points.map((y, i) => ({ y, label: clock(day.start + i * 600) }))} color="var(--color-gut)" scale={[[0, "#7ba9c9"], [0.9, "#7ba9c9"], [1.2, "#1fe08f"], [1.8, "#1fe08f"], [2.2, "#ffab3d"], [3, "#ffab3d"]]} format={(v) => num(v, 1)} idle="Schlaf ist hinterlegt, Training ausgelassen"
            marks={[...days.values()].flatMap((d) => (d.sleep && d.sleep.night.end > day.start && d.sleep.night.start < day.end ? [{ from: (Math.max(d.sleep.night.start, day.start) - day.start) / 600, to: (Math.min(d.sleep.night.end, day.end) - day.start) / 600 }] : []))} ticks={[0, 6, 12, 18].map((h) => ({ at: h * 6, text: `${h} Uhr` }))} /></div>
          {band && <Insight title={`Stress ${band}`}>{TEXT[band]}</Insight>}
          <Card title={usual ? "Verteilung und Übliches" : "Verteilung"} className="mt-6">
            <Split parts={BANDS.map((k) => s.minutes[k] / s.total)} tall />
            {usual && <Split parts={usual} />}
            <dl className="mt-4 grid grid-cols-3">{BANDS.map((k, i) => { const diff = usual && Math.round((s.minutes[k] / s.total - usual[i]) * 100); return <div key={k}><dd className="figure text-2xl">{hours(s.minutes[k])}</dd>{diff !== null && <dd className="text-sm text-soft tabular-nums">{diff > 0 ? "+" : diff < 0 ? "−" : "±"}{Math.abs(diff)} Punkte</dd>}<dt className="mt-1 flex items-center gap-1.5 text-xs text-soft caps"><span className="size-3 rounded-xs" style={{ background: STRESS_COLOR[k] }} />{k}</dt></div>; })}</dl>
            {usual && <p className="mt-3 text-sm text-soft">Oben dieser Tag, darunter dein Schnitt der letzten vier Wochen. Punkte sind der Unterschied im Anteil.</p>}
          </Card>
        </>
      ) : <Empty>Für diesen Tag hat der Strap keinen Stress gemessen. Nach dem nächsten Abruf kann er hier erscheinen.</Empty>}
    </>
  );
}
const Split = ({ parts, tall }: { parts: number[]; tall?: boolean }) => <div className={`mt-1.5 flex gap-0.5 ${tall ? "h-5" : "h-3 opacity-55"}`} aria-hidden>{parts.map((p, i) => p > 0 && <span key={BANDS[i]} style={{ width: `${p * 100}%`, background: STRESS_COLOR[BANDS[i]] }} />)}</div>;

const HABITS: [string, string][] = [["alkohol", "Alkohol getrunken"], ["koffein", "Koffein nach 16 Uhr"], ["essen", "Spät gegessen"], ["bildschirm", "Bildschirm im Bett"], ["stress", "Stressiger Tag"], ["krank", "Krank gefühlt"], ["gedehnt", "Gedehnt oder meditiert"], ["lesen", "Vor dem Schlafen gelesen"]];
export function JournalView({ day, data, back, pick, save }: { day: DayKey; data: Data; back: () => void; pick: (d: DayKey) => void; save: (tags: string[] | null) => Promise<void> }) {
  const tags = data.journal[day], [failed, setFailed] = useState(false);
  const put = (t: string[] | null) => void save(t).then(() => setFailed(false), () => setFailed(true));
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Mein Tagebuch</h1>
      <p className="mt-1 text-soft">Was traf auf {dayName(day) === "Heute" ? "heute" : dayName(day)} zu?</p>
      <Card className="mt-5"><JournalWeek day={day} journal={data.journal} onPick={pick} /></Card>
      <ul className="mt-3 space-y-2">{HABITS.map(([id, name]) => { const on = !!tags?.includes(id); return <li key={id}><button type="button" aria-pressed={on} onClick={() => put(on ? tags!.filter((t) => t !== id) : [...(tags ?? []), id])} className={`flex min-h-14 w-full items-center justify-between rounded-2xl px-4 text-left text-lg font-medium ${on ? "bg-gut text-ground" : "bg-panel"}`}>{name}<span className="text-sm caps">{on ? "Ja" : "Nein"}</span></button></li>; })}</ul>
      <button type="button" className="mt-3 min-h-14 w-full rounded-2xl bg-raised text-sm caps" onClick={() => put(tags ? null : [])}>{tags ? "Eintrag löschen" : "Nichts davon"}</button>
      {failed && <p role="alert" className="mt-3 text-bad">Der Eintrag ließ sich nicht speichern.</p>}
    </>
  );
}

const range = (from: number, to: number, step: number) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
export function PlanView({ day, days, profile, setProfile, back }: { day: DayKey; days: Map<DayKey, Day>; profile: Profile; setProfile: (p: Profile) => void; back: () => void }) {
  const goals = profile.plan, plan = planProgress(days, day, goals);
  const field = (id: keyof Profile["plan"], name: string, values: number[], text: (v: number) => string) => <label key={id} className="flex min-h-14 items-center justify-between gap-3"><span>{name}</span><select className="min-h-11 rounded-lg border border-field bg-ground px-3" value={goals[id]} onChange={(e) => setProfile({ ...profile, plan: { ...goals, [id]: Number(e.target.value) } })}>{values.map((v) => <option key={v} value={v}>{text(v)}</option>)}</select></label>;
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Mein Plan</h1>
      <p className="mt-1 text-soft">Montag bis Sonntag, {Math.round(plan.share * 100)} % geschafft.</p>
      <Card title="Diese Woche" className="mt-5"><PlanList plan={plan.parts} goals={goals} /></Card>
      <Card title="Ziele ändern" className="mt-3"><div className="divide-y divide-line">
        {field("steps", "Schritte am Tag", range(3000, 15000, 1000), (v) => num(v))}
        {field("sleep", "Schlaf pro Nacht", range(360, 540, 30), (v) => `${hours(v)} h`)}
        {field("zone", "Zone 1 bis 3 pro Woche", range(30, 300, 30), (v) => `${hours(v)} h`)}
        {field("strength", "Krafttraining pro Woche", range(1, 6, 1), (v) => `${v}-mal`)}
      </div></Card>
    </>
  );
}
