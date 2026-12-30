import { ChevronLeft, FileUp, HeartPulse, MapPin, Pencil, Play, Plus } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { climb, legs, splits } from "../lib/geo";
import { applyFilter, byWeek, itemsOf, NO_FILTER, slots, sportsOf, totals, type Filter, type Item, type Slot } from "../lib/activities";
import { clock, dateShort, dayName, exact, hours, km, num, shortDay, span, speed, speedUnit, timer } from "../lib/format";
import { addFit, FitError, readFit, removeFit } from "../lib/fit";
import type { Cooldown } from "../lib/cooldown";
import { pulseCurve, weekOf, zoneBounds, zoneOf, zoneRange, type Day, type WorkoutStats } from "../lib/metrics";
import { dayKey, dayStart, shiftDay, type DayKey, type Profile, type Workout } from "../lib/model";
import { nameOf, SPORTS, sportOf } from "../lib/sports";
import { BarChart, LineChart, pulseScale, SignalChart, zoneSteps } from "../ui/charts";
import { Confirm, Empty, primary, secondary, Section, SportIcon, Value } from "../ui/parts";
import { TrackMap } from "../ui/map";
import { RangeKey, Track, typical } from "../ui/sheet";
import { readyText, restAfter } from "../lib/rest";
import { Zones } from "./strain";
import { MuscleSection } from "./strength";

const SPANS: [Filter["span"], string][] = [[7, "7 Tage"], [30, "30 Tage"], [90, "3 Monate"], [null, "Alles"]];
const weekName = (week: DayKey, today: DayKey) => { const now = weekOf(today)[0]; return week === now ? "Diese Woche" : week === shiftDay(now, -7) ? "Letzte Woche" : `${dateShort(week)} bis ${dateShort(shiftDay(week, 6))}`; };
const monthName = (key: string) => new Date(dayStart(`${key}-01`) * 1000).toLocaleDateString("de-DE", { month: "long", year: "numeric" });
const chip = (on: boolean) => `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap ${on ? "bg-ink text-ground" : "bg-panel text-ink"}`;

export function Activities({ days, go, recording, today, filter, setFilter }: { days: Map<DayKey, Day>; go: (to: string) => void; recording: boolean; today: DayKey; filter: Filter; setFilter: (f: Filter) => void }) {
  const [count, setCount] = useState(30), all = useMemo(() => itemsOf(days), [days]);
  const list = applyFilter(all, filter, today), sports = sportsOf(all, applyFilter(all, { ...filter, sport: null }, today)), sum = totals(list), bars = slots(list, filter.span, today);
  const most = Math.max(30, ...bars.map((b) => b.minutes)), step = [15, 30, 60, 120, 180, 300, 600, 1200, 3000].find((s) => most / s <= 4) ?? 6000, top = Math.ceil(most / step) * step;
  const label = (b: Slot) => (b.kind === "tag" ? dayName(b.key) : b.kind === "woche" ? weekName(b.key, today) : monthName(b.key));
  const change = (f: Partial<Filter>) => { setFilter({ ...filter, ...f }); setCount(30); };
  return (
    <>
      <div className="mt-4 flex items-center justify-between gap-3"><h1 className="text-2xl font-medium">Aktivitäten</h1><button type="button" className={`${secondary} min-h-11 text-xs`} onClick={() => go("nachtragen")}><Plus className="size-4" aria-hidden />Nachtragen</button></div>
      {recording && <button type="button" className={`${primary} mt-4 w-full`} onClick={() => go("aufnahme")}><Play className="size-5 fill-current" aria-hidden />Zur laufenden Aktivität</button>}
      {!all.length ? <div className="mt-6"><Empty>Hier erscheinen deine Aktivitäten mit Strecke, Puls und Belastung. Was der Strap selbst aufgezeichnet hat, kommt beim nächsten Abruf dazu.</Empty></div> : (
        <>
          <div className="mt-4 grid grid-cols-4 rounded-xl bg-panel p-1 text-sm" role="group" aria-label="Zeitraum">{SPANS.map(([span, name]) => <button key={name} type="button" aria-pressed={filter.span === span} className={`min-h-10 rounded-lg ${filter.span === span ? "bg-ink font-semibold text-ground" : "text-soft"}`} onClick={() => change({ span })}>{name}</button>)}</div>
          <div className="-mx-4 mt-3 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4" role="group" aria-label="Sportart">
            <button type="button" aria-pressed={filter.sport === null && !filter.route} className={chip(filter.sport === null && !filter.route)} onClick={() => change({ sport: null, route: false })}>Alle</button>
            {sports.map((s) => { const on = filter.sport === s.name; return <button key={s.name} type="button" aria-pressed={on} className={chip(on)} onClick={() => change({ sport: on ? null : s.name })}><SportIcon sport={s.sport} className="size-4" />{s.name}<span className={`tabular-nums ${on ? "opacity-70" : "text-soft"}`}>{s.shown}</span></button>; })}
            {all.some((i) => i.workout.track.length > 1) && <button type="button" aria-pressed={filter.route} className={chip(filter.route)} onClick={() => change({ route: !filter.route })}><MapPin className="size-4" aria-hidden />Mit Karte</button>}
          </div>

          {!list.length ? <div className="mt-4 rounded-2xl bg-panel p-5 text-center"><p className="text-soft">Keine Aktivität passt zu dieser Auswahl.</p><button type="button" className={`${secondary} mt-4`} onClick={() => change(NO_FILTER)}>Filter zurücksetzen</button></div> : (
            <>
              <section className="mt-4 rounded-2xl bg-panel p-4" aria-label="Zusammenfassung">
                <h2 className="text-sm caps">{filter.sport ?? (filter.route ? "Mit Karte" : "Trainingszeit")}</h2>
                <p className="figure mt-1 text-5xl leading-none"><Value text={span(sum.minutes)} /></p>
                <dl className="mt-4 mb-4 grid grid-cols-3 gap-3 border-t border-line pt-4">
                  {([["Aktivitäten", num(sum.count)], ["Belastung", sum.strain === null ? "–" : num(sum.strain, 1)], sum.meters > 0 ? ["Strecke", `${num(sum.meters / 1000, sum.meters < 1e5 ? 1 : 0)} km`] : ["Ø Dauer", span(sum.minutes / sum.count)]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-soft caps">{k}</dt><dd className="figure mt-0.5 text-2xl whitespace-nowrap"><Value text={v} /></dd></div>)}
                </dl>
                <BarChart label="Trainingszeit im Verlauf" max={top} ticks={Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)} idle={`Zeit je ${{ tag: "Tag", woche: "Woche", monat: "Monat" }[bars[0].kind]}`} format={span} axis={hours} height={150}
                  bars={bars.map((b) => ({ key: b.key, label: label(b), y: b.minutes, color: "var(--color-strain)", tick: b.kind === "monat" ? b.key.slice(5) : bars.length <= 7 && b.kind === "tag" ? shortDay(b.key) : dateShort(b.key) }))} />
              </section>

              {byWeek(list.slice(0, count)).map((g) => (
                <section key={g.week} className="mt-7">
                  <div className="mb-2 flex items-baseline justify-between px-1"><h2 className="text-sm caps">{weekName(g.week, today)}</h2><p className="figure text-soft">{span(totals(list.filter((i) => weekOf(i.day)[0] === g.week)).minutes)}</p></div>
                  <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-panel">{g.items.map((i) => <Entry key={i.workout.id} item={i} go={go} />)}</ul>
                </section>
              ))}
              {list.length > count && <button type="button" className={`${secondary} mt-6 w-full`} onClick={() => setCount(count + 30)}>Ältere zeigen</button>}
            </>
          )}
        </>
      )}
    </>
  );
}

/** Eine Zeile der Liste. Der Streifen unten zeigt, wie sich die Zeit auf die Pulszonen verteilt. */
function Entry({ item: { workout: w, stats: s, day }, go }: { item: Item; go: (to: string) => void }) {
  const zones = s.zones.slice(1), total = zones.reduce((a, b) => a + b, 0);
  return (
    <li>
      <button type="button" className="block w-full p-3 text-left active:bg-raised" onClick={() => go(`training/${w.id}`)}>
        <span className="flex items-center gap-3">
          <span className="grid size-14 shrink-0 place-items-center content-center gap-0.5 rounded-xl bg-strain text-ground"><SportIcon sport={w.sport} className="size-5" /><span className="figure text-lg leading-none">{s.strain === null ? "–" : num(s.strain, 1)}</span></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm caps">{nameOf(w)}</span><span className="mt-0.5 flex items-center gap-1.5 text-sm text-soft">{dayName(day)}, {clock(w.start)}{w.track.length > 1 && <MapPin className="size-3.5 shrink-0" aria-label="mit Karte" />}</span></span>
          <span className="shrink-0 text-right"><span className="figure block text-xl leading-tight"><Value text={span(s.active / 60)} /></span><span className="block text-sm text-soft tabular-nums">{w.distance ? `${km(w.distance)} km` : s.average === null ? "ohne Puls" : `Ø ${num(s.average)} bpm`}</span></span>
        </span>
        {s.cooldown && <span className="mt-2.5 flex items-center gap-2 text-sm text-soft"><HeartPulse className="size-4 shrink-0" aria-hidden /><span>{s.cooldown.seconds === null ? "Puls erholt nach mehr als" : "Puls erholt nach"} <b className="figure text-ink">{timer(s.cooldown.seconds ?? s.cooldown.seen)}</b> min</span></span>}
        {total > 0 && <span className="mt-2.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>{zones.map((z, k) => z > 0 && <span key={k} style={{ width: `${(z / total) * 100}%`, background: `var(--color-zone${k + 1})` }} />)}</span>}
      </button>
    </li>
  );
}

const zoneName = (z: number) => (z ? `Zone ${z}` : "unter Zone 1");
/** Aerob heißt Zone 1 bis 3, anaerob Zone 4 und 5, wie überall in der App. */
/** Wie lange Pause nach dieser Einheit sinnvoll ist und wann es wieder hart sein darf. */
function RestCard({ days, id }: { days: Map<DayKey, Day>; id: string }) {
  const rest = useMemo(() => restAfter(days, id), [days, id]), now = Date.now() / 1000;
  if (!rest) return null;
  const open = rest.ready > now;
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <h2 className="text-sm caps">Nächste harte Einheit</h2>
      <p className="mt-2 text-2xl leading-tight font-medium first-letter:uppercase">{!rest.hours ? "Jederzeit" : open ? readyText(rest.ready, now) : `${rest.hours} Stunden Pause`}</p>
      <p className="mt-1 text-soft">{!rest.hours ? "Diese Einheit war leicht genug, dafür brauchst du keine Pause." : open ? `Das sind rund ${rest.hours} Stunden Pause. Locker bewegen kannst du dich vorher.` : "So viel war nach dieser Einheit sinnvoll. Die Zeit ist vorbei."}</p>
      {rest.hours > 0 && <p className="mt-3 text-sm text-soft">Geschätzt aus Belastung, harten Zonen, Muskelarbeit und deiner Erholung am Morgen danach. Fühlst du dich noch müde, warte länger.</p>}
    </section>
  );
}

function Aerobic({ stats: s, profile, muscles }: { stats: WorkoutStats; profile: Profile; muscles: boolean }) {
  const easy = s.zones[1] + s.zones[2] + s.zones[3], hard = s.zones[4] + s.zones[5], share = hard / (easy + hard);
  if (!(easy + hard > 0) || s.hard === null) return null;
  const [title, text] = share >= 0.5 ? ["Überwiegend anaerob", "Das trainiert Tempo und Tempohärte und braucht mehr Erholung."] : share >= 0.2 ? ["Aerob und anaerob gemischt", "Ausdauer mit harten Abschnitten."] : [muscles ? "Fürs Herz überwiegend aerob" : "Überwiegend aerob", muscles ? "Die Arbeit der Muskeln steht weiter unten." : "Das trainiert vor allem deine Grundausdauer."];
  // Beide Anteile ergeben zusammen immer 100.
  const time = Math.round(share * 100), load = Math.round(s.hard * 100);
  return (
    <section className="mt-6 rounded-2xl bg-panel p-4">
      <h2 className="text-lg font-medium">{title}</h2><p className="text-soft">{text}</p>
      <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>{easy > 0 && <span style={{ flexGrow: easy, background: "var(--color-strain)" }} />}{hard > 0 && <span style={{ flexGrow: hard, background: "var(--color-warm)" }} />}</div>
      <dl className="mt-4 grid grid-cols-2 gap-4">{([["Aerob", "var(--color-strain)", easy, 100 - time, 100 - load], ["Anaerob", "var(--color-warm)", hard, time, load]] as const).map(([name, color, min, t, l]) => (
        <div key={name}><dt className="flex items-center gap-2 text-sm caps"><span className="size-3 rounded-xs" style={{ background: color }} aria-hidden />{name}</dt>
          <dd className="figure mt-1 text-3xl leading-tight"><Value text={exact(min)} /></dd><dd className="text-sm text-soft tabular-nums">{t} % der Zeit</dd><dd className="text-sm text-soft tabular-nums">{l} % der Pulsbelastung</dd></div>
      ))}</dl>
      <p className="mt-4 text-sm text-soft">Anaerob zählt ab {zoneRange(4, profile)[0]} bpm, also Zone 4 und 5. Geschätzt aus dem Puls.{muscles && " Kurze, harte Muskelarbeit sieht der Puls kaum, der anaerobe Anteil ist hier in Wahrheit höher."}</p>
    </section>
  );
}

/** Wie der Puls nach dem Ende fällt und wann er wieder unten ist. */
function CooldownSection({ cooldown: c, end, earlier, profile }: { cooldown: Cooldown; end: number; earlier: number[]; profile: Profile }) {
  const own = c.seconds ?? c.seen, to = end + Math.min(c.seen, Math.max(300, (c.seconds ?? c.seen) + 180)), points = c.points.filter(([t]) => t <= to), usual = typical(earlier), top = Math.max(own, usual?.[1] ?? 0, 300) * 1.15;
  return (
    <Section title="Pulserholung">
      <div className="rounded-2xl bg-panel p-4">
        <p className="figure text-5xl leading-none">{c.seconds === null && "> "}{timer(own)}<span className="ml-1.5 text-xl text-soft">min</span></p>
        <p className="mt-2 text-soft">{c.seconds === null ? `So lange wurde gemessen, dein Puls war noch nicht dauerhaft unter ${num(c.target)}.` : `So lange hat es gedauert, bis dein Puls von ${c.from} auf unter ${num(c.target)} gefallen ist und dort blieb.`}</p>
        <Track className="mt-4" share={own / top} range={usual && [usual[0] / top, usual[1] / top]} color="var(--color-sleep)" />
        <p className="mt-2 text-sm text-soft">{usual ? <RangeKey>Üblich bei dieser Sportart: {timer(Math.round(usual[0]))} bis {timer(Math.round(usual[1]))} min</RangeKey> : "Dein üblicher Bereich erscheint ab sieben Aktivitäten dieser Sportart."}</p>
        {(c.drop[0] !== null || c.drop[1] !== null) && <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">{c.drop.map((d, i) => d !== null && <div key={i}><dt className="text-xs text-soft caps">Nach {i + 1} min</dt><dd className="figure mt-0.5 text-2xl">{d > 0 ? "−" : "+"}{Math.abs(d)}<span className="ml-1 text-sm text-soft">Schläge</span></dd></div>)}</dl>}
        {points.length > 2 && <div className="mt-4 border-t border-line pt-3"><SignalChart from={end} to={to} points={[[end, c.from], ...points]} scale={pulseScale([[end, c.from], ...points])} steps={zoneSteps(zoneBounds(profile))} color="var(--color-sleep)" label="Puls nach dem Ende der Aktivität" format={(v) => `${num(v)} bpm`} idle={c.seconds === null ? "Puls nach dem Ende" : "Puls nach dem Ende"}
          edges={[{ time: end, text: "Ende" }, ...(c.seconds === null ? [] : [{ time: end + c.seconds, text: `nach ${timer(c.seconds)}` }])]} /></div>}
      </div>
      <p className="mt-2 text-sm text-soft">Als erholt gilt dein Puls, sobald er eine Minute lang unter {num(c.target)} bleibt. Das sind 30 % des Wegs von deinem Ruhepuls zu deinem Höchstpuls. Wird die Zeit über Wochen kürzer, spricht das für bessere Fitness.</p>
    </Section>
  );
}

const SportButton = ({ id, begin }: { id: string; begin: (sport: string) => void }) => <button type="button" className="flex min-h-16 items-center gap-3 rounded-2xl bg-panel px-4 text-left font-medium active:bg-raised" onClick={() => begin(id)}><SportIcon sport={id} className="size-6 text-strain" />{sportOf(id).name}</button>;
export function Start({ begin, recent }: { begin: (sport: string) => void; /** Zuletzt gemachte Sportarten. */ recent: string[] }) {
  const group = (gps: boolean) => (
    <div className="grid grid-cols-2 gap-2">
      {SPORTS.filter((s) => s.gps === gps).map((s) => <SportButton key={s.id} id={s.id} begin={begin} />)}
    </div>
  );
  return (
    <>
      <p className="text-soft">Wähle eine Sportart, danach siehst du alles vor dem Start.</p>
      {recent.length > 0 && <Section title="Zuletzt"><div className="grid grid-cols-2 gap-2">{recent.map((id) => <SportButton key={id} id={id} begin={begin} />)}</div></Section>}
      <Section title="Mit GPS vom iPhone">{group(true)}</Section>
      <Section title="Ohne Strecke">{group(false)}</Section>
    </>
  );
}

export const Back = ({ onClick }: { onClick: () => void }) => <button type="button" className="-ml-2 inline-flex min-h-11 items-center gap-1 pr-3 text-soft" onClick={onClick}><ChevronLeft className="size-5" aria-hidden />Zurück</button>;

export function Detail({ reading, item, days, profile, back, remove, change }: { /** Einordnung durch die KI. */ reading: ReactNode; item: Day["workouts"][number]; days: Map<DayKey, Day>; profile: Profile; back: () => void; /** Beides fehlt bei erfundenen Aktivitäten. */ remove?: () => Promise<void>; change?: (w: Workout) => Promise<void> }) {
  const { workout: w, stats: s } = item, sport = sportOf(w.sport), added = w.id.startsWith("m-"), [editing, setEditing] = useState(false), [error, setError] = useState("");
  const attempt = (job: Promise<void>, text: string) => { setError(""); job.catch(() => setError(text)); };
  const curve = useMemo(() => pulseCurve(w, s.hr), [w, s]), pulseAt = (y: number | null, after: string) => ({ y, label: `nach ${after}${y === null ? "" : `, ${zoneName(zoneOf(y, zoneBounds(profile)))}`}` });
  const track = useMemo(() => legs(w.track, w.fit?.pauses ?? w.pauses), [w]), up = w.fit ? w.fit.ascent : climb(w.track), parts = sport.speed === "pace" ? splits(w.track, w.fit?.pauses ?? w.pauses) : [];
  const load = async (file: File | undefined) => {
    if (!file || !change) return;
    setError("");
    try { await change(addFit(w, readFit(await file.arrayBuffer()))); scrollTo({ top: 0 }); }
    catch (e) { setError(e instanceof FitError ? e.message : "Die Datei ließ sich nicht hinzufügen. Versuche es gleich noch einmal."); }
  };
  const fastest = Math.min(...parts.filter((p) => p.meters === 1000).map((p) => p.seconds)), slowest = Math.max(...parts.map((p) => p.seconds / p.meters));
  /** Frühere Aktivitäten derselben Sportart. */
  const same = [...days.values()].flatMap((d) => d.workouts.filter((x) => x.workout.start < w.start && nameOf(x.workout) === nameOf(w) && x.stats.source !== null)).slice(-30);
  const facts: [string, string, string?][] = [["Dauer", ...(/^(.*) (min|h)$/.exec(span(s.active / 60))!.slice(1) as [string, string])]];
  if (w.fit) facts.push(["Fahrzeit", timer(Math.round(w.fit.active)), w.fit.active >= 3600 ? "h" : "min"]);
  if (w.distance) facts.push(["Strecke", km(w.distance), "km"]);
  if (w.distance && sport.speed) facts.push([sport.speed === "pace" ? "Tempo" : "Schnitt", speed(w.distance, s.moving, sport.speed), speedUnit(sport.speed)]);
  facts.push(["Puls im Schnitt", s.average === null ? "–" : String(s.average), "bpm"], ["Höchster Puls", s.peak === null ? "–" : String(s.peak), "bpm"]);
  if (s.ride?.average != null) facts.push(["Leistung im Schnitt", num(s.ride.average), "Watt"], ["Höchste Leistung", num(s.ride.peak!), "Watt"]);
  if (s.ride?.cadence) facts.push(["Trittfrequenz", num(s.ride.cadence), "U/min"]);
  if (s.cooldown) facts.push(["Puls erholt nach", `${s.cooldown.seconds === null ? "> " : ""}${timer(s.cooldown.seconds ?? s.cooldown.seen)}`, "min"]);
  if (s.kcal !== null) facts.push(["Energie", num(s.kcal), "kcal"]);
  if (up !== null && w.distance) facts.push(["Aufstieg", num(up), "m"]);
  if (editing && change) return (
    <>
      <Back onClick={() => setEditing(false)} />
      <h1 className="mt-2 text-2xl font-medium">Aktivität ändern</h1>
      <PastForm first={w} submit={async (next) => { await change({ ...w, ...next, id: w.id, name: next.sport === w.sport ? w.name : undefined }); setEditing(false); }} />
    </>
  );
  return (
    <>
      <Back onClick={back} />
      <div className="mt-2 flex items-start justify-between gap-4">
        <div><h1 className="text-2xl font-medium">{nameOf(w)}</h1><p className="text-soft tabular-nums">{dayName(dayKey(w.start))}, {clock(w.start)} bis {clock(w.end)}</p>{w.strap && <p className="text-sm text-soft">Vom Strap aufgezeichnet</p>}{w.fit && <p className="text-sm text-soft">Mit FIT-Datei vom Radcomputer</p>}</div>
        <div className="text-right"><p className="figure text-4xl leading-none text-strain">{s.strain === null ? "–" : num(s.strain, 1)}</p><p className="mt-1 text-sm text-soft">Belastung</p></div>
      </div>
      {track.length > 0 && <TrackMap legs={track} />}
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {facts.map(([k, v, unit]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="figure text-3xl leading-tight">{v}{unit && v !== "–" && <span className="ml-1 text-base font-normal text-soft">{unit}</span>}</dd></div>)}
      </dl>
      <Aerobic stats={s} profile={profile} muscles={w.sport === "strength" || w.sport === "climb"} />
      <RestCard days={days} id={w.id} />
      <Section title="Pulsverlauf">
        {s.source === null ? <Empty>Für diese Zeit liegt kein Puls vor. Rufst du den Strap innerhalb von etwa 43 Stunden ab, wird er ergänzt.</Empty> : (
          <>
            <LineChart label="Puls während der Aktivität" height={220} points={curve.values.map((y, i) => pulseAt(y, curve.step === 60 ? `${i} min` : `${timer(i * curve.step)} min`))} table={s.hr.map((y, i) => pulseAt(y, `${i} min`))} color="var(--color-strain)" scale={zoneSteps(zoneBounds(profile))} format={(v) => `${num(v)} bpm`} idle={s.source === "live" ? `Alle ${curve.step} Sekunden ein Punkt, ${w.fit?.before.hr ? "vom Radcomputer gemessen" : w.strap ? "vom Strap jede Sekunde gemessen" : "live mitgeschrieben"}` : "Aus den Minutenwerten des Straps ergänzt"}
              ticks={[0, 0.5, 1].map((p) => { const at = Math.round(p * (curve.values.length - 1)); return { at, text: `${Math.round((at * curve.step) / 60)} min` }; })} />
            <h3 className="mt-5 text-sm caps">Zeit in Pulszonen</h3>
            <div className="mt-1"><Zones zones={s.zones} usual={same.map((x) => x.stats.zones)} profile={profile} /></div>
            {s.zonesFromStrap && <p className="mt-3 text-sm text-soft">Zeiten vom Strap gezählt.</p>}
          </>
        )}
      </Section>
      {s.ride?.average != null && (
        <Section title="Leistung">
          <LineChart label="Leistung während der Fahrt" points={s.ride.watts.map((y, i) => ({ y, label: `nach ${i} min` }))} color="var(--color-strain)" low={0} usual={s.ride.average} format={(v) => `${num(v)} Watt`} idle={`Im Schnitt ${num(s.ride.average)} Watt`}
            ticks={[0, 0.5, 1].map((p) => { const at = Math.round(p * (s.ride!.watts.length - 1)); return { at, text: `${at} min` }; })} />
        </Section>
      )}
      {(w.sport === "strength" || w.sport === "climb" || w.sets) && <MuscleSection key={w.id} workout={w} load={s.load} muscle={s.muscle} earlier={[...days.values()].flatMap((d) => d.workouts.map((x) => x.workout)).filter((x) => x.start < w.start)} change={change} />}
      {s.cooldown && <CooldownSection cooldown={s.cooldown} end={w.end} earlier={same.flatMap((x) => x.stats.cooldown?.seconds ?? [])} profile={profile} />}
      <div className="mt-9">{reading}</div>
      {parts.length > 1 && (
        <Section title="Kilometer">
          {parts.length >= 7 && <p className="mb-3 text-sm text-soft"><RangeKey>Übliches Tempo in dieser Aktivität</RangeKey></p>}
          <ul className="space-y-2">
            {parts.map((p) => { const pace = p.seconds / p.meters; return (
              <li key={p.km} className="grid grid-cols-[3rem_1fr_4rem] items-center gap-3"><span className="text-soft tabular-nums">{p.meters === 1000 ? p.km : num(p.meters / 1000, 2)}</span>
                <Track share={pace / slowest} range={typical(parts.map((x) => x.seconds / x.meters / slowest))} color={p.seconds === fastest ? "var(--color-strain)" : "color-mix(in oklab, var(--color-strain) 60%, var(--color-ground))"} />
                <span className="figure text-right">{timer(Math.round(pace * 1000))}</span></li>
            ); })}
          </ul>
          <p className="mt-3 text-sm text-soft">Minuten pro Kilometer, der schnellste ist hervorgehoben.</p>
        </Section>
      )}
      {change && (w.fit
        ? <div className="mt-10"><Confirm label="FIT-Datei entfernen" question="Strecke, Karte und Leistung aus der Datei wieder entfernen? Puls und Belastung bleiben." yes="Entfernen" run={() => attempt(change(removeFit(w)), "Die Datei ließ sich nicht entfernen. Versuche es gleich noch einmal.")} /></div>
        : (sport.gps || sport.speed) && (
          <div className="mt-10">
            {/* Ohne die allgemeine Angabe graut iOS Dateien mit unbekannter Endung aus. */}
            <label className={`${secondary} w-full cursor-pointer focus-within:outline-2`}><FileUp className="size-4" aria-hidden />FIT-Datei hinzufügen<input type="file" accept=".fit,application/octet-stream" className="sr-only" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} /></label>
            <p className="mt-2 text-sm text-soft">Vom Radcomputer, zum Beispiel Wahoo ELEMNT. Strecke, Karte, Tempo und Leistung kommen dann aus der Datei, der Puls bleibt vom Strap.</p>
          </div>
        ))}
      {change && added && <button type="button" className={`${secondary} mt-10 w-full`} onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden />Sportart, Beginn oder Dauer ändern</button>}
      {change && !added && (
        <label className="mt-10 block">Sportart ändern
          <select className="mt-1.5 block min-h-12 w-full appearance-none rounded-xl border border-field bg-ground px-3" value={w.name ? "" : w.sport} onChange={(e) => attempt(change({ ...w, sport: e.target.value, name: undefined }), "Die Sportart ließ sich nicht speichern. Versuche es gleich noch einmal.")}>
            {w.name && <option value="" disabled>{w.name}</option>}
            {SPORTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      )}
      {error && <p role="alert" className="mt-4 text-bad">{error}</p>}
      {remove && <div className="mt-6"><Confirm label="Aktivität löschen" question="Diese Aktivität endgültig löschen?" yes="Löschen" run={() => attempt(remove(), "Die Aktivität ließ sich nicht löschen. Versuche es gleich noch einmal.")} /></div>}
    </>
  );
}

/** Aktivität ohne Aufzeichnung. Den Puls ergänzen die Minutenwerte des Straps, soweit vorhanden. */
export function AddPast({ back, recent, save }: { back: () => void; recent: string[]; save: (w: Workout) => Promise<void> }) {
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Aktivität nachtragen</h1>
      <p className="mt-1 text-soft">Lag der Strap an, kommt der Puls aus seinen Minutenwerten dazu.</p>
      <PastForm sport={recent[0]} submit={(w) => save({ ...w, id: `m-${w.start}-${w.sport}`, pauses: [], hr: [], track: [], distance: null })} />
    </>
  );
}

function PastForm({ first, sport: last = "run", submit }: { first?: Workout; sport?: string; submit: (w: Pick<Workout, "sport" | "start" | "end">) => Promise<void> }) {
  const [sport, setSport] = useState(first?.sport ?? last), [from, setFrom] = useState(() => { const d = new Date(first ? first.start * 1000 : Date.now() - 3600_000); return `${dayKey(d.getTime() / 1000)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }), [min, setMin] = useState(first ? String(Math.round((first.end - first.start) / 60)) : "45");
  const start = new Date(from).getTime() / 1000, length = Number(min), error = !Number.isFinite(start) ? "Gib Tag und Uhrzeit an." : !(length >= 1 && length <= 1440) ? "Die Dauer muss zwischen 1 und 1440 Minuten liegen." : start + length * 60 > Date.now() / 1000 ? "Die Aktivität liegt noch in der Zukunft." : "", [shown, setShown] = useState(false), [failed, setFailed] = useState(false);
  const input = "mt-1.5 block min-h-12 w-full min-w-0 appearance-none rounded-xl border border-field bg-ground px-3";
  return (
    <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setFailed(false); if (error) setShown(true); else submit({ sport, start, end: start + length * 60 }).catch(() => setFailed(true)); }}>
      <label className="block">Sportart<select className={input} value={sport} onChange={(e) => setSport(e.target.value)}>{SPORTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="block">Beginn<input type="datetime-local" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="block">Dauer in Minuten<input inputMode="numeric" className={input} value={min} onChange={(e) => setMin(e.target.value)} /></label>
      {shown && error && <p role="alert" className="text-bad">{error}</p>}
      {failed && <p role="alert" className="text-bad">Das Speichern hat nicht geklappt. Versuche es gleich noch einmal.</p>}
      <button type="submit" className={`${primary} w-full`}>Speichern</button>
    </form>
  );
}
