import { BedDouble, ChevronDown, ChevronLeft, ChevronRight, Clock3, Gauge, Hourglass, MoonStar, Repeat, Sparkles, Star, Timer, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { clock, dateShort, dayName, hours, num, shortDay } from "../lib/format";
import { bedSpan, type Day, type StressBand } from "../lib/metrics";
import { shiftDay, type Data, type DayKey } from "../lib/model";
import { ColumnChart, Legend } from "../ui/columns";
import { LineChart, SignalChart, useWidth, type Signal } from "../ui/charts";
import { Arrow, STRESS_COLOR, Value } from "../ui/parts";
import { Track } from "../ui/sheet";
import { average } from "../ui/trend";
import { Back } from "./activities";

export type MarkId = "schlafwert" | "dauer" | "bedarf" | "erholsam" | "konstanz" | "bett" | "effizienz" | "nachtstress" | "mangel";
type Mark = {
  name: string; icon: LucideIcon; /** 0 heißt: weder mehr noch weniger ist besser. */ good: 1 | -1 | 0; /** Grenzen zu ausreichend und optimal, nur bei Prozenten. */ steps?: [number, number];
  pick: (d: Day) => number | null; /** Was der Schnitt zeigt, sonst `pick`. In Minuten. */ mean?: (d: Day) => number | null; meanName?: string; about: string; missing: string;
};
const NO_NIGHT = "Dafür fehlt die Nacht.";
const inBed = (d: Day) => (d.sleep ? (d.sleep.night.end - d.sleep.night.start) / 60 : null);
/** Prozentwerte haben `steps`, alle anderen zählen in Minuten. */
export const MARKS: Record<MarkId, Mark> = {
  schlafwert: { name: "Schlafwert", icon: Star, good: 1, steps: [60, 80], pick: (d) => d.sleepScore, about: "Fasst die Nacht in einer Zahl zusammen. Liefert der Strap einen eigenen Wert, gilt dieser, sonst zählen Dauer und Unterbrechungen.", missing: NO_NIGHT },
  dauer: { name: "Schlaf und Bedarf", icon: BedDouble, good: 1, pick: (d) => d.sleep?.asleep ?? null, meanName: "Ø geschlafen", about: "Wie lange du geschlafen hast, neben dem, was du in dieser Nacht gebraucht hättest.", missing: NO_NIGHT },
  bedarf: { name: "Bedarf gedeckt", icon: Clock3, good: 1, steps: [70, 85], pick: (d) => (d.covered === null ? null : Math.min(100, d.covered)), about: "Wie viel deines Schlafbedarfs du in der Nacht erreicht hast. Der Bedarf steigt mit Schlafmangel und Belastung.", missing: NO_NIGHT },
  erholsam: { name: "Erholsamer Schlaf", icon: Sparkles, good: 1, pick: (d) => (d.sleep ? d.sleep.night.minutes.tief + (d.sleep.night.minutes.rem ?? 0) : null), about: "Tiefschlaf und REM-Schlaf zusammen. In diesen Phasen erholen sich Körper und Kopf am meisten.", missing: NO_NIGHT },
  konstanz: { name: "Schlafkonstanz", icon: Repeat, good: 1, steps: [70, 80], pick: (d) => d.rhythm, about: "Wie ähnlich du zu den vier Nächten davor ins Bett gehst und aufstehst. Immer dieselben Zeiten ergeben 100 %.", missing: "Dafür braucht es drei der vier Nächte davor." },
  bett: { name: "Zeit im Bett", icon: Timer, good: 0, pick: inBed, about: "Wann deine Nacht begann und endete, Wachphasen eingerechnet.", missing: NO_NIGHT },
  effizienz: { name: "Schlafeffizienz", icon: MoonStar, good: 1, steps: [80, 90], pick: (d) => d.sleep?.efficiency ?? null, about: "Der Anteil der Zeit im Bett, in der du wirklich geschlafen hast.", missing: NO_NIGHT },
  nachtstress: { name: "Hoher Schlafstress", icon: Gauge, good: -1, steps: [20, 10], pick: (d) => d.nightStress && Math.round(d.nightStress.hoch), mean: (d) => d.nightStress && (d.nightStress.hoch / 100) * (inBed(d) ?? 0), meanName: "Ø hoher Stress", about: "Der Anteil der Nacht, in dem der Strap hohen Stress misst. Je weniger, desto ruhiger war dein Körper.", missing: "Für diese Nacht hat der Strap keine Stresswerte geliefert." },
  mangel: { name: "Schlafmangel", icon: Hourglass, good: -1, pick: (d) => d.shortfall, about: "Wie viel dir pro Nacht im Schnitt zum Schlafziel fehlt, aus den letzten zwei Wochen. Jüngere Nächte zählen mehr.", missing: "Dafür braucht es sieben Nächte aus zwei Wochen." },
};
const IDS = Object.keys(MARKS) as MarkId[], GLANCE: MarkId[] = ["bedarf", "konstanz", "effizienz", "nachtstress"];
const LEVELS: [string, string][] = [["Schlecht", "var(--color-warm)"], ["Ausreichend", "var(--color-soft)"], ["Optimal", "var(--color-gut)"]];
/** 0 schlecht, 1 ausreichend, 2 optimal. */
const levelOf = ([ok, best]: [number, number], v: number) => (best > ok ? (v >= best ? 2 : v >= ok ? 1 : 0) : v <= best ? 2 : v <= ok ? 1 : 0);
const rangeText = ([ok, best]: [number, number], level: number) => (best > ok ? [`unter ${ok} %`, `${ok} bis ${best - 1} %`, `ab ${best} %`] : [`über ${ok} %`, `${best + 1} bis ${ok} %`, `bis ${best} %`])[level];
const STRESS: { name: string; color: string; band: StressBand }[] = [{ name: "Niedrig", color: STRESS_COLOR.niedrig, band: "niedrig" }, { name: "Mittel", color: STRESS_COLOR.mittel, band: "mittel" }, { name: "Hoch", color: STRESS_COLOR.hoch, band: "hoch" }];
const clockOf = (v: number) => { const t = ((Math.round(v) % 1440) + 2160) % 1440; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const percent = (v: number) => `${num(v)} %`;

const Dashes = ({ level }: { level: number | null }) => <span className="flex shrink-0 gap-1" aria-hidden>{LEVELS.map(([, color], i) => <span key={i} className="h-1.5 w-4 rounded-xs max-[350px]:w-3" style={{ background: i === level ? color : "var(--color-line)" }} />)}</span>;

/** Vier Werte der Nacht auf einen Blick. Antippen öffnet den Verlauf. */
export function SleepMarks({ day, go }: { day: Day; go: (to: string) => void }) {
  return (
    <section className="mt-4 rounded-2xl bg-panel px-4 pb-4" aria-label="Schlaf auf einen Blick">
      <ul className="divide-y divide-line">{GLANCE.map((id) => {
        const { name, icon: Icon, pick, steps } = MARKS[id], v = pick(day), level = v === null ? null : levelOf(steps!, v);
        return <li key={id}><button type="button" className="flex min-h-16 w-full items-center gap-2.5 text-left active:opacity-80" onClick={() => go(`wert/${id}`)}><Icon className="size-5 shrink-0 text-soft max-[350px]:hidden" aria-hidden /><span className="min-w-0 flex-1 text-sm caps max-[350px]:text-xs max-[350px]:tracking-normal">{name}</span><Dashes level={level} /><span className="figure min-w-13 text-right text-2xl">{v === null ? "–" : <Value text={percent(v)} />}</span>{level !== null && <span className="sr-only">{LEVELS[level][0]}</span>}<ChevronRight className="-ml-1 size-5 shrink-0 text-soft" aria-hidden /></button></li>;
      })}</ul>
      <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-sm text-soft" aria-hidden>{LEVELS.map(([text, color]) => <span key={text} className="flex items-center gap-2"><span className="h-1.5 w-4 rounded-xs" style={{ background: color }} />{text}</span>)}</p>
    </section>
  );
}

const Title = ({ id, day, usual, go }: { id: MarkId; day: Day; usual: number | null; go: (to: string) => void }) => {
  const m = MARKS[id], v = m.pick(day);
  return <button type="button" className="block w-full text-left active:opacity-80" onClick={() => go(`wert/${id}`)}><span className="flex min-h-7 items-center justify-between text-sm caps">{m.name}<ChevronRight className="size-5 text-soft" aria-hidden /></span>
    <span className="figure mt-1 flex items-center gap-3 text-4xl leading-none">{v === null ? "–" : <Value text={percent(v)} />}{v !== null && usual !== null && <Arrow value={v} usual={usual} good={m.good} least={1} />}</span>
    {usual !== null && <span className="mt-1.5 block text-sm text-soft">Ø 30 Tage <span className="figure text-base">{percent(usual)}</span></span>}</button>;
};

/** Geschlafen gegen gebraucht, der Bedarf aufgeteilt nach seinen Gründen. */
export function NeedCard({ day, past, go }: { day: Day; past: Day[]; go: (to: string) => void }) {
  const s = day.sleep!, n = day.needs, whole = Math.max(s.asleep, n.total), color = { goal: "var(--color-field)", strain: "var(--color-strain)", debt: "var(--color-wach)" };
  const parts = [["goal", "Schlafziel", n.goal, hours(n.goal)], ["strain", "Belastung am Vortag", n.strain, `+${hours(n.strain)}`], ["debt", "Schlafmangel", n.debt, `+${hours(n.debt)}`]] as const;
  const row = "flex items-baseline justify-between text-sm caps";
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <Title id="bedarf" day={day} usual={average(past.map(MARKS.bedarf.pick))} go={go} />
      <p className={`${row} mt-5`}>Geschlafen<span className="figure text-xl"><Value text={`${hours(s.asleep)} h`} /></span></p>
      <span className="mt-1.5 block h-5 rounded-md bg-sleep" style={{ width: `${(s.asleep / whole) * 100}%` }} aria-hidden />
      <span className="mt-3 flex h-5 gap-0.5 overflow-hidden rounded-md" style={{ width: `${(n.total / whole) * 100}%` }} aria-hidden>{parts.map(([k, , min]) => min > 0 && <span key={k} style={{ flexGrow: min, background: color[k] }} />)}</span>
      <p className={`${row} mt-1.5`}>Gebraucht<span className="figure text-xl"><Value text={`${hours(n.total)} h`} /></span></p>
      <ul className="mt-3 rounded-xl bg-ground/60 px-4 py-2">{parts.map(([k, name, , text]) => <li key={k} className="flex min-h-9 items-center gap-3"><span className="size-3.5 rounded-xs" style={{ background: color[k] }} aria-hidden /><span className="flex-1">{name}</span><span className="figure">{text}</span></li>)}</ul>
    </section>
  );
}

const waking = (d: Day) => d.sleep!.night.stages.filter((x, i) => i > 0 && x.kind === "wach").length;
/** Schlaf und Wachzeit entlang der Nacht. */
export function EfficiencyCard({ day, past, go }: { day: Day; past: Day[]; go: (to: string) => void }) {
  const { night, asleep, awake } = day.sleep!, whole = night.end - night.start, usual = average(past.map((d) => (d.sleep!.night.stages.length ? waking(d) : null))), row = "flex items-baseline justify-between text-sm caps";
  const bits = (up: boolean) => night.stages.filter((s) => (s.kind === "wach") === up).map((s) => <span key={s.start} className="absolute inset-y-0 min-w-0.5" style={{ left: `${((s.start - night.start) / whole) * 100}%`, width: `${((s.end - s.start) / whole) * 100}%`, background: up ? "var(--color-wach)" : "var(--color-sleep)" }} />);
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <Title id="effizienz" day={day} usual={average(past.map(MARKS.effizienz.pick))} go={go} />
      <p className={`${row} mt-5`}>Geschlafen<span className="figure text-xl"><Value text={`${hours(asleep)} h`} /></span></p>
      {night.stages.length > 0 && <><span className="relative mt-1.5 block h-5 overflow-hidden rounded-md" aria-hidden>{bits(false)}</span><span className="relative mt-4 block h-5 overflow-hidden rounded-md hatch" aria-hidden>{bits(true)}</span></>}
      <p className={`${row} mt-1.5`}>Wach<span className="figure text-xl"><Value text={`${hours(awake)} h`} /></span></p>
      {night.stages.length > 0 && <p className="mt-4 flex items-center gap-3 border-t border-line pt-4 text-sm caps"><span className="size-3.5 rounded-xs bg-wach" aria-hidden /><span className="flex-1">Wachphasen</span>{usual !== null && <Arrow value={waking(day)} usual={usual} good={-1} least={1} />}<span className="figure text-2xl">{waking(day)}</span>{usual !== null && <span className="text-soft normal-case">Ø {num(usual)}</span>}</p>}
    </section>
  );
}

/** Stress der Nacht als Kurve, je fünf Minuten, darunter seine Anteile. */
export function StressCard({ day, data, past, go }: { day: Day; data: Data; past: Day[]; go: (to: string) => void }) {
  const { start, end } = day.sleep!.night, shares = day.nightStress, from = start - 1800, to = end + 1800, points: Signal = [];
  for (let t = from; t < to; t += 300) { const v = [0, 60, 120, 180, 240].flatMap((s) => data.minutes.stress(t + s) ?? []); if (v.length) points.push([t + 120, (average(v)! * 3) / 100]); }
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <Title id="nachtstress" day={day} usual={average(past.map(MARKS.nachtstress.pick))} go={go} />
      {!shares ? <p className="mt-3 text-soft">{MARKS.nachtstress.missing}</p> : <>
        <div className="mt-3"><SignalChart key={start} from={from} to={to} points={points} scale={[0, 1, 2, 3]} color="var(--color-sleep)" label={`Stress in der Nacht von ${clock(start)} bis ${clock(end)}`} idle="Stress von 0 bis 3" format={(v) => num(v, 1)} solid={[start, end]} edges={[{ time: start, text: clock(start) }, { time: end, text: clock(end) }]}
          steps={[[0, STRESS_COLOR.niedrig], [0.9, STRESS_COLOR.niedrig], [1.1, STRESS_COLOR.mittel], [1.9, STRESS_COLOR.mittel], [2.1, STRESS_COLOR.hoch], [3, STRESS_COLOR.hoch]]} /></div>
        <ul className="mt-4 space-y-3 border-t border-line pt-4">{[...STRESS].reverse().map((s) => <li key={s.name}><p className="flex items-baseline gap-2.5 text-sm caps">{s.name}<span className="figure text-base" style={{ color: s.color }}>{Math.round(shares[s.band])}%</span><span className="figure ml-auto text-xl"><Value text={`${hours((shares[s.band] / 100) * ((end - start) / 60))} h`} /></span></p><Track className="mt-1" share={shares[s.band] / 100} color={s.color} /></li>)}</ul>
      </>}
    </section>
  );
}

/** Schlafzeiten der letzten fünf Nächte, gestrichelt der Schnitt der jeweils vier Nächte davor. */
export function RhythmCard({ day, days, past, go }: { day: Day; days: Map<DayKey, Day>; past: Day[]; go: (to: string) => void }) {
  const [ref, width] = useWidth(), height = 230, top = 22, bottom = 24, left = 44, h = height - top - bottom;
  const at = (key: DayKey) => { const n = days.get(key)?.sleep?.night; return n ? bedSpan(n) : null; };
  const list = Array.from({ length: 5 }, (_, i) => { const key = shiftDay(day.key, i - 4), before = [1, 2, 3, 4].flatMap((b) => { const x = at(shiftDay(key, -b)); return x ? [x] : []; }); return { key, own: at(key), usual: before.length >= 3 ? ([average(before.map((b) => b[0]))!, average(before.map((b) => b[1]))!] as const) : null }; });
  const all = list.flatMap((l) => [...(l.own ?? []), ...(l.usual ?? [])]), lo = Math.floor((Math.min(...all) - 20) / 120) * 120, hi = Math.ceil((Math.max(...all) + 20) / 120) * 120, step = hi - lo > 960 ? 240 : 120;
  const plot = Math.max(1, width - left), slot = plot / 5, x = (i: number) => left + (i + 0.5) * slot, y = (v: number) => top + ((v - lo) / (hi - lo)) * h;
  const line = (k: 0 | 1) => { let on = false; return list.map((l, i) => { if (!l.usual) { on = false; return ""; } const p = `${on ? "L" : "M"}${x(i).toFixed(1)} ${y(l.usual[k]).toFixed(1)}`; on = true; return p; }).join(""); };
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <Title id="konstanz" day={day} usual={average(past.map(MARKS.konstanz.pick))} go={go} />
      <p className="mt-4 mb-1 flex items-center justify-end gap-2 text-sm text-soft"><span className="w-7 border-t-2 border-dashed border-ink/70" aria-hidden />Übliche Zeiten der 4 Nächte davor</p>
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={`Schlafzeiten. ${list.map((l) => `${dayName(l.key)}: ${l.own ? `${clockOf(l.own[0])} bis ${clockOf(l.own[1])}` : "keine Messung"}`).join(". ")}`}>
        {Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step).map((v) => <g key={v}><line x1={left} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={0} y={y(v) + 4} className="fill-soft text-xs tabular-nums">{clockOf(v)}</text></g>)}
        {list.map((l, i) => { const now = l.key === day.key, w = Math.min(22, slot * 0.4); return <g key={l.key}>
          {l.own && <rect x={x(i) - w / 2} width={w} y={y(l.own[0])} height={Math.max(4, y(l.own[1]) - y(l.own[0]))} rx={4} fill={now ? "var(--color-sleep)" : "var(--color-field)"} />}
          <text x={x(i)} y={height - 5} textAnchor="middle" className={`text-xs ${now ? "fill-ink font-semibold" : "fill-soft"}`}>{shortDay(l.key)}</text></g>; })}
        {([0, 1] as const).map((k) => <path key={k} d={line(k)} fill="none" stroke="var(--color-ink)" opacity={0.75} strokeWidth={1.5} strokeDasharray="5 4" />)}
        {list.map((l, i) => l.key === day.key && l.own && ([0, 1] as const).map((k) => <text key={k} x={x(i)} y={y(l.own![k]) + (k ? 16 : -7)} textAnchor="middle" className="fill-ink text-sm font-semibold tabular-nums" stroke="#1b2227" strokeWidth={4} paintOrder="stroke">{clockOf(l.own![k])}</text>))}
      </svg>}</div>
    </section>
  );
}

/** Ein Abschnitt der Zeitachse: eine Nacht oder eine ganze Woche im Schnitt. */
type Slot = { key: DayKey; tick: string; label: string; days: Day[] };
function MarkChart({ id, slots, lit, plain = false }: { id: MarkId; slots: Slot[]; lit?: string; plain?: boolean }) {
  const m = MARKS[id], own = "var(--color-sleep)", few = slots.length <= 7, base = { height: plain ? 200 : 250, label: `${m.name} von ${dateShort(slots[0].key)} bis ${slots.at(-1)!.label}`, lit, plain };
  const mean = (s: Slot, f: (d: Day) => number | null | undefined) => average(s.days.map(f)), time = (v: number) => `${hours(v)} h`, head = (s: Slot) => ({ key: s.key, tick: s.tick, label: s.label });
  const hourAxis = (top: number) => { const step = top > 360 ? 120 : top > 150 ? 60 : 30, max = Math.max(step * 2, Math.ceil(top / step) * step); return { min: 0, max, ticks: Array.from({ length: max / step + 1 }, (_, i) => i * step), axis: hours }; };
  const most = (v: (number | null)[]) => v.reduce<number>((a, b) => Math.max(a, b ?? 0), 0), hundred = { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], axis: (v: number) => num(v) };
  if (id === "nachtstress") return <><Legend items={[...STRESS].reverse()} /><ColumnChart {...base} {...hundred} idle={few ? "Anteil der Nacht" : "Anteil der Nacht, tippe für die Werte"} columns={slots.map((s) => {
    const v = STRESS.map((b) => mean(s, (d) => d.nightStress?.[b.band])), known = v[0] !== null; let from = 0;
    return { ...head(s), text: known ? STRESS.map((b, i) => `${b.name} ${num(v[i]!)} %`).join(", ") : null, parts: known ? STRESS.map((b, i) => { const p = { from, to: from + v[i]!, color: b.color }; from = p.to; return p; }) : undefined };
  })} /></>;
  if (id === "erholsam") {
    const list = slots.map((s) => ({ s, rem: mean(s, (d) => d.sleep?.night.minutes.rem ?? (d.sleep ? 0 : null)), tief: mean(s, (d) => d.sleep?.night.minutes.tief) }));
    return <><Legend items={[{ name: "Tief", color: "var(--color-tief)" }, { name: "REM", color: "var(--color-rem)" }]} /><ColumnChart {...base} {...hourAxis(most(list.map((l) => (l.rem ?? 0) + (l.tief ?? 0))))} idle="Tippe für die Werte" columns={list.map(({ s, rem, tief }) => (rem === null || tief === null ? { ...head(s), text: null }
      : { ...head(s), text: `${time(rem + tief)}, davon ${time(tief)} tief`, above: few ? hours(rem + tief) : undefined, parts: [{ from: 0, to: rem, color: "var(--color-rem)" }, { from: rem, to: rem + tief, color: "var(--color-tief)" }] }))} /></>;
  }
  if (id === "bett") {
    const list = slots.map((s) => ({ s, a: mean(s, (d) => d.sleep && bedSpan(d.sleep.night)[0]), b: mean(s, (d) => d.sleep && bedSpan(d.sleep.night)[1]) })), all = list.flatMap((l) => (l.a === null || l.b === null ? [] : [l.a, l.b])), min = Math.floor((Math.min(...all) - 30) / 120) * 120, max = Math.ceil((Math.max(...all) + 30) / 120) * 120, step = max - min > 720 ? 240 : 120;
    return <ColumnChart {...base} min={min} max={max} ticks={Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step)} axis={clockOf} down idle="Tippe für die Werte" columns={list.map(({ s, a, b }) => (a === null || b === null ? { ...head(s), text: null } : { ...head(s), text: `${clockOf(a)} bis ${clockOf(b)} Uhr`, above: few ? clockOf(a) : undefined, below: few ? clockOf(b) : undefined, parts: [{ from: a, to: b, color: own }] }))} />;
  }
  if (id === "dauer") {
    const slept = slots.map((s) => mean(s, m.pick)), need = slots.map((s) => mean(s, (d) => d.sleep && d.need)), all = [...slept, ...need].flatMap((v) => v ?? []), min = Math.floor((Math.min(...all) - 40) / 60) * 60, max = Math.ceil((Math.max(...all) + 40) / 60) * 60, step = max - min > 300 ? 120 : 60;
    return <><Legend items={[{ name: "Geschlafen", color: own }, { name: "Gebraucht", color: "var(--color-gut)" }]} /><ColumnChart {...base} min={min} max={max} ticks={Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step)} axis={hours} idle="Tippe für die Werte" columns={slots.map((s, i) => ({ ...head(s), text: slept[i] === null ? null : `${time(slept[i])} von ${time(need[i]!)}` }))}
      tracks={[{ name: "need", color: "var(--color-gut)", values: need, format: hours }, { name: "slept", color: own, values: slept, format: hours }]} /></>;
  }
  const y = slots.map((s) => mean(s, m.pick)), format = m.steps ? percent : time;
  if (few || id === "mangel") return <ColumnChart {...base} {...(m.steps ? hundred : hourAxis(Math.max(120, most(y))))} idle="Tippe für die Werte" columns={slots.map((s, i) => ({ ...head(s), text: y[i] === null ? null : format(y[i]), above: few && y[i] !== null ? (m.steps ? `${num(y[i])}%` : hours(y[i])) : undefined, parts: y[i] === null ? undefined : [{ from: 0, to: y[i], color: own }] }))} />;
  const known = y.flatMap((v) => v ?? []), avg = average(known)!;
  return <LineChart height={240} label={m.name} points={slots.map((s, i) => ({ label: s.label, y: y[i] }))} color={own} bridge={3} dots usual={avg} low={Math.max(0, Math.min(...known) - 4)} high={Math.min(100, Math.max(...known) + 4)} format={format} idle={`Schnitt ${format(avg)}, gestrichelt`} ticks={slots.flatMap((s, i) => (s.tick ? [{ at: i, text: s.tick }] : []))} />;
}
/** `count` Nächte bis `end`. Ein halbes Jahr fasst je sieben zusammen, sonst zappelt es. */
function slotsOf(days: Map<DayKey, Day>, end: DayKey, count: number): Slot[] {
  const size = count > 60 ? 7 : 1, n = count / size, every = n <= 7 ? 1 : Math.ceil(n / 5);
  return Array.from({ length: n }, (_, i) => {
    const key = shiftDay(end, (i - n) * size + 1), list = Array.from({ length: size }, (_, k) => days.get(shiftDay(key, k))).filter((d) => d !== undefined);
    return { key, days: list, label: size > 1 ? `Woche ab ${dateShort(key)}` : dayName(key), tick: (n - 1 - i) % every ? "" : n <= 7 ? shortDay(key) : dateShort(key) };
  });
}

/** Die letzten sieben Nächte in jedem Schlafwert. Antippen öffnet den langen Verlauf. */
export function WeekTrends({ day, days, go }: { day: Day; days: Map<DayKey, Day>; go: (to: string) => void }) {
  const slots = slotsOf(days, day.key, 7);
  return (
    <section className="mt-9"><h2 className="text-2xl font-medium">Wochentrends</h2>
      {IDS.map((id) => (
        // Die ganze Karte lässt sich antippen, für Tastatur und VoiceOver zählt der Knopf im Kopf.
        <section key={id} className="mt-3 cursor-pointer rounded-2xl bg-panel p-4 active:opacity-80" onClick={() => go(`wert/${id}`)}>
          <h3><button type="button" className="mb-2 flex min-h-8 w-full items-center justify-between text-left text-sm caps">{MARKS[id].name}<ChevronRight className="size-5 text-soft" aria-hidden /></button></h3>
          {slots.some((s) => s.days.some((d) => MARKS[id].pick(d) !== null)) ? <MarkChart id={id} slots={slots} lit={day.key} plain /> : <p className="text-soft">In dieser Woche gibt es keine Werte. {MARKS[id].missing}</p>}
        </section>
      ))}
    </section>
  );
}

const SPANS = [{ days: 7, tab: "W", name: "Woche", before: "in der Woche davor" }, { days: 30, tab: "M", name: "Monat", before: "in den 30 Tagen davor" }, { days: 182, tab: "6M", name: "Sechs Monate", before: "im halben Jahr davor" }];

/** Verlauf eines Schlafwerts mit Schnitt, Vergleich zum Zeitraum davor und Aufteilung der Nächte. */
export function SleepMark({ id, day, days, back, go }: { id: MarkId; day: Day; days: Map<DayKey, Day>; back: () => void; go: (to: string) => void }) {
  const [pick, setPick] = useState(0), [page, setPage] = useState(0), m = MARKS[id], span = SPANS[pick], first = days.keys().next().value!, end = shiftDay(day.key, -page * span.days), from = shiftDay(end, 1 - span.days);
  const slots = slotsOf(days, end, span.days), list = slots.flatMap((s) => s.days), values = list.flatMap((d) => m.pick(d) ?? []), headline = m.mean ?? m.pick, mean = average(list.map(headline));
  const old = slotsOf(days, shiftDay(from, -1), span.days).flatMap((s) => s.days).flatMap((d) => headline(d) ?? []), was = old.length >= Math.min(7, span.days / 2) ? average(old) : null;
  const inTime = !m.steps || !!m.mean, show = inTime ? (v: number) => `${hours(v)} h` : percent, one = inTime ? "Minute" : "Punkt", many = inTime ? "Minuten" : "Punkte";
  const diff = mean === null || was === null ? null : Math.round(mean) - Math.round(was), tone = !diff || !m.good ? undefined : Math.sign(diff) === m.good ? "var(--color-gut)" : "var(--color-warm)", counts = m.steps ? [2, 1, 0].map((l) => ({ l, n: values.filter((v) => levelOf(m.steps!, v) === l).length })) : [];
  return (
    <>
      <Back onClick={back} />
      <h1 className="sr-only">{m.name}</h1>
      <label className="relative mt-2 flex min-h-14 items-center gap-3 rounded-2xl bg-panel px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink"><m.icon className="size-6 shrink-0 text-soft" aria-hidden /><span className="min-w-0 flex-1 caps" aria-hidden>{m.name}</span><ChevronDown className="size-5 shrink-0" aria-hidden />
        <select className="absolute inset-0 size-full cursor-pointer text-base opacity-0" aria-label="Schlafwert wählen" value={id} onChange={(e) => go(`wert/${e.target.value}`)}>{IDS.map((x) => <option key={x} value={x}>{MARKS[x].name}</option>)}</select></label>
      <div className="mt-6 flex flex-wrap items-start justify-between gap-x-3 gap-y-4">
        <div><p className="text-sm text-soft caps">{m.meanName ?? "Schnitt"}</p><p className="figure mt-1 text-5xl leading-none">{mean === null ? "–" : <Value text={show(mean)} />}</p></div>
        <div className="flex rounded-xl bg-panel p-1">{SPANS.map((s, i) => <button key={s.tab} type="button" aria-label={s.name} aria-pressed={pick === i} onClick={() => { setPick(i); setPage(0); }} className={`min-h-11 min-w-12 rounded-lg px-3 text-sm ${pick === i ? "bg-raised font-semibold" : "text-soft"}`}>{s.tab}</button>)}</div>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <button type="button" className="-ml-2.5 grid size-11 place-items-center disabled:opacity-35" aria-label="Früherer Zeitraum" disabled={from <= first} onClick={() => setPage(page + 1)}><ChevronLeft className="size-6" aria-hidden /></button>
        <p className="text-center tabular-nums" aria-live="polite">{dateShort(from)} bis {dateShort(end)}</p>
        <button type="button" className="-mr-2.5 grid size-11 place-items-center disabled:opacity-35" aria-label="Späterer Zeitraum" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronRight className="size-6" aria-hidden /></button>
      </div>
      <p className="mt-3 text-lg text-pretty">{mean === null ? `In diesem Zeitraum gibt es keine Werte. ${m.missing}` : diff === null ? "Für einen Vergleich fehlen noch Nächte aus dem Zeitraum davor."
        : diff === 0 ? <>Unverändert gegenüber {show(was!)} {span.before}.</> : <><b className="font-semibold" style={{ color: tone }}>{Math.abs(diff) >= 60 && inTime ? `${hours(Math.abs(diff))} Stunden` : `${Math.abs(diff)} ${Math.abs(diff) === 1 ? one : many}`} {diff > 0 ? "mehr" : "weniger"}</b> als {span.before}, da waren es {show(was!)}.</>}</p>
      {mean !== null && <div className="mt-5 rounded-2xl bg-panel p-4"><MarkChart key={`${id}${end}${pick}`} id={id} slots={slots} /></div>}
      {values.length > 0 && counts.length > 0 && <section className="mt-6"><h2 className="flex items-baseline gap-2 text-sm caps">Aufteilung<span className="font-normal text-soft normal-case tracking-normal">{values.length} {values.length === 1 ? "Nacht" : "Nächte"}</span></h2>
        <div className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded-md" aria-hidden>{counts.filter((c) => c.n).map((c) => <span key={c.l} style={{ flexGrow: c.n, background: LEVELS[c.l][1] }} />)}</div>
        <ul className="mt-3">{counts.map((c) => <li key={c.l} className="flex min-h-10 items-center gap-3 text-lg"><span className="size-3 rounded-xs" style={{ background: LEVELS[c.l][1] }} aria-hidden /><b className="figure min-w-9">{c.n}×</b><span>{LEVELS[c.l][0]}</span><span className="text-soft">{rangeText(m.steps!, c.l)}</span></li>)}</ul></section>}
      <p className="mt-6 text-pretty text-soft">{m.about}</p>
    </>
  );
}
