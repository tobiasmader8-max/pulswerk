import { Activity, BedDouble, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, Clock3, Dumbbell, Gauge, Heart, HeartPulse, Hourglass, Info, MoonStar, Plus, Repeat, Sparkles, Star, Timer, Zap, type LucideIcon, Flame } from "lucide-react";
import { useState } from "react";
import { clock, dateShort, dayName, exact, fine, hours, num, shortDay } from "../lib/format";
import { nameOf } from "../lib/sports";
import { meaning } from "../lib/meaning";
import { bedSpan, type Day, type StressBand } from "../lib/metrics";
import { dayKey, shiftDay, type Data, type DayKey, type Journal } from "../lib/model";
import { ColumnChart } from "../ui/columns";
import { SignalChart, useWidth, type Signal } from "../ui/charts";
import { Arrow, BAND_COLOR, enough, OpenCard, STRESS_COLOR, Value } from "../ui/parts";
import { Track, vitalLook } from "../ui/sheet";
import { average } from "../ui/trend";
import { MonthChart, WeeksChart } from "../ui/months";
import { BLOCK, BLOCKS, niceTicks, monthOf, sumTicks } from "../lib/months";
import { METRICS, vitalsOf, vitalTone } from "./home";

export type MarkId = "schlafwert" | "dauer" | "bedarf" | "erholsam" | "konstanz" | "bett" | "effizienz" | "abfall" | "nachtstress" | "mangel" | "erholung" | "hrv" | "rhr" | "breath" | "temperature" | "spo2" | "last" | "zonen13" | "zonen45" | "kraft" | "training" | "steps" | "kalorien";
type Mark = {
  name: string; icon: LucideIcon; /** 0 heißt: weder mehr noch weniger ist besser. */ good: 1 | -1 | 0; /** Grenzen zu ausreichend und optimal, nur bei Prozenten. */ steps?: [number, number];
  /** Name, wo ein zweiter Wert gleich heißt. */ long?: string;
  /** Zählt als Summe der Woche, in Minuten. Jeder Teil hat seine Farbe. */ total?: { parts: { name: string; color: string; pick: (d: Day) => number }[]; /** Eigene Aufteilung, wenn sie feiner ist als die Teile. */ split?: (list: Day[]) => { name: string; value: number; color: string }[]; note: string; /** Knopf zum Wochenziel. */ goal: string };
  /** Weder Prozent noch Zeit: eigene Schreibweise, `digits` Nachkommastellen im Vergleich. */ own?: { format: (v: number) => string; short: (v: number) => string; digits: number }; color?: string; levels?: [string, string][]; scale?: { max: number };
  pick: (d: Day) => number | null; /** Was der Schnitt zeigt, sonst `pick`. In Minuten. */ mean?: (d: Day) => number | null; meanName?: string; about: string; missing: string;
};
const NO_NIGHT = "Dafür fehlt die Nacht.";
const inBed = (d: Day) => (d.sleep ? (d.sleep.night.end - d.sleep.night.start) / 60 : null);
/** Nachtwerte des Körpers stammen aus derselben Liste wie im Health Monitor. */
const vital = (id: "hrv" | "rhr" | "breath" | "temperature" | "spo2", about: string): Mark => { const m = METRICS[id], exactly = id === "hrv" || id === "rhr" ? fine : m.format; return { name: m.name, icon: m.icon, good: m.good, pick: m.pick, about, missing: "Dafür fehlt eine Nacht mit genug Messwerten.", color: "#63a8e6", own: { format: (v) => `${exactly(v)} ${id === "breath" ? "/min" : m.unit}`, short: exactly, digits: id === "temperature" ? 2 : 1 } }; };
/** Minuten je Art der Krafteinheit, die längste zuerst. */
function strengthOf(list: Day[]) {
  const sums = new Map<string, number>();
  for (const { workout: w, stats } of list.flatMap((d) => d.workouts)) if (w.sport === "strength") sums.set(nameOf(w), (sums.get(nameOf(w)) ?? 0) + stats.active / 60);
  return [...sums].sort((a, b) => b[1] - a[1]).map(([name, value], i) => ({ name, value, color: `color-mix(in srgb, var(--color-strain) ${Math.max(30, 100 - i * 30)}%, #fff)` }));
}
/** Ohne Puls und ohne Aktivität ist ein Tag unbekannt, nicht null. */
const measured = (d: Day, v: number) => (d.strain === null && !d.workouts.length ? null : v);
const zoneMark = (name: string, icon: LucideIcon, zones: number[], about: string, goal: string): Mark => ({
  name, icon, good: 1, pick: (d) => measured(d, zones.reduce((n, z) => n + d.zones[z], 0)), about, missing: "Dafür fehlt der Puls am Tag.",
  total: { parts: zones.map((z) => ({ name: `Zone ${z}`, color: `var(--color-zone${z})`, pick: (d: Day) => d.zones[z] })), note: "Zählt Aktivitäten und Zeiten, in denen dein Puls bei Bewegung erhöht war.", goal },
});
/** Prozentwerte haben `steps`, alle ohne `own` und `steps` zählen in Minuten. */
export const MARKS: Record<MarkId, Mark> = {
  schlafwert: { name: "Schlafwert", icon: Star, good: 1, steps: [70, 85], pick: (d) => d.sleepScore, about: "Beginnt bei 100, jeder Mangel zieht ab. Am meisten zählt, wie viel deines Bedarfs du geschlafen hast: Eine Stunde weniger kostet rund 9 Punkte, dazu fehlen dann meist Tief- und REM-Schlaf. Bis zu 35 Punkte kostet zu wenig Tiefschlaf, je bis zu 25 ein geringer Pulsabfall und ungewohnte Schlafzeiten, bis zu 12 zu wenig REM und bis zu 10 langes Wachliegen.", missing: NO_NIGHT },
  dauer: { name: "Schlaf vs. Bedarf", long: "Schlaf vs. Bedarf (Stunden)", icon: BedDouble, good: 1, pick: (d) => d.sleep?.asleep ?? null, meanName: "Ø geschlafen", about: "Wie lange du geschlafen hast, neben dem, was du in dieser Nacht gebraucht hättest.", missing: NO_NIGHT },
  bedarf: { name: "Schlaf vs. Bedarf", long: "Schlaf vs. Bedarf (%)", icon: Clock3, good: 1, steps: [70, 85], pick: (d) => (d.covered === null ? null : Math.min(100, d.covered)), about: "Wie viel deines Schlafbedarfs du in der Nacht erreicht hast. Der Bedarf steigt mit Schlafmangel und Belastung und sinkt, wenn du am Tag geschlafen hast.", missing: NO_NIGHT },
  erholsam: { name: "Erholsamer Schlaf", icon: Sparkles, good: 1, pick: (d) => (d.sleep ? d.sleep.night.minutes.tief + (d.sleep.night.minutes.rem ?? 0) : null), about: "Tiefschlaf und REM-Schlaf zusammen. In diesen Phasen erholen sich Körper und Kopf am meisten.", missing: NO_NIGHT },
  konstanz: { name: "Schlafkonstanz", icon: Repeat, good: 1, steps: [70, 80], pick: (d) => d.rhythm, about: "Wie ähnlich du zu den vier Nächten davor ins Bett gehst und aufstehst. Immer dieselben Zeiten ergeben 100 %.", missing: "Dafür braucht es drei der vier Nächte davor." },
  bett: { name: "Zeit im Bett", icon: Timer, good: 0, pick: inBed, about: "Wann deine Nacht begann und endete, Wachphasen eingerechnet.", missing: NO_NIGHT },
  effizienz: { name: "Schlafeffizienz", icon: MoonStar, good: 1, steps: [80, 90], pick: (d) => d.sleep?.efficiency ?? null, about: "Der Anteil der Zeit im Bett, in der du wirklich geschlafen hast.", missing: NO_NIGHT },
  abfall: { name: "Pulsabfall", icon: HeartPulse, good: 1, steps: [12, 20], pick: (d) => d.dip, about: "Wie viel niedriger dein Puls im Schlaf liegt als sonst am Tag, im Schnitt der letzten 14 Tage und ohne Aktivitäten. Ein kräftiger Abfall zeigt, dass Herz und Kreislauf zur Ruhe kommen. Alkohol, spätes Essen und späte harte Einheiten verringern ihn.", missing: "Dafür braucht es genug Puls am Tag und in der Nacht." },
  nachtstress: { name: "Hoher Schlafstress", icon: Gauge, good: -1, steps: [20, 10], pick: (d) => d.nightStress && Math.round(d.nightStress.hoch), mean: (d) => d.nightStress && (d.nightStress.hoch / 100) * (inBed(d) ?? 0), meanName: "Ø hoher Stress", about: "Der Anteil der Nacht mit hohem Stress. Es gelten dieselben Grenzen wie im Stressmonitor: niedrig unter 1, mittel bis 2, hoch ab 2 von 3. Im Schlaf ist hoher Stress selten, mehr davon kommt oft nach Alkohol, spätem Essen oder hartem Training.", missing: "Für diese Nacht hat der Strap keine Stresswerte geliefert." },
  mangel: { name: "Schlafmangel", icon: Hourglass, good: -1, pick: (d) => d.shortfall, about: "Wie viel dir pro Nacht im Schnitt zum Schlafziel fehlt, aus den letzten zwei Wochen. Jüngere Nächte zählen mehr.", missing: "Dafür braucht es sieben Nächte aus zwei Wochen." },
  erholung: { name: "Erholung", icon: Activity, good: 1, steps: [34, 67], levels: [["Niedrig", BAND_COLOR.niedrig], ["Mittel", BAND_COLOR.mittel], ["Gut", BAND_COLOR.gut]], pick: (d) => d.recovery?.score ?? null, about: "Wie bereit dein Körper für Belastung ist, verglichen mit dir selbst. Rund 50 ist deine normale Nacht. Die HRV zählt gut doppelt so viel wie der Ruhepuls und dreimal so viel wie der Schlaf, im Tiefschlaf am stärksten. Atmung, Temperatur und Sauerstoff ziehen nur ab, wenn sie auffallen.", missing: "Dafür braucht es sieben Nächte mit HRV und Puls." },
  hrv: vital("hrv", "Die Herzfrequenzvariabilität misst, wie stark der Abstand zwischen deinen Herzschlägen schwankt. Hohe Werte sprechen für Erholung, Alkohol, Stress, harte Einheiten und Infekte drücken sie. Vergleiche nur mit dir selbst, zwischen Menschen sind die Unterschiede groß."),
  rhr: vital("rhr", "Dein niedrigster ruhiger Puls in der Nacht. Mit besserer Ausdauer sinkt er über Wochen, nach Alkohol, spätem Essen, hartem Training oder bei einem Infekt liegt er höher."),
  breath: vital("breath", "So oft atmest du im Schlaf pro Minute. Der Wert ist von Nacht zu Nacht sehr stabil, ein deutlicher Anstieg passt oft zu einem Infekt oder starker Belastung."),
  temperature: vital("temperature", "Die Temperatur deiner Haut im Schlaf, nicht die des Körpers. Zimmer, Decke, Alkohol, Zyklus und Infekte verschieben sie."),
  spo2: vital("spo2", "Der Anteil des Bluts, der Sauerstoff trägt, im Schnitt der Nacht. Zepp zeigt stattdessen groß die letzte Einzelmessung. Am Arm ist die Messung ungenau, ein locker sitzender Strap oder große Höhe senken sie."),
  last: { name: "Belastung", icon: Zap, good: 0, color: "var(--color-strain)", scale: { max: 21 }, own: { format: (v) => num(v, 1), short: (v) => num(v, 1), digits: 1 }, pick: (d) => d.strain, about: "Die Belastung geht von 0 bis 21 und wächst mit Puls und Dauer, hohe Zonen zählen viel stärker. Krafttraining, Klettern und Intervalle bekommen etwas dazu. Je höher sie schon ist, desto mehr braucht es für den nächsten Punkt. Darum ist der Tag nicht die Summe der Aktivitäten.", missing: "Dafür fehlt der Puls am Tag." },
  zonen13: zoneMark("Pulszonen 1–3", Heart, [1, 2, 3], "Lockere bis mittlere Zeit. Sie baut Ausdauer auf und erholt dich zwischen harten Einheiten.", "Ziel für Pulszonen im Wochenplan setzen"),
  zonen45: zoneMark("Pulszonen 4–5", HeartPulse, [4, 5], "Harte Zeit nahe am Maximalpuls. Sie steigert deine VO₂max, braucht danach aber am meisten Erholung.", "Ziele im Wochenplan setzen"),
  kraft: { name: "Krafttraining", icon: Dumbbell, good: 1, pick: (d) => measured(d, d.workouts.reduce((n, { workout: w, stats }) => n + (w.sport === "strength" ? stats.active / 60 : 0), 0)), about: "Die aktive Zeit deiner Krafteinheiten, ohne Pausen.", missing: "Dafür fehlen Tage mit Daten.",
    total: { parts: [{ name: "Krafttraining", color: "var(--color-strain)", pick: (d) => d.workouts.reduce((n, { workout: w, stats }) => n + (w.sport === "strength" ? stats.active / 60 : 0), 0) }], split: strengthOf, note: "Zählt alle Aktivitäten vom Typ Krafttraining.", goal: "Kraft-Ziel im Wochenplan setzen" } },
  training: { name: "Trainingszeit", icon: Timer, good: 0, color: "var(--color-strain)", pick: (d) => (d.strain === null && !d.workouts.length ? null : d.workouts.reduce((n, w) => n + w.stats.active / 60, 0)), about: "Die aktive Zeit aller Aktivitäten eines Tages, ohne Pausen.", missing: "Dafür fehlen Tage mit Daten." },
  steps: { name: "Schritte", icon: METRICS.steps.icon, good: 1, color: "var(--color-strain)", own: { format: (v) => num(v), short: (v) => num(v), digits: 0 }, pick: (d) => d.steps, about: "", missing: "Dafür fehlen Tage mit Daten." },
  kalorien: { name: "Kalorien", icon: Flame, good: 0, color: "var(--color-strain)", own: { format: (v) => `${num(v)} kcal`, short: (v) => num(v), digits: 0 }, pick: (d) => d.kcal, about: "Dein geschätzter Verbrauch: der Grundumsatz aus Alter, Gewicht und Geschlecht, dazu Aktivitäten, Schritte und Zeiten mit erhöhtem Puls. Ein Armband kann das nur ungefähr bestimmen.", missing: "Dafür braucht es Alter und Gewicht im Profil und Tage mit Puls." },
};
export const VITALS = ["hrv", "rhr", "breath", "temperature", "spo2"], isVital = (id: MarkId) => VITALS.includes(id);
/** Der Tag gehört in die Kategorie, in der sein Wert steht. Auf der Seite lässt sich nur darin wechseln. */
export const GROUPS = { schlaf: ["schlafwert", "dauer", "bedarf", "erholsam", "konstanz", "bett", "effizienz", "abfall", "nachtstress", "mangel"], erholung: ["erholung", "hrv", "rhr", "breath", "temperature", "spo2"], belastung: ["last", "zonen13", "zonen45", "steps", "kalorien", "kraft", "training"] } satisfies Record<string, MarkId[]>;
export type Group = keyof typeof GROUPS;
export const groupOf = (id: MarkId) => (Object.keys(GROUPS) as Group[]).find((g) => (GROUPS[g] as MarkId[]).includes(id))!;
export const formatOf = (m: Mark) => m.own?.format ?? (m.steps ? percent : (v: number) => `${hours(v)} h`), shortOf = (m: Mark) => m.own?.short ?? (m.steps ? (v: number) => `${num(v)}%` : hours);
/** Der Bedarf fehlt hier, er hat auf der Schlafseite seine eigene Karte. */
const GLANCE: MarkId[] = ["konstanz", "effizienz", "abfall", "nachtstress"];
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
        return <li key={id}><button type="button" className="flex min-h-16 w-full items-center gap-2.5 text-left active:opacity-80" onClick={() => go(`wert/${id}`)}><Icon className="size-5 shrink-0 text-soft max-[350px]:hidden" aria-hidden /><span className="min-w-0 flex-1 text-sm caps max-[350px]:text-sm max-[350px]:tracking-normal">{name}</span><Dashes level={level} /><span className="figure min-w-13 text-right text-xl">{v === null ? "–" : <Value text={percent(v)} />}</span>{level !== null && <span className="sr-only">{LEVELS[level][0]}</span>}<ChevronRight className="-ml-1 size-5 shrink-0 text-soft" aria-hidden /></button></li>;
      })}</ul>
      <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-sm text-soft" aria-hidden>{LEVELS.map(([text, color]) => <span key={text} className="flex items-center gap-2"><span className="h-1.5 w-4 rounded-xs" style={{ background: color }} />{text}</span>)}</p>
    </section>
  );
}

const Title = ({ id, day, usual, young, go }: { id: MarkId; young: boolean; day: Day; usual: number | null; go: (to: string) => void }) => {
  const m = MARKS[id], v = m.pick(day);
  return <button type="button" className="block w-full text-left active:opacity-80" onClick={() => go(`wert/${id}`)}><span className="flex min-h-7 items-center justify-between text-sm caps">{m.name}<ChevronRight className="size-5 text-soft" aria-hidden /></span>
    <span className="figure mt-1 flex items-center gap-3 text-3xl leading-none">{v === null ? "–" : <Value text={percent(v)} />}{v !== null && usual !== null && <Arrow value={v} usual={usual} good={m.good} least={1} young={young} />}</span>
    {usual !== null && <span className="mt-1.5 block text-sm text-soft">Ø {percent(usual)}</span>}</button>;
};

/** Woher der Grundbedarf kommt. */
export const goalName = (own: boolean) => (own ? "Dein Bedarf" : "Schlafziel");
/** Geschlafen gegen gebraucht, der Bedarf aufgeteilt nach seinen Gründen. */
export function NeedCard({ day, past, go }: { day: Day; past: Day[]; go: (to: string) => void }) {
  const s = day.sleep!, n = day.needs, whole = Math.max(s.asleep, n.total), color = { goal: "var(--color-field)", strain: "var(--color-strain)", debt: "var(--color-wach)" };
  const parts = [["goal", goalName(!!n.own), n.goal, hours(n.goal)], ["strain", "Belastung am Vortag", n.strain, `+${hours(n.strain)}`], ["debt", "Schlafmangel", n.debt, `+${hours(n.debt)}`]] as const;
  const row = "flex items-baseline justify-between text-sm caps";
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <Title id="bedarf" young={!enough(past.length)} day={day} usual={average(past.map(MARKS.bedarf.pick))} go={go} />
      <p className={`${row} mt-5`}>Geschlafen<span className="figure text-xl"><Value text={`${hours(s.asleep)} h`} /></span></p>
      <span className="mt-1.5 block h-6 rounded-md bg-linear-to-r from-sleep/5 to-sleep to-60%" style={{ width: `${(s.asleep / whole) * 100}%` }} aria-hidden />
      <span className="mt-3 flex h-6 gap-0.5 overflow-hidden rounded-md" style={{ width: `${(n.total / whole) * 100}%` }} aria-hidden>{parts.map(([k, , min]) => min > 0 && <span key={k} className={k === "goal" ? "bg-linear-to-r from-field/5 to-field to-70%" : ""} style={{ flexGrow: min, background: k === "goal" ? undefined : color[k] }} />)}</span>
      <p className={`${row} mt-1.5`}>Gebraucht<span className="figure text-xl"><Value text={`${hours(n.total)} h`} /></span></p>
      <ul className="mt-3 rounded-xl bg-ground/60 px-4 py-2">{parts.map(([k, name, , text]) => <li key={k} className="flex min-h-9 items-center gap-3"><span className="size-3.5 rounded-xs" style={{ background: color[k] }} aria-hidden /><span className="flex-1">{name}</span><span className="figure">{text}</span></li>)}{n.nap > 0 && <li className="flex min-h-9 items-center gap-3"><span className="size-3.5 rounded-xs border border-field" aria-hidden /><span className="flex-1">Am Tag geschlafen</span><span className="figure">−{hours(n.nap)}</span></li>}</ul>
      {n.own && <p className="mt-3 text-sm text-soft">Dein Bedarf folgt aus deinen letzten 60 Nächten.</p>}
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
      <Title id="effizienz" young={!enough(past.length)} day={day} usual={average(past.map(MARKS.effizienz.pick))} go={go} />
      <p className={`${row} mt-5`}>Geschlafen<span className="figure text-xl"><Value text={`${hours(asleep)} h`} /></span></p>
      {night.stages.length > 0 && <><span className="relative mt-1.5 block h-6 overflow-hidden rounded-md" aria-hidden>{bits(false)}</span><span className="relative mt-4 block h-6 overflow-hidden rounded-md hatch" aria-hidden>{bits(true)}</span></>}
      <p className={`${row} mt-1.5`}>Wach<span className="figure text-xl"><Value text={`${hours(awake)} h`} /></span></p>
      {night.stages.length > 0 && <p className="mt-4 flex items-center gap-3 border-t border-line pt-4 text-sm caps"><span className="size-3.5 rounded-xs bg-wach" aria-hidden /><span className="flex-1">Wachphasen</span>{usual !== null && <Arrow value={waking(day)} usual={usual} good={-1} least={1} young={!enough(past.length)} />}<span className="figure text-xl">{waking(day)}</span>{usual !== null && <span className="text-soft normal-case">Ø {num(usual)}</span>}</p>}
    </section>
  );
}

/** Stress der Nacht als Kurve, je fünf Minuten, darunter seine Anteile. */
export function StressCard({ day, data, past, go }: { day: Day; data: Data; past: Day[]; go: (to: string) => void }) {
  const { start, end } = day.sleep!.night, shares = day.nightStress, middle = 1, high = 2, from = start - 1800, to = end + 1800, points: Signal = [];
  for (let t = from; t < to; t += 300) { const v = [0, 60, 120, 180, 240].flatMap((s) => data.minutes.stress(t + s) ?? []); if (v.length) points.push([t + 120, (average(v)! * 3) / 100]); }
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <Title id="nachtstress" young={!enough(past.length)} day={day} usual={average(past.map(MARKS.nachtstress.pick))} go={go} />
      {!shares ? <p className="mt-3 text-soft">{MARKS.nachtstress.missing}</p> : <>
        <div className="mt-1"><SignalChart flat key={start} from={from} to={to} points={points} scale={[0, 1, 2, 3]} color={STRESS_COLOR.niedrig} label={`Stress in der Nacht von ${clock(start)} bis ${clock(end)}`} idle="" format={(v) => num(v, 1)} asleep={[start, end]} edges={[{ time: to, text: clock(to) }]}
          steps={[[0, STRESS_COLOR.niedrig], [middle - 0.1, STRESS_COLOR.niedrig], [middle + 0.1, STRESS_COLOR.mittel], [high - 0.1, STRESS_COLOR.mittel], [high + 0.1, STRESS_COLOR.hoch], [3, STRESS_COLOR.hoch]]} /></div>
        <ul className="mt-6 space-y-4">{[...STRESS].reverse().map((s) => <li key={s.name}><p className="flex items-baseline gap-2.5 text-sm caps">{s.name}<span className="figure text-base" style={{ color: s.color }}>{Math.round(shares[s.band])}%</span><span className="figure ml-auto text-xl"><Value text={`${hours((shares[s.band] / 100) * ((end - start) / 60))} h`} /></span></p><Track className="mt-1" share={shares[s.band] / 100} color={s.color} /></li>)}</ul>
      </>}
    </section>
  );
}

/** Schlafzeiten der letzten fünf Nächte, gestrichelt der Schnitt der jeweils vier Nächte davor. */
export function RhythmCard({ day, days, past, go }: { day: Day; days: Map<DayKey, Day>; past: Day[]; go: (to: string) => void }) {
  const [ref, width] = useWidth(), height = 240, top = 24, bottom = 26, left = 44, h = height - top - bottom;
  const at = (key: DayKey) => { const n = days.get(key)?.sleep?.night; return n ? bedSpan(n) : null; };
  const list = Array.from({ length: 5 }, (_, i) => { const key = shiftDay(day.key, i - 4), before = [1, 2, 3, 4].flatMap((b) => { const x = at(shiftDay(key, -b)); return x ? [x] : []; }); return { key, own: at(key), usual: before.length >= 3 ? ([average(before.map((b) => b[0]))!, average(before.map((b) => b[1]))!] as const) : null }; });
  const all = list.flatMap((l) => [...(l.own ?? []), ...(l.usual ?? [])]), lo = Math.floor((Math.min(...all) - 60) / 240) * 240, hi = Math.ceil((Math.max(...all) + 60) / 240) * 240, step = 240;
  const plot = Math.max(1, width - left), slot = plot / 5, x = (i: number) => left + (i + 0.5) * slot, y = (v: number) => top + ((v - lo) / (hi - lo)) * h;
  const line = (k: 0 | 1) => { let on = false; return list.map((l, i) => { if (!l.usual) { on = false; return ""; } const p = `${on ? "L" : "M"}${x(i).toFixed(1)} ${y(l.usual[k]).toFixed(1)}`; on = true; return p; }).join(""); };
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <Title id="konstanz" young={!enough(past.length)} day={day} usual={average(past.map(MARKS.konstanz.pick))} go={go} />
      <p className="mt-4 mb-1 flex items-center justify-end gap-2 text-sm caps text-soft"><span className="w-7 border-t-2 border-dashed border-ink/70" aria-hidden />Übliche Zeiten</p>
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={`Schlafzeiten. ${list.map((l) => `${dayName(l.key)}: ${l.own ? `${clockOf(l.own[0])} bis ${clockOf(l.own[1])}` : "keine Messung"}`).join(". ")}`}>
        {Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step).map((v) => <g key={v}><line x1={left} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={0} y={y(v) + 4} className="fill-soft text-sm tabular-nums">{clockOf(v)}</text></g>)}
        {list.map((l, i) => { const now = l.key === day.key, w = Math.min(18, slot * 0.38); return <g key={l.key}>
          {l.own && <rect x={x(i) - w / 2} width={w} y={y(l.own[0])} height={Math.max(4, y(l.own[1]) - y(l.own[0]))} rx={2} fill={now ? "var(--color-sleep)" : "#fff"} opacity={now ? 1 : 0.28} />}
          <text x={x(i)} y={height - 5} textAnchor="middle" className={`text-sm ${now ? "fill-ink font-semibold" : "fill-soft"}`}>{shortDay(l.key)}</text></g>; })}
        {([0, 1] as const).map((k) => <path key={k} d={line(k)} fill="none" stroke="var(--color-ink)" opacity={0.75} strokeWidth={1.5} strokeDasharray="5 4" />)}
        {list.map((l, i) => l.key === day.key && l.own && ([0, 1] as const).map((k) => <text key={k} x={x(i)} y={y(l.own![k]) + (k ? 16 : -7)} textAnchor="middle" className="fill-sleep text-sm font-semibold tabular-nums" stroke="#1b2227" strokeWidth={4} paintOrder="stroke">{clockOf(l.own![k])}</text>))}
      </svg>}</div>
    </section>
  );
}

/** Das halbe Jahr sieht bei jedem Wert gleich aus. */
function HalfYear({ id, slots }: { id: MarkId; slots: Slot[] }) {
  const m = MARKS[id], pick = m.mean ?? m.pick, values = slots.map((s) => ({ key: s.key, value: s.day && settled(id, s.key) ? pick(s.day) ?? null : null })), known = values.flatMap((v) => v.value ?? []), time = !m.own && (!m.steps || !!m.mean), percents = !m.own && !time;
  const zero = COLUMNS.includes(id) || id === "training" || id === "mangel", low = zero ? 0 : Math.min(...known), high = Math.max(...known), limit = percents ? 100 : id === "last" ? 21 : id === "spo2" ? 100 : Infinity;
  const ticks = niceTicks(Math.max(0, low), Math.min(limit, Math.max(high, low + (time ? 30 : 0.3))), time), short = time ? hours : m.own ? (v: number) => num(v, id === "hrv" || id === "rhr" || id === "spo2" || id === "steps" || id === "kalorien" ? 0 : 1) : shortOf(m);
  // Bei Prozent und Grad führt ein Anteil in die Irre, darum steht dort der Abstand.
  const change = (from: number, to: number) => { const plain = percents || id === "temperature" || id === "spo2", digits = id === "temperature" || id === "spo2" ? 1 : 0, v = plain ? to - from : from ? ((to - from) / from) * 100 : 0, size = num(Math.abs(v), digits); if (time && from < 20) { const m = Math.round(to) - Math.round(from); return m ? `${m > 0 ? "+" : "−"}${Math.abs(m)} min` : ""; }
    return Number(Math.abs(v).toFixed(digits)) === 0 ? "" : `${v > 0 ? "+" : "−"}${size}${plain ? "" : "%"}`; };
  return <MonthChart flat={groupOf(id) === "schlaf"} values={values} ticks={ticks} axis={(v) => (time ? hours(v) : percents ? `${num(v)}%` : num(v, v % 1 ? 1 : 0))} brief={short} format={time ? (v) => `${hours(v)} h` : formatOf(m)} change={change} good={m.good} label={`${m.name} im halben Jahr`} />;
}

/** Schon in der Woche eine Linie: Sie bewegen sich in einem engen Bereich oder zählen als Verlauf. */
const LINES: MarkId[] = ["effizienz", "abfall"];
/** Bleiben auch im Monat Säulen. */
const COLUMNS: MarkId[] = ["last", "steps", "kalorien"];
/** Ein Abschnitt der Zeitachse: ein Tag, ohne Daten leer. */
type Slot = { key: DayKey; tick: string; sub?: string; label: string; day: Day | null };
/** Diese Werte wachsen bis zum Abend, der laufende Tag zählt darum nicht in ihren Schnitt und nicht in den Vergleich. */
export const settled = (id: MarkId, key: DayKey) => !(GROUPS.belastung as MarkId[]).includes(id) || key !== dayKey(Date.now() / 1000);
/** Solange der Tag läuft, urteilt der Pfeil über den Schnitt: die letzten sieben vollen Tage gegen die 30 davor. */
export function TrendArrow({ id, past, least }: { id: MarkId; past: Day[]; least: number }) {
  const all = past.flatMap((d) => MARKS[id].pick(d) ?? []), week = all.slice(-7);
  return all.length < TREND_DAYS ? null : <Arrow value={average(week)!} usual={average(all)!} good={MARKS[id].good} least={least} />;
}
const TREND_DAYS = 14;
/** Erklärt den Pfeil am Ø, sobald es ihn gibt. */
export const runningNote = (ids: MarkId[], day: DayKey, count: number) => (count >= TREND_DAYS && ids.some((id) => !settled(id, day)) ? ` ${RUNNING}` : "");
const RUNNING = "Solange der Tag läuft, zeigt der Pfeil am Ø deine letzten 7 Tage ohne heute.";
const EFFORT: { name: string; range: string; over: number; color: string }[] = [["Alles gegeben", "über 18", 18, 100], ["Hoch", "14,1 bis 18", 14, 80], ["Mittel", "10,1 bis 14", 10, 62], ["Leicht", "bis 10", -1, 45]].map(([name, range, over, share]) => ({ name: name as string, range: range as string, over: over as number, color: `color-mix(in srgb, var(--color-strain) ${share}%, #0f1518)` }));
const effortOf = (v: number) => EFFORT.find((e) => Math.round(v * 10) / 10 > e.over)!;
/** So breit ist das graue Band um den Schnitt, in der Einheit des Werts. */
const AROUND: Partial<Record<MarkId, number>> = { hrv: 5, rhr: 3, breath: 0.6, temperature: 0.3, spo2: 1 };

/** Die Teile einer Summe übereinander, der erste unten. */
function stackOf(m: Mark, list: Day[]) { let from = 0; return m.total!.parts.map((p) => { const part = { from, to: from + list.reduce((n, d) => n + p.pick(d), 0), color: p.color }; from = part.to; return part; }); }
type Week = { from: DayKey; to: DayKey; days: Day[]; sum: number; /** Für den Schnitt: Die laufende Woche ist ohne heute auf alle Tage hochgerechnet. */ whole: number };
/** Volle Wochen bis zum letzten Tag. Wochen mit weniger als vier Tagen Daten zählen nicht in den Schnitt. */
function weeksOf(m: Mark, slots: Slot[]): Week[] {
  return Array.from({ length: slots.length / 7 }, (_, i) => { const part = slots.slice(i * 7, i * 7 + 7), days = part.flatMap((s) => (s.day && m.pick(s.day) !== null ? s.day : [])); const add = (list: Day[]) => list.reduce((n, d) => n + m.pick(d)!, 0), done = days.filter((d) => settled("training", d.key)); return { from: part[0].key, to: part[6].key, days, sum: add(days), whole: done.length ? (add(done) / done.length) * days.length : 0 }; });
}
const full = (w: Week) => w.days.length >= 4, weekMean = (weeks: Week[]) => average(weeks.filter(full).map((w) => w.whole));
const floorHours = (v: number) => hours(Math.floor(v));
/** 24 Wochen, je vier davon mit einem Strich für den Schnitt. */
function HalfYearWeeks({ id, weeks }: { id: MarkId; weeks: Week[] }) {
  const m = MARKS[id], latest = shiftDay(weeks.at(-1)!.to, -13), blocks = Array.from({ length: weeks.length / 4 }, (_, i, n = weeks.length / 4) => { const part = weeks.slice(i * 4, i * 4 + 4); return { from: part[0].from, to: part[3].to, month: monthOf(latest, n - 1 - i), mean: weekMean(part) }; });
  return <WeeksChart weeks={weeks.map((w) => ({ from: w.from, to: w.to, sum: w.days.length ? w.sum : null, parts: stackOf(m, w.days) }))} blocks={blocks} ticks={sumTicks(Math.max(...weeks.map((w) => w.sum)))} axis={floorHours} format={(v) => `${hours(v)} h`} brief={hours} good={m.good} label={`${m.name} im halben Jahr`} />;
}
/** Beide Zonengrafiken haben dieselbe Achse, sonst sähen zehn harte Minuten aus wie zwei lockere Stunden. */
const sameHeight = (id: MarkId): MarkId[] => (id === "zonen13" || id === "zonen45" ? ["zonen13", "zonen45"] : [id]);
/** Vier Wochen als breite Säulen mit dem Wochenschnitt darüber. */
function WeekChart({ id, weeks, mean }: { id: MarkId; weeks: Week[]; mean: number }) {
  const m = MARKS[id], ticks = sumTicks(Math.max(...weeks.map((w) => w.sum))), day = (k: DayKey) => Number(k.slice(8)), month = (k: DayKey) => Number(k.slice(5, 7));
  return <ColumnChart label={`${m.name} je Woche`} min={0} max={ticks.at(-1)!} ticks={ticks} axis={floorHours} avg={mean} legend={m.total!.parts.length > 1 ? m.total!.parts : undefined}
    columns={weeks.map((w) => ({ key: w.from, tick: `${day(w.from)}.${month(w.from) === month(w.to) ? "" : `${month(w.from)}.`}–${day(w.to)}.${month(w.to)}.`, label: `${dateShort(w.from)} bis ${dateShort(w.to)}`, text: w.days.length ? `${hours(w.sum)} h` : null, parts: w.days.length ? stackOf(m, w.days) : undefined }))} />;
}

function MarkChart({ id, slots, lit, band: banded = false, plain = false }: { id: MarkId; slots: Slot[]; band?: boolean; lit?: string; plain?: boolean }) {
  const m = MARKS[id], own = m.color ?? "var(--color-sleep)", few = slots.length <= 7, base = { label: `${m.long ?? m.name} von ${dateShort(slots[0].key)} bis ${slots.at(-1)!.label}`, lit, plain, flat: groupOf(id) === "schlaf" };
  const value = (s: Slot, f: (d: Day) => number | null | undefined) => (s.day ? f(s.day) ?? null : null), time = (v: number) => `${hours(v)} h`, head = (s: Slot) => ({ key: s.key, tick: s.tick, sub: s.sub, label: s.label });
  const hourAxis = (top: number) => { const step = top > 360 ? 120 : top > 150 ? 60 : 30, max = Math.max(step * 2, Math.ceil(top / step) * step); return { min: 0, max, ticks: Array.from({ length: max / step + 1 }, (_, i) => i * step), axis: hours }; };
  const most = (v: (number | null)[]) => v.reduce<number>((a, b) => Math.max(a, b ?? 0), 0), hundred = { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], axis: (v: number) => `${num(v)}%` };
  if (id === "nachtstress") return <ColumnChart {...base} {...hundred} legend={[...STRESS].reverse()} columns={slots.map((s) => {
    const v = STRESS.map((b) => value(s, (d) => d.nightStress?.[b.band])), known = v[0] !== null; let from = 0;
    return { ...head(s), text: known ? STRESS.map((b, i) => `${b.name} ${num(v[i]!)} %`).join(", ") : null, parts: known ? STRESS.map((b, i) => { const p = { from, to: from + v[i]!, color: b.color }; from = p.to; return p; }) : undefined };
  })} />;
  if (id === "erholsam") {
    const list = slots.map((s) => ({ s, rem: value(s, (d) => d.sleep?.night.minutes.rem ?? (d.sleep ? 0 : null)), tief: value(s, (d) => d.sleep?.night.minutes.tief) }));
    return <ColumnChart {...base} {...hourAxis(most(list.map((l) => (l.rem ?? 0) + (l.tief ?? 0))) + 20)} legend={[{ name: "Tiefschlaf", color: "var(--color-tief)" }, { name: "REM-Schlaf", color: "var(--color-rem)" }]} columns={list.map(({ s, rem, tief }) => (rem === null || tief === null ? { ...head(s), text: null }
      : { ...head(s), text: `${time(rem + tief)}, davon ${time(tief)} tief`, above: few ? hours(rem + tief) : undefined, parts: [{ from: 0, to: rem, color: "var(--color-rem)" }, { from: rem, to: rem + tief, color: "var(--color-tief)" }] }))} />;
  }
  if (id === "bett") {
    const list = slots.map((s) => ({ s, a: value(s, (d) => d.sleep && bedSpan(d.sleep.night)[0]), b: value(s, (d) => d.sleep && bedSpan(d.sleep.night)[1]) })), all = list.flatMap((l) => (l.a === null || l.b === null ? [] : [l.a, l.b])), min = Math.floor((Math.min(...all) - 60) / 240) * 240, max = Math.ceil((Math.max(...all) + 60) / 240) * 240;
    return <ColumnChart {...base} min={min} max={max} ticks={Array.from({ length: (max - min) / 240 + 1 }, (_, i) => min + i * 240)} axis={clockOf} down columns={list.map(({ s, a, b }) => (a === null || b === null ? { ...head(s), text: null } : { ...head(s), text: `${clockOf(a)} bis ${clockOf(b)} Uhr`, above: few ? clockOf(a) : undefined, below: few ? clockOf(b) : undefined, parts: [{ from: a, to: b, color: own }] }))} />;
  }
  if (id === "dauer") {
    const slept = slots.map((s) => value(s, m.pick)), need = slots.map((s) => value(s, (d) => d.sleep && d.need)), all = [...slept, ...need].flatMap((v) => v ?? []), ticks = niceTicks(Math.max(0, Math.min(...all) - 40), Math.max(...all) + 40, true);
    return <ColumnChart {...base} min={ticks[0]} max={ticks.at(-1)!} ticks={ticks} axis={hours} legend={[{ name: "Geschlafen", color: "var(--color-curve)", ring: true }, { name: "Gebraucht", color: "var(--color-gut)", ring: true }]} columns={slots.map((s, i) => ({ ...head(s), text: slept[i] === null ? null : `${time(slept[i])} von ${time(need[i]!)}` }))}
      tracks={[{ name: "need", color: "var(--color-gut)", values: need, format: hours }, { name: "slept", color: "var(--color-curve)", values: slept, format: hours }]} />;
  }
  if (id === "effizienz") {
    // Feste Achse, damit ein Prozent mehr oder weniger nicht wie ein Einbruch aussieht. Nur sehr unruhige Nächte ziehen sie nach unten.
    const min = Math.min(80, Math.floor(Math.min(...slots.flatMap((s) => value(s, m.pick) ?? [])) / 10) * 10), y = slots.map((s) => value(s, m.pick));
    return <ColumnChart {...base} avg={plain ? null : average(y)} min={min} max={100} ticks={min === 80 ? [80, 85, 90, 95, 100] : Array.from({ length: (100 - min) / 10 + 1 }, (_, i) => min + i * 10)} axis={(v) => `${num(v)}%`} columns={slots.map((s, i) => ({ ...head(s), text: y[i] === null ? null : percent(y[i]) }))} tracks={[{ name: m.name, color: "var(--color-curve)", values: y, format: shortOf(m) }]} />;
  }
  if (m.total) {
    const sums = slots.map((s) => value(s, m.pick)), ticks = sumTicks(Math.max(...sameHeight(id).map((x) => most(slots.map((s) => value(s, MARKS[x].pick))))) * 1.08);
    return <ColumnChart {...base} min={0} max={ticks.at(-1)!} ticks={ticks} axis={floorHours} legend={m.total.parts.length > 1 ? m.total.parts : undefined} columns={slots.map((s, i) => ({ ...head(s), text: sums[i] === null ? null : time(sums[i]), above: sums[i] === null ? undefined : hours(sums[i]), white: true, parts: sums[i] === null ? undefined : stackOf(m, [s.day!]) }))} />;
  }
  const y = slots.map((s) => value(s, m.pick)), format = formatOf(m), brief = shortOf(m), known = y.flatMap((v) => v ?? []);
  if (id === "training") {
    // Jede Säule zeigt, wie viel der Zeit auf welche Pulszone fiel.
    return <ColumnChart {...base} {...hourAxis(Math.max(60, most(y)))} legend={[1, 2, 3, 4, 5].map((z) => ({ name: `Z${z}`, color: `var(--color-zone${z})` }))} columns={slots.map((s, i) => {
      const v = y[i], zones = [0, 1, 2, 3, 4, 5].map((z) => value(s, (d) => d.workouts.reduce((n, w) => n + w.stats.zones[z], 0)) ?? 0), sum = zones.reduce((a, b) => a + b, 0), rest = Math.max(0, (v ?? 0) - sum), scale = sum > (v ?? 0) ? (v ?? 0) / sum : 1; let from = 0;
      return { ...head(s), text: v === null ? null : time(v), above: few && v ? hours(v) : undefined, parts: v ? zones.map((n, z) => { const p = { from, to: from + n * scale + (z ? 0 : rest), color: z ? `var(--color-zone${z})` : "var(--color-field)" }; from = p.to; return p; }) : undefined };
    })} />;
  }
  if ((!few && !COLUMNS.includes(id)) || isVital(id) || LINES.includes(id)) {
    // Die Achse zeigt nur den Bereich, in dem sich der Wert bewegt, und die normale Spanne ganz.
    const middle = average(known), band = banded && middle !== null ? ([middle - AROUND[id]! / 2, middle + AROUND[id]! / 2] as const) : null, all = [...known, ...(band ?? [])], lowest = Math.min(...all), highest = Math.max(...all), inHours = !m.own && !m.steps, pad = Math.max((highest - lowest) * 0.25, isVital(id) ? METRICS[id as "hrv"].least : inHours ? 10 : 1), roof = m.steps || id === "spo2" ? 100 : Infinity;
    const ticks = niceTicks(Math.max(0, lowest - pad), Math.min(roof, highest + pad), inHours);
    return <ColumnChart {...base} band={band} avg={plain || band ? null : average(known)} min={ticks[0]} max={ticks.at(-1)!} ticks={ticks} axis={inHours ? hours : m.steps ? (v) => `${num(v)}%` : (v) => num(v, v % 1 ? 1 : 0)} legend={band ? [{ name: "Durchschnitt", color: "var(--color-field)" }] : undefined}
      columns={slots.map((s, i) => ({ ...head(s), text: y[i] === null ? null : format(y[i]) }))} tracks={[{ name: m.name, color: "var(--color-curve)", values: y, format: isVital(id) ? (v) => num(v, id === "temperature" || id === "breath" ? 1 : 0) : brief }]} />;
  }
  const count = (top: number) => { const step = [500, 1000, 2000, 5000, 10000].find((x) => top / x <= 5) ?? 20000, max = Math.ceil(top / step) * step || step; return { min: 0, max, ticks: Array.from({ length: max / step + 1 }, (_, i) => i * step), axis: (v: number) => num(v) }; };
  return <ColumnChart {...base} {...(m.steps ? hundred : id === "mangel" ? hourAxis(Math.max(120, most(y))) : id === "last" ? { min: 0, max: 21, ticks: [0, 5, 10, 15, 21], axis: (v: number) => num(v) } : count(most(y)))} avg={few ? null : average(slots.filter((s) => settled(id, s.key)).map((s) => value(s, m.pick)))} columns={slots.map((s, i) => ({ ...head(s), text: y[i] === null ? null : format(y[i]), above: few && y[i] !== null ? brief(y[i]) : undefined, parts: y[i] === null ? undefined : [{ from: 0, to: y[i], color: m.levels ? m.levels[levelOf(m.steps!, y[i])][1] : own }] }))} />;
}
/** `count` Tage bis `end`. */
function slotsOf(days: Map<DayKey, Day>, end: DayKey, count: number): Slot[] {
  return Array.from({ length: count }, (_, i) => {
    const key = shiftDay(end, i - count + 1), shown = (count - 1 - i) % (count <= 7 ? 1 : 7) === 0;
    return { key, day: days.get(key) ?? null, label: dayName(key), tick: !shown ? "" : count <= 7 ? shortDay(key) : new Date(`${key}T12:00`).toLocaleDateString("de-DE", { month: "short" }).replace(".", ""), sub: shown ? String(Number(key.slice(8))) : undefined };
  });
}

/** Die normale Spanne gibt es nur für die Nachtwerte des Körpers. */
const rangeOf = (id: MarkId, day: Day, days: Map<DayKey, Day>) => vitalsOf(day, days).find((v) => v.id === id) ?? null;

/** Zeilen unter dem Ring: heute groß, darunter der Schnitt. Antippen öffnet den Verlauf. */
export function KeyRows({ ids, day, days, past, today, go }: { ids: MarkId[]; day: Day; days: Map<DayKey, Day>; past: Day[]; today: boolean; go: (to: string) => void }) {
  return (
    <section className="rounded-2xl bg-panel px-4 pb-4" aria-label="Kernwerte">
      <ul className="divide-y divide-line">{ids.map((id) => {
        const m = MARKS[id], v = m.pick(day), usual = average(past.map(m.pick)), brief = (x: number) => (id === "hrv" || id === "rhr" ? `${METRICS[id].format(x)} ${METRICS[id].unit}` : formatOf(m)(x)), show = (x: number) => <Value text={brief(x)} />, least = m.own ? (isVital(id) ? METRICS[id as "hrv"].least : m.own.digits ? 0.5 : 300) : m.steps ? 2 : 5;
        return <li key={id}><button type="button" className="flex min-h-18 w-full items-center gap-3 py-2 text-left active:opacity-80" onClick={() => go(`wert/${id}`)}><m.icon className="size-5 shrink-0 text-soft" aria-hidden /><span className="min-w-0 flex-1 text-sm caps">{m.name}</span>
          {settled(id, day.key) && v !== null && usual !== null && <Arrow young={!enough(past.length)} value={v} usual={usual} good={m.good} least={least} tone={isVital(id) ? vitalTone(id as "hrv", day, days) : undefined} />}
          <span className="figure text-right"><span className="block text-xl leading-tight">{v === null ? "–" : show(v)}</span>{usual !== null && <span className="flex items-center justify-end gap-1.5 text-sm text-soft">{!settled(id, day.key) && <TrendArrow id={id} past={past} least={least} />}Ø {brief(usual)}</span>}</span><ChevronRight className="-ml-1 size-5 shrink-0 text-soft" aria-hidden /></button></li>;
      })}</ul>
      <p className="border-t border-line pt-3 text-sm text-soft"><span className="text-ink">{today ? "Heute" : dayName(day.key)}</span> und {past.length >= 21 ? "die 30 Tage" : past.length === 1 ? "der Tag" : `die ${past.length} Tage`} davor.{runningNote(ids, day.key, past.length)}</p>
    </section>
  );
}

/** Eine Woche eines Werts. Die ganze Karte lässt sich antippen, für Tastatur und VoiceOver zählt der Knopf im Kopf. */
export function TrendCard({ id, title = MARKS[id].long ?? MARKS[id].name, day, days, go }: { id: MarkId; title?: string; day: Day; days: Map<DayKey, Day>; go: (to: string) => void }) {
  const slots = slotsOf(days, day.key, 7);
  return (
    <OpenCard title={title} open={() => go(`wert/${id}`)}>
      {slots.some((s) => s.day && MARKS[id].pick(s.day) !== null) ? <MarkChart id={id} slots={slots} lit={day.key} plain /> : <p className="text-soft">In dieser Woche gibt es keine Werte. {MARKS[id].missing}</p>}
    </OpenCard>
  );
}
/** HRV und Ruhepuls einer Woche, gezeichnet wie Schlaf gegen Bedarf. Beide teilen sich eine Achse, die Zahl an jedem Punkt nennt den Wert. */
export function PulsePair({ day, days }: { day: Day; days: Map<DayKey, Day> }) {
  const slots = slotsOf(days, day.key, 7), pick = (id: "hrv" | "rhr") => slots.map((s) => (s.day ? MARKS[id].pick(s.day) : null)), hrv = pick("hrv"), rhr = pick("rhr"), all = [...hrv, ...rhr].flatMap((v) => v ?? []);
  if (!all.length) return <p className="text-soft">In dieser Woche gibt es keine Werte. {NO_NIGHT}</p>;
  const ticks = niceTicks(Math.max(0, Math.min(...all) - 8), Math.max(...all) + 8), whole = (v: number) => num(v);
  return <ColumnChart plain label={`HRV und Ruhepuls von ${dateShort(slots[0].key)} bis ${slots.at(-1)!.label}`} lit={day.key} min={ticks[0]} max={ticks.at(-1)!} ticks={ticks} axis={whole} legend={[{ name: "HRV (ms)", color: "var(--color-curve)", ring: true }, { name: "Ruhepuls (bpm)", color: "var(--color-gut)", ring: true }]}
    columns={slots.map((s, i) => ({ key: s.key, tick: s.tick, sub: s.sub, label: s.label, text: hrv[i] === null && rhr[i] === null ? null : `HRV ${hrv[i] === null ? "–" : `${num(hrv[i])} ms`}, Ruhepuls ${rhr[i] === null ? "–" : `${num(rhr[i])} bpm`}` }))}
    tracks={[{ name: "rhr", color: "var(--color-gut)", values: rhr, format: whole }, { name: "hrv", color: "var(--color-curve)", values: hrv, format: whole }]} />;
}
/** Die letzten sieben Tage in jedem Wert der Seite. Antippen öffnet den langen Verlauf. */
export function WeekTrends({ group, day, days, go }: { group: Group; day: Day; days: Map<DayKey, Day>; go: (to: string) => void }) {
  return (
    <section className="mt-9"><h2 className="text-xl font-medium">Wochentrends</h2>
      {(GROUPS[group] as MarkId[]).filter((id) => !["training", "dauer", "bedarf"].includes(id)).map((id) => (
        <div key={id} className="mt-3"><TrendCard id={id} day={day} days={days} go={go} /></div>
      ))}
    </section>
  );
}

const SPANS = [{ days: 7, tab: "W", name: "Woche", pill: "zur Vorwoche" }, { days: 30, tab: "M", name: "Monat", pill: "zum Vormonat" }, { days: BLOCK * BLOCKS, tab: "6M", name: "Sechs Monate", pill: "zum Halbjahr davor" }];

const Note = ({ children }: { children: string }) => <p className="mt-3 flex items-start gap-2 text-sm text-soft"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />{children}</p>;
/** Anteile einer Summe als Balken, darunter jeder Teil mit seiner Zeit. */
const Breakdown = ({ title, time, parts, note }: { title: string; time: (v: number) => string; parts: { name: string; color: string; value: number }[]; note: string }) => (
  <section className="mt-6"><h2 className="flex items-baseline gap-2 text-sm caps">Aufteilung {title}<span className="font-normal tracking-normal text-soft normal-case">{note}</span></h2>
    <div className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded-xs bg-panel" aria-hidden>{parts.filter((p) => p.value > 0).map((p) => <span key={p.name} style={{ flexGrow: p.value, background: p.color }} />)}</div>
    <ul className="mt-3">{parts.map((p) => <li key={p.name} className="flex min-h-9 items-center gap-3 text-base"><span className="size-3 rounded-xs" style={{ background: p.color }} aria-hidden /><b className="figure min-w-12">{time(p.value)}</b><span className="text-soft">{p.name}</span></li>)}</ul></section>
);

/** Kopf der Trendansichten: Schnitt, Vergleich zum Zeitraum davor, Zeitraum wählen und blättern. */
export function SpanHead({ name, value, pill, tabs, pick, choose, from, end, first, page, turn }: { name: string; value: string | null; pill: { way: number; tone?: string; text: string } | null; tabs: (readonly [short: string, name: string])[]; pick: number; choose: (i: number) => void; from: DayKey; end: DayKey; /** Ältester Tag mit Daten. */ first: DayKey; page: number; turn: (page: number) => void }) {
  return (
    <div className="mt-6 flex flex-wrap items-start justify-between gap-x-2 gap-y-4">
      <div><p className="text-sm text-soft caps">{name}</p><p className="figure mt-1 text-6xl leading-none">{value === null ? "–" : <Value text={value} />}</p>
        {pill && <p className="mt-3 flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-sm font-semibold" style={{ color: pill.tone ?? "var(--color-ink)", background: `color-mix(in srgb, ${pill.tone ?? "var(--color-soft)"} 24%, transparent)` }}><span aria-hidden className={pill.way ? "text-[0.65em]" : ""}>{pill.way > 0 ? "▲" : pill.way < 0 ? "▼" : "●"}</span><span className="sr-only">{pill.way > 0 ? "gestiegen um" : pill.way < 0 ? "gesunken um" : ""}</span>{pill.text}</p>}</div>
      <div className="ml-auto"><div className="ml-auto flex w-fit rounded-xl bg-panel p-1">{tabs.map(([short, full], i) => <button key={short} type="button" aria-label={full} aria-pressed={pick === i} onClick={() => choose(i)} className={`min-h-11 min-w-12 rounded-lg px-3 text-sm ${pick === i ? "bg-raised font-semibold" : "text-soft"}`}>{short}</button>)}</div>
        <div className="mt-2 flex items-center justify-end">
          <button type="button" className="grid size-11 place-items-center disabled:opacity-35" aria-label="Früherer Zeitraum" disabled={from <= first} onClick={() => turn(page + 1)}><ChevronLeft className="size-6" strokeWidth={3} aria-hidden /></button>
          <p className="text-center text-sm font-semibold whitespace-nowrap tabular-nums" aria-live="polite">{dateShort(from)} – {dateShort(end)}</p>
          <button type="button" className="-mr-3 grid size-11 place-items-center disabled:opacity-35" aria-label="Späterer Zeitraum" disabled={page === 0} onClick={() => turn(page - 1)}><ChevronRight className="size-6" strokeWidth={3} aria-hidden /></button>
        </div></div>
    </div>
  );
}

/** Verlauf eines Werts mit Schnitt, Vergleich zum Zeitraum davor und Aufteilung der Nächte. */
export function MarkView({ id, day, days, journal, today, go, open }: { id: MarkId; day: Day; days: Map<DayKey, Day>; journal: Journal; today: DayKey; go: (to: string) => void; /** Verlässt die Ansicht, zurück führt wieder hierher. */ open: (to: string) => void }) {
  const [pick, setPick] = useState(0), [page, setPage] = useState(0), m = MARKS[id], sum = m.total, span = sum && pick ? { ...SPANS[pick], days: pick === 1 ? 28 : 168 } : SPANS[pick], first = days.keys().next().value!, end = shiftDay(day.key, -page * span.days), from = shiftDay(end, 1 - span.days);
  const slots = slotsOf(days, end, span.days), list = slots.flatMap((s) => s.day ?? []), values = list.flatMap((d) => m.pick(d) ?? []), headline = m.mean ?? m.pick;
  // Summen: in der Woche alles zusammen, sonst der Schnitt der Wochen.
  const weeks = sum && pick ? weeksOf(m, slots) : [], gather = (part: Slot[]) => { const v = part.flatMap((s) => (s.day && (settled(id, s.key) || (sum && pick === 0)) ? headline(s.day) ?? [] : [])); return !sum ? average(v) : !v.length ? null : pick === 0 ? v.reduce((a, b) => a + b, 0) : weekMean(weeksOf(m, part)) ?? average(v)! * 7; }, mean = gather(slots);
  const earlier = slotsOf(days, shiftDay(from, -1), span.days), old = earlier.flatMap((s) => (s.day ? headline(s.day) ?? [] : [])), total = old.length >= (sum && pick === 0 ? 5 : Math.min(7, span.days / 2)) ? gather(earlier) : null;
  const inTime = !m.own && (!m.steps || !!m.mean), show = inTime ? (v: number) => `${hours(v)} h` : formatOf(m), pow = 10 ** (m.own?.digits ?? 0), range = rangeOf(id, day, days), levels = m.levels ?? LEVELS;
  // Die Summe der Woche zeigt alles bisher, verglichen wird sie ohne heute und auf sieben Tage gerechnet.
  const even = (part: Slot[]) => { const v = part.flatMap((s) => (s.day && settled(id, s.key) ? headline(s.day) ?? [] : [])); return v.length ? average(v)! * 7 : null; }, level = sum && pick === 0 ? even(slots) : mean, was = sum && pick === 0 ? total && even(earlier) : total;
  const diff = level === null || was === null ? null : (Math.round(level * pow) - Math.round(was * pow)) / pow, /** Wie im Vergleich üblich als Anteil. Bei Grad und Werten nahe null sagt der Abstand mehr. */ plain = id === "temperature" || id === "last" || !was || (inTime && was < 5), size = Math.abs(diff ?? 0), rel = was ? size / Math.abs(was) : 1, /** Unter einem Prozent ist der Unterschied Rauschen. */ same = !diff || (!plain && rel < 0.01), share = !diff ? "0 %" : same ? "unter 1 %" : plain ? show(size) : `${Math.round(rel * 100)} %`;
  const text = page ? "" : meaning(id, { day, days, vitals: vitalsOf(day, days), journal, today: day.key === today }), tone = same || !m.good ? undefined : Math.sign(diff) === m.good ? "var(--color-gut)" : "var(--color-warm)", counts = m.steps ? [2, 1, 0].map((l) => ({ l, n: values.filter((v) => levelOf(m.steps!, v) === l).length })) : [];
  return (
    <>
      <h1 className="sr-only">{m.name}</h1>
      <label className="relative mt-2 flex min-h-14 items-center gap-3 rounded-2xl bg-panel px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink"><m.icon className="size-6 shrink-0 text-soft" aria-hidden /><span className="min-w-0 flex-1 caps" aria-hidden>{m.long ?? m.name}</span><ChevronDown className="size-5 shrink-0" aria-hidden />
        <select className="absolute inset-0 size-full cursor-pointer text-base opacity-0" aria-label="Wert wählen" value={id} onChange={(e) => go(`wert/${e.target.value}`)}>{(GROUPS[groupOf(id)] as MarkId[]).map((x) => <option key={x} value={x}>{MARKS[x].long ?? MARKS[x].name}</option>)}</select></label>
      <SpanHead name={sum ? (pick === 0 ? "Summe der Woche" : "Ø pro Woche") : m.meanName ?? "Schnitt"} value={mean === null ? null : show(mean)} pill={diff === null ? null : { way: same ? 0 : Math.sign(diff), tone, text: `${share} ${span.pill}` }}
        tabs={SPANS.map((s) => [s.tab, s.name])} pick={pick} choose={(i) => { setPick(i); setPage(0); }} from={from} end={end} first={first} page={page} turn={setPage} />
      {text ? <p className="mt-5 text-base leading-snug text-pretty"><b className="font-semibold">{dayName(day.key)}: </b>{text}</p> : <p className="mt-5 text-base leading-snug text-pretty text-soft">{mean === null ? "In diesem Zeitraum gibt es keine Werte." : page ? "" : `${dayName(day.key)} gibt es keinen Wert.`} {(mean === null || !page) && m.missing}</p>}
      {mean !== null && <div className="mt-6">{sum && pick === 2 ? <HalfYearWeeks key={`${id}${end}`} id={id} weeks={weeks} /> : pick === 2 ? <HalfYear key={`${id}${end}`} id={id} slots={slots} /> : sum && pick === 1 ? <WeekChart key={`${id}${end}`} id={id} weeks={weeks} mean={mean} /> : <MarkChart key={`${id}${end}${pick}`} id={id} slots={slots} band={!!range} />}</div>}
      {sum && mean !== null && <>
        <Note>{sum.note}</Note>
        {(sum.split || sum.parts.length > 1) && values.some((v) => v > 0) && <Breakdown title={sum.split ? m.name : "Zonen"} time={sum.split ? exact : hours} note={pick === 0 ? "Summe der Woche" : "Ø pro Woche"} parts={(sum.split?.(list) ?? sum.parts.map((p) => ({ ...p, value: list.reduce((n, d) => n + p.pick(d), 0) }))).map((p) => ({ ...p, value: (p.value * mean) / values.reduce((x, y) => x + y, 0) }))} />}
        <ul className="mt-6 space-y-3">{([[Plus, "Aktivität hinzufügen", "nachtragen"], [ClipboardCheck, sum.goal, "plan"]] as const).map(([Icon, text, to]) => <li key={to}><button type="button" className="flex min-h-16 w-full items-center gap-4 rounded-2xl bg-panel px-4 py-3 text-left text-sm caps active:opacity-80" onClick={() => open(to)}><Icon className="size-6 shrink-0 text-soft" aria-hidden /><span className="min-w-0 flex-1">{text}</span><ChevronRight className="size-5 shrink-0" aria-hidden /></button></li>)}</ul>
      </>}
      {values.length > 0 && slots.some((s) => !settled(id, s.key)) && <Note>{`${sum && pick === 0 ? "Der Vergleich zur Vorwoche" : "Der Schnitt"} zählt den heutigen Tag nicht mit (${dateShort(dayKey(Date.now() / 1000))}).`}</Note>}
      {id === "last" && values.length > 0 && <>
        <section className="mt-6"><h2 className="flex items-baseline gap-2 text-sm caps">Aufteilung Belastung<span className="font-normal tracking-normal text-soft normal-case">{values.length} {values.length === 1 ? "Tag" : "Tage"}</span></h2>
          <div className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded-xs bg-panel" aria-hidden>{EFFORT.map((e) => ({ ...e, n: values.filter((v) => effortOf(v) === e).length })).filter((e) => e.n).map((e) => <span key={e.name} style={{ flexGrow: e.n, background: e.color }} />)}</div>
          <ul className="mt-3">{EFFORT.map((e) => <li key={e.name} className="flex min-h-9 items-center gap-3 text-base"><span className="size-3 rounded-xs" style={{ background: e.color }} aria-hidden /><b className="figure min-w-9">{values.filter((v) => effortOf(v) === e).length}×</b><span>{e.name}</span><span className="text-soft">{e.range}</span></li>)}</ul></section>
      </>}
      {id === "steps" && mean !== null && <Note>Der Strap zählt am Arm. Beim Radfahren oder mit ruhigen Armen zählt er weniger, als du dich bewegst.</Note>}
      {values.length > 0 && counts.length > 0 && <section className="mt-6"><h2 className="flex items-baseline gap-2 text-sm caps">Aufteilung<span className="font-normal text-soft normal-case tracking-normal">{values.length} {values.length === 1 ? id === "erholung" ? "Tag" : "Nacht" : id === "erholung" ? "Tage" : "Nächte"}</span></h2>
        <div className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded-md" aria-hidden>{counts.filter((c) => c.n).map((c) => <span key={c.l} style={{ flexGrow: c.n, background: levels[c.l][1] }} />)}</div>
        <ul className="mt-3">{counts.map((c) => <li key={c.l} className="flex min-h-10 items-center gap-3 text-base"><span className="size-3 rounded-xs" style={{ background: levels[c.l][1] }} aria-hidden /><b className="figure min-w-9">{c.n}×</b><span>{levels[c.l][0]}</span><span className="text-soft">{rangeText(m.steps!, c.l)}</span></li>)}</ul></section>}
      {range?.range && <p className="mt-6">Deine normale Spanne: {m.own!.short(range.range[0])} bis {m.own!.format(range.range[1])}. <span className="font-medium" style={{ color: vitalLook(range)[1] }}>{dayName(day.key)}: {vitalLook(range)[0]}</span></p>}
      {id === "spo2" && day.oxygen && <p className="mt-6 rounded-2xl bg-panel p-4">Zuletzt gemessen: <strong className="font-semibold">{day.oxygen.value} %</strong> um {clock(day.oxygen.time)} Uhr</p>}
      {m.about && <aside className="mt-6 rounded-2xl border border-line bg-panel/60 p-4"><h2 className="flex items-center gap-2 text-sm caps text-soft"><Info className="size-4 shrink-0" aria-hidden />Kurz erklärt</h2><p lang="de" className="mt-2 leading-relaxed hyphens-auto text-ink/80">{m.about}</p></aside>}
    </>
  );
}
