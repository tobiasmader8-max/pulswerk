import { Activity, BedDouble, Check, ChevronDown, ChevronRight, Droplets, Footprints, HeartPulse, Lightbulb, Maximize2, Pencil, Plus, Sun, Sunrise, Sunset, Thermometer, Timer, Wind, type LucideIcon } from "lucide-react";
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { clock, fine, hours, num, shortDay, span } from "../lib/format";
import { bandOf, goalsOf, NIGHTS_NEEDED, planProgress, strainTarget, stressBand, stressOf, sleepPlan, vitals, weekOf, type Day } from "../lib/metrics";
import { adviceFor, counsel, dayOver } from "../lib/rest";
import { isQuiet, type Reminder } from "../lib/care";
import { signsOf, signText } from "../lib/signs";
import { isSunday, reviewOf } from "../lib/review";
import { shiftDay, type Data, type DayKey, type Profile } from "../lib/model";
import { Arrow, Events, Ring, button, scores, Stat, STRESS_COLOR, DayMark, OpenCard } from "../ui/parts";
import { vitalLook } from "../ui/sheet";
import { average } from "../ui/trend";
import { Stack } from "../ui/stack";
import { ReadingStack } from "./readings";

export const before = (days: Map<DayKey, Day>, key: DayKey, count: number) => Array.from({ length: count }, (_, i) => days.get(shiftDay(key, i - count))).filter((d) => d !== undefined);
/** Die Nachtwerte eines Tages, verglichen mit den 60 Tagen davor. Alle Seiten urteilen damit. */
export const vitalsOf = (day: Day, days: Map<DayKey, Day>) => vitals(day.sleep, before(days, day.key, 60).flatMap((d) => d.sleep ?? []));
const minuteClock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

/** In Übersichten stehen HRV und Ruhepuls ganz, die Stelle nach dem Komma zeigt erst die Seite des Werts. */
const whole = (v: number) => num(v);
export type MetricId = "hrv" | "rhr" | "breath" | "spo2" | "temperature" | "asleep" | "steps";
export const METRICS: Record<MetricId, { name: string; icon: LucideIcon; unit: string; good: 1 | -1 | 0; least: number; format: (v: number) => string; pick: (d: Day) => number | null }> = {
  hrv: { name: "HRV", icon: Activity, unit: "ms", good: 1, least: 1, format: whole, pick: (d) => d.sleep?.hrv ?? null },
  rhr: { name: "Ruhepuls", icon: HeartPulse, unit: "bpm", good: -1, least: 1, format: whole, pick: (d) => d.sleep?.rhr ?? null },
  breath: { name: "Atemfrequenz", icon: Wind, unit: "pro min", good: 0, least: 0.2, format: (v) => num(v, 1), pick: (d) => d.sleep?.breath ?? null },
  spo2: { name: "Blutsauerstoff", icon: Droplets, unit: "%", good: 1, least: 1, format: fine, pick: (d) => d.sleep?.spo2 ?? null },
  temperature: { name: "Hauttemperatur", icon: Thermometer, unit: "°C", good: 0, least: 0.2, format: (v) => num(v, 2), pick: (d) => d.sleep?.temperature ?? null },
  asleep: { name: "Schlafdauer", icon: BedDouble, unit: "", good: 1, least: 10, format: span, pick: (d) => d.sleep?.asleep ?? null },
  steps: { name: "Schritte", icon: Footprints, unit: "", good: 1, least: 300, format: (v) => num(v), pick: (d) => d.steps },
};
/** Ob ein Nachtwert günstig ist, entscheidet die normale Spanne. Der Pfeil zeigt nur die Richtung zum Schnitt. */
export function vitalTone(id: MetricId, day: Day, days: Map<DayKey, Day>) {
  const m = METRICS[id], v = m.pick(day), usual = average(before(days, day.key, 30).map(m.pick)), vital = vitalsOf(day, days).find((x) => x.id === id);
  // Ohne eigene Spanne gibt es noch kein Urteil.
  return !vital?.state ? "var(--color-soft)" : vital.state !== "gut" ? vitalLook(vital)[1] : v !== null && usual !== null && Math.sign(v - usual) === m.good ? undefined : "var(--color-soft)";
}
export function MetricRow({ id, day, days, go }: { id: MetricId; day: Day; days: Map<DayKey, Day>; go: (to: string) => void }) {
  const m = METRICS[id], v = m.pick(day), usual = average(before(days, day.key, 30).map(m.pick)), tone = vitalTone(id, day, days);
  return <Stat icon={m.icon} name={m.name} value={v === null ? "–" : m.format(v)} usual={usual === null ? undefined : m.format(usual)} onClick={() => go(id === "asleep" ? "schlaf" : `wert/${id}`)}
    arrow={v !== null && usual !== null && <Arrow value={v} usual={usual} good={m.good} least={m.least} tone={tone} />} />;
}

function insights(d: Day, days: Map<DayKey, Day>, today: boolean): { title: string; text: string; to: string }[] {
  const out: { title: string; text: string; to: string }[] = [], r = d.recovery, s = d.sleep, lately = before(days, d.key, 30).flatMap((x) => x.sleep?.hrv ?? []), usual = average(lately);
  if (!s) return [{ title: "Keine Nacht aufgezeichnet", text: today ? "Für die letzte Nacht liegen noch keine Schlafdaten vor. Verbinde den Strap, um sie abzurufen." : "Für diese Nacht liegen keine Schlafdaten vor.", to: "schlaf" }];
  const signs = signsOf(d, days);
  if (signs.length) out.push({ title: "Mehrere Werte weichen ab", text: signText(signs), to: "gesundheit" });
  if (r?.score == null) out.push({ title: "Pulswerk lernt dich kennen", text: r && r.nights < NIGHTS_NEEDED ? `Bisher zählen ${r.nights} von ${NIGHTS_NEEDED} Nächten. Danach siehst du deine Erholung.` : "In dieser Nacht fehlten HRV oder Puls für einen Erholungswert.", to: "erholung" });
  else {
    const color = { gut: "Deine Erholung ist insgesamt im grünen Bereich.", mittel: "Deine Erholung ist insgesamt im gelben Bereich.", niedrig: "Deine Erholung ist insgesamt im roten Bereich." }[bandOf(r.score)];
    const hrv = vitalsOf(d, days).find((v) => v.id === "hrv")!, high = hrv.range && s.hrv !== null && s.hrv > (hrv.range[0] + 3 * hrv.range[1]) / 4;
    const title = hrv.state === "auffällig" ? "Auffällig niedrige HRV" : hrv.state === "rand" ? "HRV am unteren Rand" : high ? "Hohe HRV" : "HRV im normalen Bereich";
    out.push({ title, text: `${s.hrv === null ? "" : `Sie lag bei ${num(s.hrv)} ms${usual === null ? "" : `, im Schnitt ${lately.length >= 21 ? "der letzten 30 Tage" : `der ${lately.length} Nächte davor`} bei ${num(usual)} ms`}. `}${color}`, to: "erholung" });
  }
  const gap = d.need - s.asleep;
  out.push(gap > 20 ? { title: "Schlaf fehlt", text: `Du hast ${hours(s.asleep)} Stunden geschlafen, gebraucht hättest du ${hours(d.need)}.`, to: "schlaf" } : { title: "Genug geschlafen", text: `Mit ${hours(s.asleep)} Stunden hast du deinen Bedarf von ${hours(d.need)} gedeckt.`, to: "schlaf" });
  return out;
}

/** Ruhiger Knopf in einer Karte. */
const soft = `${button} rounded-xl bg-raised px-2 text-sm`;
const READ = "pulswerk.gelesen";
/** Der Rat wechselt über den Tag seinen Titel. Abgehakt bleibt er bis morgen weg. */
const ADVICE = "rat", REVIEW = "rueckblick";
type Read = Record<DayKey, string[]>;
/** Gelesene Hinweise je Tag. Gemerkt wird der Titel, damit ein neuer Hinweis nach dem Abruf trotzdem erscheint. */
const loadRead = (): Read => { try { return JSON.parse(localStorage.getItem(READ) ?? "{}"); } catch { return {}; } };
const saveRead = (r: Read) => { try { localStorage.setItem(READ, JSON.stringify(Object.fromEntries(Object.entries(r).sort().slice(-30)))); } catch { /* gilt nur jetzt */ } };

/** Teile der Übersicht, die sich in den Einstellungen abwählen lassen. */
export const HOME_PARTS: [string, string][] = [["rat", "Rat des Tages"], ["rueckblick", "Rückblick am Sonntag"], ["hinweise", "Hinweise des Tages"], ["monitore", "Health Monitor und Stressmonitor"], ["aktivitaeten", "Aktivitäten"], ["einblicke", "Einblicke der KI"], ["coach", "Tagesausblick"], ["tag", "Schlaf heute Nacht und Tagebuch"], ["plan", "Mein Plan"], ["werte", "Mein Dashboard"]];

export function Home({ day, days, data, profile, today, demo, hidden, recording, board, reminders, go }: { /** Abruf und Sicherung, die anstehen. */ reminders: Reminder[]; /** Das eigene Dashboard. */ board: ReactNode; demo: boolean; /** Es läuft gerade eine Aktivität. */ recording: boolean; /** Abgewählte Teile. */ hidden: string[]; day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; today: boolean; go: (to: string) => void }) {
  const [seen, setSeen] = useState(loadRead), [wide, setWide] = useState(false), head = useRef<HTMLHeadingElement>(null), ticks = useRef<HTMLDivElement>(null);
  const big = Math.min(102, Math.floor((innerWidth - 56) / 3));
  const show = (id: string) => !hidden.includes(id);
  const r = day.recovery?.score ?? null, advice = useMemo(() => (today ? adviceFor(day, days, Date.now() / 1000) : null), [today, day, days]), target = advice?.target ?? null;
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(day.key, -i));
  const three = scores(day, advice ? target : r === null ? null : strainTarget(r, day.key, days)), read = seen[day.key] ?? [], cards = !show("hinweise") ? [] : [...(today ? reminders.filter((c) => !isQuiet(seen, week, c.title)) : []), ...insights(day, days, today)].filter((c) => !read.includes(c.title));
  const tick = (id: string) => { const next = { ...seen, [day.key]: [...read, id] }; setSeen(next); saveRead(next); };
  const checks = vitalsOf(day, days), word = today && show("rat") && !read.includes(ADVICE) ? counsel(day, days, Date.now() / 1000, checks) : null, week7 = show("rueckblick") && !read.includes(REVIEW) && isSunday(day.key) ? reviewOf(days, day.key, Date.now() / 1000) : null, known = checks.filter((v) => v.state), fine = known.filter((v) => v.state !== "auffällig").length;
  /** Alles zum Abhaken liegt in einem Stapel, der Rat für heute vorn. */
  const hints: { id: string; title: string; body: ReactNode; to?: string }[] = [
    ...(word ? [{ id: ADVICE, title: word.title, body: word.text, to: "ausblick" }] : []),
    ...(week7 ? [{ id: REVIEW, title: "Rückblick auf deine Woche", body: <dl className="mt-1 space-y-2">{([[week7.early ? "Diese Woche" : "Besser", week7.better], [week7.early ? "Vergleich" : "Schlechter", week7.worse], ["Nächste Woche", week7.hint]] as const).map(([name, text]) => <div key={name}><dt className="text-sm caps">{name}</dt><dd className="leading-snug text-pretty text-soft">{text}</dd></div>)}</dl> }] : []),
    ...cards.map((c) => ({ id: c.title, title: c.title, body: c.text, to: c.to })),
  ];
  const stress = stressOf(day, data), stressValue = today ? stress.now?.value ?? null : stress.average, band = stressValue === null ? null : stressBand(stressValue);
  const plan = planProgress(days, day.key, goalsOf(profile, days)), left = 6 - weekOf(day.key).indexOf(day.key);
  const latest = day.workouts.reduce<Day["workouts"][number] | null>((a, b) => (a && a.workout.end > b.workout.end ? a : b), null);
  const night = sleepPlan(days, profile, data.journal, day.key);
  return (
    <>
      <h1 ref={head} tabIndex={-1} className="sr-only">Übersicht</h1>
      <div className="dock-way mt-7" style={{ "--big": `${big}px`, "--small": "34px", "--more": "12px" } as CSSProperties} aria-hidden />
      <div className="dock rings pointer-events-none grid grid-cols-3" style={{ "--big": `${big}px`, "--small": "34px", "--more": "12px" } as CSSProperties}>
        <div className="rings-bar" aria-hidden><div className="glass h-full" /></div>
        {three.map((s) => (
          <button key={s.to} type="button" className="dock-hit pointer-events-auto relative pt-1.5 pb-1 active:opacity-80" onClick={() => go(s.to)} aria-label={`${s.name} ${s.value === null ? "ohne Wert" : s.value + s.unit}, Einzelheiten öffnen`}>
            <span className="dock-ring block"><Ring share={s.share} color={s.color} size={big} width={8} target={s.target} label={s.name}><span className="dock-out figure text-3xl">{s.value ?? "–"}{s.value !== null && <span className="text-xl">{s.unit}</span>}</span></Ring></span>
            <span className="dock-name relative mt-3 flex items-center justify-center text-sm caps">{s.name}<ChevronRight className="dock-out size-4 text-soft" strokeWidth={3} aria-hidden /></span>
            <span className="dock-in dock-text" aria-hidden><span className="figure text-base leading-none">{s.value ?? "–"}{s.unit && s.value !== null && <span className="text-sm leading-none">{s.unit}</span>}</span><span className="mt-1 text-sm leading-none font-semibold uppercase max-[389px]:normal-case max-[359px]:hidden">{s.name}</span></span>
          </button>
        ))}
      </div>

      <div ref={ticks}><Stack key={day.key} className="mt-7" items={hints.map(({ id, title, body, to }) => ({ id, node: (
        <div className="flex items-start gap-3 rounded-2xl bg-panel p-4">
          {to === undefined ? <div className="min-w-0 flex-1"><h2 className="text-base font-medium">{title}</h2>{body}</div> : <button type="button" className="min-w-0 flex-1 text-left active:opacity-80" onClick={() => go(to)}><span className="block text-base font-medium">{title}</span><span className="block text-base leading-snug text-pretty text-soft">{body}</span></button>}
          <button type="button" data-tick className="grid min-h-14 w-11 shrink-0 place-items-center rounded-xl bg-raised py-1.5" aria-label={`Gelesen, noch ${hints.length}`} onClick={() => { tick(id); requestAnimationFrame(() => (ticks.current?.querySelector<HTMLElement>("[data-tick]") ?? head.current)?.focus({ preventScroll: true })); }}><Check className="size-5" strokeWidth={3} /><span className="figure text-sm">{hints.length}</span></button>
        </div>
      ) }))} /></div>

      {show("monitore") && <div className={`${hints.length ? "mt-3" : "mt-7"} grid grid-cols-2 gap-3`}>
        <Tile title="Health Monitor" onClick={() => go("gesundheit")} badge={known.length ? (fine === known.length ? <Check className="size-5" strokeWidth={3} /> : known.length - fine) : "–"} color={!known.length ? "var(--color-soft)" : fine === known.length ? "var(--color-gut)" : "var(--color-warm)"} head={!known.length ? "Lernt noch" : fine === known.length ? "Im Bereich" : "Auffällig"} note={known.length ? `${fine}/${known.length} Werte` : "Ab 7 Nächten"} />
        <Tile title="Stressmonitor" onClick={() => go("stress")} badge={stressValue === null ? "–" : num(stressValue, 1)} color={band ? STRESS_COLOR[band] : "var(--color-soft)"} head={band ?? "Kein Wert"} note={today && stress.now ? clock(stress.now.time) : band ? "Schnitt" : "Nicht gemessen"} />
      </div>}

      {today && show("einblicke") && <ReadingStack day={day} latest={latest} days={days} data={data} profile={profile} demo={demo} go={go} />}

      {(show("aktivitaeten") || (today && show("coach"))) && <div className="mt-8 mb-4 flex items-center justify-between"><h2 className="text-xl font-medium">{today ? "Mein Tag" : "Der Tag"}</h2><button type="button" className="grid size-11 place-items-center rounded-xl bg-ink text-ground active:opacity-80" aria-label="Aktivität nachtragen" onClick={() => go("nachtragen")}><Plus className="size-6" aria-hidden /></button></div>}

      {today && show("coach") && <button type="button" className="outlook flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left active:opacity-80" onClick={() => go("ausblick")}><Sun className="size-6" aria-hidden /><span className="flex-1 text-base font-medium">{dayOver(Date.now() / 1000) ? "Dein Ausblick auf morgen" : "Dein Tagesausblick"}</span><ChevronRight className="size-5 text-[#f3d9a4]" aria-hidden /></button>}

      {show("aktivitaeten") && <section className="mt-3 rounded-2xl bg-panel p-4">
        <div className="mb-2 flex items-center justify-between"><h3 className="text-sm caps">{today ? "Heutige Aktivitäten" : "Aktivitäten"}</h3><button type="button" className="-m-2.5 grid size-11 place-items-center text-soft" aria-label="Alle Aktivitäten" onClick={() => go("aktivitaeten")}><Maximize2 className="size-5" aria-hidden /></button></div>
        {day.sleep || day.workouts.length ? <Events day={day} go={go} /> : <p className="text-soft">Noch nichts aufgezeichnet.</p>}
        <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" className={soft} onClick={() => go("nachtragen")}><Plus className="size-4" aria-hidden />Hinzufügen</button><button type="button" className={soft} onClick={() => go(recording ? "aufnahme" : "start")}><Timer className="size-4" aria-hidden />{recording ? "Zur Aktivität" : "Starten"}</button></div>
      </section>}

      {today && night && show("tag") && <OpenCard title="Schlaf heute Nacht" open={() => go("schlafplaner")} className="mt-3">
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-start text-center">
          <div><p className="figure flex items-center justify-center gap-2 text-3xl"><Sunset className="size-6 text-soft" aria-hidden />{minuteClock(night.bed)}</p><p className="mt-1 text-sm text-soft caps">Empfohlene<br />Bettzeit</p></div>
          <span className="mt-5 w-12 max-[350px]:w-5 border-t-2 border-dotted border-field" aria-hidden />
          <div><p className="figure flex items-center justify-center gap-2 text-3xl"><Sunrise className="size-6 text-soft" aria-hidden />{minuteClock(night.wake)}</p><p className="mt-1 text-sm text-soft caps">{profile.wake === null ? "Übliche" : <span className="text-gut">● Geplante</span>}<br />Aufstehzeit</p></div>
        </div>
        <button type="button" className={`${soft} mt-4 w-full`} onClick={() => go("schlafplaner")}><Pencil className="size-4" aria-hidden />Aufstehzeit ändern</button>
      </OpenCard>}

      {show("tag") && <OpenCard title="Mein Tagebuch" open={() => go("tagebuch")} className="mt-3">
        <JournalWeek day={day.key} journal={data.journal} meals={data.meals} />
        <button type="button" className={`${soft} mt-5 w-full`} onClick={() => go("einfluss")}><Lightbulb className="size-4" aria-hidden />Einblicke ins Verhalten</button>
      </OpenCard>}



      {show("plan") && <section className="mt-9"><h2 className="mb-3 text-xl font-medium">Mein Plan</h2>
        <div className="rounded-2xl bg-panel p-4">
          <div className="flex items-start justify-between gap-3"><button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => go("plan")}><span className="block text-sm caps">Wochenziele</span><span className="mt-0.5 block text-sm text-soft">{left === 0 ? "Letzter Tag der Woche" : `Noch ${left} ${left === 1 ? "Tag" : "Tage"}`}</span></button>
            <button type="button" className="-m-2.5 grid size-11 shrink-0 place-items-center text-soft" aria-expanded={wide} aria-label="Einzelne Ziele zeigen" onClick={() => setWide(!wide)}><ChevronDown className={`size-5 transition-transform motion-reduce:transition-none ${wide ? "rotate-180" : ""}`} aria-hidden /></button></div>
          <p className="mt-3 text-sm text-soft caps"><span className="figure mr-1 text-xl text-ink">{Math.round(plan.share * 100)}%</span>geschafft</p>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden><span className="block h-full rounded-full bg-gut" style={{ width: `${plan.share * 100}%` }} /></span>
          {wide && <PlanList plan={plan.parts} goals={goalsOf(profile, days)} />}
        </div>
      </section>}

      {show("werte") && board}
    </>
  );
}

function Tile({ title, badge, color, head, note, onClick }: { title: string; badge: ReactNode; color: string; head: string; note: string; onClick: () => void }) {
  return (
    <button type="button" className="flex flex-col justify-between gap-5 rounded-2xl bg-panel p-4 text-left active:opacity-80 max-[350px]:px-3" onClick={onClick}>
      <span className="flex w-full items-start justify-between gap-1 text-sm leading-tight caps"><span className="whitespace-nowrap max-[380px]:text-sm max-[380px]:tracking-normal">{title}</span><ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></span>
      <span className="flex items-center gap-2.5 max-[350px]:gap-1.5"><span className="figure relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg text-base"><span className="absolute inset-0 opacity-20" style={{ background: color }} /><span className="relative">{badge}</span></span><span className="min-w-0 leading-tight"><span className="block text-sm caps max-[350px]:text-sm" style={{ color }}>{head}</span><span className="text-sm text-soft tabular-nums">{note}</span></span></span>
    </button>
  );
}

/** Sieben Tage bis zum gewählten. */
export function JournalWeek({ day, journal, meals }: { day: DayKey; journal: Data["journal"]; meals: Data["meals"] }) {
  return (
    <div className="grid grid-cols-7 text-center">
      {Array.from({ length: 7 }, (_, i) => shiftDay(day, i - 6)).map((k) => (
        <div key={k} className="grid justify-items-center gap-2"><span className={`text-sm caps ${k === day ? "text-ink" : "text-soft"}`}>{shortDay(k)}</span><DayMark done={!!journal[k]} part={!!meals?.[k]?.length} /></div>
      ))}
    </div>
  );
}

export function PlanList({ plan, goals }: { plan: ReturnType<typeof planProgress>["parts"]; goals: ReturnType<typeof goalsOf> }) {
  const rows = [
    [`Ab ${num(goals.steps)} Schritte`, plan.steps, `${plan.steps.done}/7`], [`Ab ${hours(goals.sleep)} Stunden Schlaf`, plan.sleep, `${plan.sleep.done}/7`],
    [`${span(goals.zone)} in Zone 2 und 3`, plan.zone, span(plan.zone.done)], [`${goals.strength}-mal Krafttraining`, plan.strength, `${plan.strength.done}/${goals.strength}`],
  ] as const;
  return <ul className="mt-4 space-y-2">{rows.map(([name, p, text]) => { const done = p.done >= p.of; return <li key={name} className={`flex items-center justify-between gap-3 text-base font-medium ${done ? "text-gut" : ""}`}><span>{name}</span><span className="shrink-0"><Ring share={p.done / p.of} color="var(--color-gut)" size={50} width={4} label={text}><span className="figure text-sm">{text}</span></Ring></span></li>; })}</ul>;
}
