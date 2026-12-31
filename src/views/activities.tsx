import { Activity, ChevronDown, ChevronLeft, ChevronRight, FileUp, FileX, HeartPulse, Hourglass, MapPin, Pencil, Play, Plus, Share, Sparkle, Trash2, Zap } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { climb, legs, splits } from "../lib/geo";
import { applyFilter, byWeek, itemsOf, NO_FILTER, slots, smallOf, sportsOf, totals, type Filter, type Item, type Slot } from "../lib/activities";
import { clock, dateShort, dayName, exact, hours, km, num, shortDay, span, speed, speedUnit, timer } from "../lib/format";
import { removeFit, type FitRide } from "../lib/fit";
import { fitName, writeFit } from "../lib/fitout";
import { handOver } from "../lib/export";
import { fallText, type Cooldown } from "../lib/cooldown";
import { profileAt, pulseCurve, weekOf, zoneBounds, zoneOf, zoneRange, type Day, type WorkoutStats } from "../lib/metrics";
import { dayKey, dayStart, shiftDay, type DayKey, type Minutes, type Profile, type Workout } from "../lib/model";
import { feel } from "../lib/haptics";
import { nameOf, SPORTS, sportOf } from "../lib/sports";
import { BarChart, LineChart, fitScale, SignalChart, zoneSteps, type Signal } from "../ui/charts";
import { Arrow, Confirm, Empty, primary, secondary, Section, SportIcon, Value } from "../ui/parts";
import { Drawer } from "../ui/drawer";
import { TrackMap } from "../ui/map";
import { RangeKey, Track, typical } from "../ui/sheet";
import { average } from "../ui/trend";
import { restAfter, restLines } from "../lib/rest";
import { standText } from "../ui/status";
import { FitImport } from "./fit";
import { Zones } from "./strain";

const SPANS: [Filter["span"], string][] = [[7, "7 Tage"], [30, "30 Tage"], [90, "3 Monate"], [null, "Alles"]];
const weekName = (week: DayKey, today: DayKey) => { const now = weekOf(today)[0]; return week === now ? "Diese Woche" : week === shiftDay(now, -7) ? "Letzte Woche" : `${dateShort(week)} bis ${dateShort(shiftDay(week, 6))}`; };
const monthName = (key: string) => new Date(dayStart(`${key}-01`) * 1000).toLocaleDateString("de-DE", { month: "long", year: "numeric" });
const chip = (on: boolean) => `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap ${on ? "bg-ink text-ground" : "bg-panel text-ink"}`;

/** Läuft mit der Uhr mit und rechnet nach jedem Abruf neu, aus allen Einheiten der letzten Tage. */
function RestBanner({ days, today, stand }: { days: Map<DayKey, Day>; today: DayKey; stand: number | null }) {
  const rest = useMemo(() => restAfter(days), [days]), [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const tick = () => setNow(Date.now() / 1000), t = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, []);
  if (!rest) return null;
  // Fehlt der letzte Abruf, kann ein Training des Straps noch nicht mitgezählt sein.
  const { title, text, go } = restLines(rest, days.get(today)?.recovery?.score ?? null, now), old = stand !== null && now - stand > 12 * 3600;
  return (
    <section className="mt-4 flex items-center gap-3 rounded-2xl bg-panel px-4 py-3" aria-label="Nächste harte Einheit">
      {go ? <Zap className="size-5 shrink-0 text-gut" aria-hidden /> : <Hourglass className="size-5 shrink-0 text-warm" aria-hidden />}
      <div className="min-w-0"><p className="font-medium">{title}</p>
        <p className="text-sm text-soft">{text}</p>
        {old && <p className="mt-1 text-sm text-warm">{standText(stand)}. Ruf den Strap ab, damit alles mitzählt.</p>}</div>
    </section>
  );
}

/** Eine geteilte FIT-Datei, zu der es noch keine Aktivität gibt. */
function FitWaiting({ ride, create, drop }: { ride: FitRide; create: () => Promise<void>; drop: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4" aria-label="FIT-Datei wartet">
      <p className="font-medium">FIT-Datei wartet</p>
      <p className="mt-1 text-sm text-soft">{dayName(dayKey(ride.start))}, {clock(ride.start)} bis {clock(ride.end)}. Nach dem nächsten Abruf kommt sie von selbst zur passenden Aktivität. Hat der Strap keine aufgezeichnet, leg sie aus der Datei an.</p>
      <button type="button" className={`${secondary} mt-3 w-full`} onClick={() => { setFailed(false); create().catch(() => setFailed(true)); }}>Aktivität aus Datei anlegen</button>
      <Confirm label="Datei verwerfen" question="Diese FIT-Datei verwerfen? In der Wahoo-App bleibt sie erhalten." yes="Verwerfen" run={drop} />
      {failed && <p role="alert" className="mt-2 text-bad">Das Speichern hat nicht geklappt. Versuche es gleich noch einmal.</p>}
    </section>
  );
}

export function Activities({ stand, waiting, days, go, recording, today, filter, setFilter }: { /** Letzter Abruf. */ stand: number | null; /** Karte einer wartenden Datei. */ waiting: { ride: FitRide; create: () => Promise<void>; drop: () => void } | null; days: Map<DayKey, Day>; go: (to: string) => void; recording: boolean; today: DayKey; filter: Filter; setFilter: (f: Filter) => void }) {
  const [count, setCount] = useState(30), all = useMemo(() => itemsOf(days), [days]), brief = useMemo(() => smallOf(days), [days]);
  const list = applyFilter(all, filter, today), sports = sportsOf(all, applyFilter(all, { ...filter, sport: null }, today)), sum = totals(list), bars = slots(list, filter.span, today);
  const most = Math.max(30, ...bars.map((b) => b.minutes)), step = [15, 30, 60, 120, 180, 300, 600, 1200, 3000].find((s) => most / s <= 4) ?? 6000, top = Math.ceil(most / step) * step;
  const label = (b: Slot) => (b.kind === "tag" ? dayName(b.key) : b.kind === "woche" ? weekName(b.key, today) : monthName(b.key));
  // Kurze Bewegungen stehen als eine Zeile je Tag zwischen den Aktivitäten, nur ohne Filter nach Sportart oder Karte.
  const shown = list.slice(0, count), until = list.length > count ? shown.at(-1)!.day : null, small = filter.sport !== null || filter.route ? [] : brief.filter(([{ day }]) => (filter.span === null || day > shiftDay(today, -filter.span)) && (until === null || day >= until));
  const rows: Row[] = [...shown.map((item) => ({ day: item.day, at: item.workout.start, item })), ...small.map((items) => ({ day: items[0].day, at: items[0].workout.start, items }))].sort((a, b) => b.at - a.at);
  const change = (f: Partial<Filter>) => { setFilter({ ...filter, ...f }); setCount(30); };
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2"><h1 className="text-3xl font-medium">Aktivitäten</h1><button type="button" className={`${secondary} min-h-11 text-sm`} onClick={() => go("nachtragen")}><Plus className="size-4" aria-hidden />Nachtragen</button></div>
      <RestBanner days={days} today={today} stand={stand} />
      {waiting && <FitWaiting {...waiting} />}
      {recording && <button type="button" className={`${primary} mt-4 w-full`} onClick={() => go("aufnahme")}><Play className="size-5 fill-current" aria-hidden />Zur laufenden Aktivität</button>}
      {!all.length && !brief.length ? <div className="mt-6"><Empty>Hier erscheinen deine Aktivitäten mit Strecke, Puls und Belastung. Was der Strap selbst aufgezeichnet hat, kommt beim nächsten Abruf dazu.</Empty></div> : (
        <>
          <div className="mt-4 grid grid-cols-4 rounded-xl bg-panel p-1 text-sm" role="group" aria-label="Zeitraum">{SPANS.map(([span, name]) => <button key={name} type="button" aria-pressed={filter.span === span} className={`min-h-11 rounded-lg ${filter.span === span ? "bg-ink font-semibold text-ground" : "text-soft"}`} onClick={() => change({ span })}>{name}</button>)}</div>
          <div className="-mx-4 mt-2 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 py-1" role="group" aria-label="Sportart">
            <button type="button" aria-pressed={filter.sport === null && !filter.route} className={chip(filter.sport === null && !filter.route)} onClick={() => change({ sport: null, route: false })}>Alle</button>
            {sports.map((s) => { const on = filter.sport === s.name; return <button key={s.name} type="button" aria-pressed={on} className={chip(on)} onClick={() => change({ sport: on ? null : s.name })}><SportIcon sport={s.sport} className="size-4" />{s.name}<span className={`tabular-nums ${on ? "opacity-70" : "text-soft"}`}>{s.shown}</span></button>; })}
            {all.some((i) => i.workout.track.length > 1) && <button type="button" aria-pressed={filter.route} className={chip(filter.route)} onClick={() => change({ route: !filter.route })}><MapPin className="size-4" aria-hidden />Mit Karte</button>}
          </div>

          {!rows.length ? <div className="mt-4 rounded-2xl bg-panel p-5 text-center"><p className="text-soft">Keine Aktivität passt zu dieser Auswahl.</p><button type="button" className={`${secondary} mt-4`} onClick={() => change(NO_FILTER)}>Filter zurücksetzen</button></div> : (
            <>
              {list.length > 0 && <section className="mt-4 rounded-2xl bg-panel p-4" aria-label="Zusammenfassung">
                <h2 className="text-sm caps">{filter.sport ?? (filter.route ? "Mit Karte" : "Trainingszeit")}</h2>
                <p className="figure mt-1 text-6xl leading-none"><Value text={span(sum.minutes)} /></p>
                <dl className="mt-4 mb-4 grid grid-cols-3 gap-3 border-t border-line pt-4">
                  {([["Aktivitäten", num(sum.count)], ["Ø Belastung", sum.strain === null ? "–" : num(sum.strain, 1)], sum.meters > 0 ? ["Strecke", `${num(sum.meters / 1000, sum.meters < 1e5 ? 1 : 0)} km`] : ["Ø Dauer", span(sum.minutes / sum.count)]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-soft caps">{k}</dt><dd className="figure mt-0.5 text-xl whitespace-nowrap"><Value text={v} /></dd></div>)}
                </dl>
                <BarChart label="Trainingszeit im Verlauf" max={top} ticks={Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)} idle={`Zeit je ${{ tag: "Tag", woche: "Woche", monat: "Monat" }[bars[0].kind]}`} format={span} axis={hours} height={150}
                  bars={bars.map((b) => ({ key: b.key, label: label(b), y: b.minutes, color: "var(--color-strain)", tick: b.kind === "monat" ? b.key.slice(5) : bars.length <= 7 && b.kind === "tag" ? shortDay(b.key) : dateShort(b.key) }))} />
              </section>}

              {byWeek(rows).map((g) => (
                <section key={g.week} className="mt-7">
                  <div className="mb-2 flex items-baseline justify-between px-1"><h2 className="text-sm caps">{weekName(g.week, today)}</h2><p className="figure text-soft">{span(totals(list.filter((i) => weekOf(i.day)[0] === g.week)).minutes)}</p></div>
                  <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-panel">{g.items.map((i) => ("item" in i ? <Entry key={i.item.workout.id} item={i.item} go={go} /> : <Small key={i.day} items={i.items} go={go} />))}</ul>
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

type Row = { day: DayKey; at: number } & ({ item: Item } | { items: Item[] });
/** Was der Strap an einem Tag nebenbei erkannt hat, zusammengefasst in einer Zeile zum Aufklappen. */
function Small({ items, go }: { items: Item[]; go: (to: string) => void }) {
  const [open, setOpen] = useState(false), minutes = items.reduce((n, i) => n + i.stats.active / 60, 0);
  return (
    <li>
      <button type="button" className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left -outline-offset-4 active:bg-raised" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="grid w-14 shrink-0 place-items-center text-soft"><Sparkle className="size-5" aria-hidden /></span>
        <span className="min-w-0 flex-1"><span className="block">{items.length === 1 ? "1 kurze Bewegung" : `${items.length} kurze Bewegungen`}</span><span className="block text-sm text-soft">{dayName(items[0].day)}</span></span>
        <span className="figure shrink-0 text-soft"><Value text={span(minutes)} /></span>
        <ChevronDown className={`size-5 shrink-0 text-soft transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && <ul className="divide-y divide-line border-t border-line bg-ground/50">{items.map((i) => <Entry key={i.workout.id} item={i} go={go} />)}</ul>}
    </li>
  );
}

/** Eine Zeile der Liste. Der Streifen unten zeigt, wie sich die Zeit auf die Pulszonen verteilt. */
function Entry({ item: { workout: w, stats: s, day }, go }: { item: Item; go: (to: string) => void }) {
  const zones = s.zones.slice(1), total = zones.reduce((a, b) => a + b, 0);
  return (
    <li>
      <button type="button" className="block w-full p-3 text-left -outline-offset-4 active:bg-raised" onClick={() => go(`training/${w.id}`)}>
        <span className="flex items-center gap-3">
          <span className="grid size-14 shrink-0 place-items-center content-center gap-0.5 rounded-xl bg-strain text-ground"><SportIcon sport={w.sport} className="size-5" /><span className="figure text-base leading-none">{s.strain === null ? "–" : num(s.strain, 1)}</span></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm caps">{nameOf(w)}</span><span className="mt-0.5 flex items-center gap-1.5 text-sm text-soft">{dayName(day)}, {clock(w.start)}{w.track.length > 1 && <MapPin className="size-3.5 shrink-0" role="img" aria-label="mit Karte" />}</span></span>
          <span className="shrink-0 text-right"><span className="figure block text-xl leading-tight"><Value text={span(s.active / 60)} /></span><span className="block text-sm text-soft tabular-nums">{w.distance ? `${km(w.distance)} km` : s.average === null ? "ohne Puls" : `Ø ${num(s.average)} bpm`}</span></span>
        </span>
        {s.cooldown && <span className="mt-2.5 flex items-center gap-2 text-sm text-soft"><HeartPulse className="size-4 shrink-0" aria-hidden /><span>Pulserholung <b className="figure text-ink">{fallText(s.cooldown.drop[0]!)}</b> in 1 min</span></span>}
        {total > 0 && <span className="mt-2.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>{zones.map((z, k) => z > 0 && <span key={k} style={{ width: `${(z / total) * 100}%`, background: `var(--color-zone${k + 1})` }} />)}</span>}
      </button>
    </li>
  );
}

/** Locker heißt Zone 1 bis 3, hohe Intensität Zone 4 und 5. Ob ein Muskel ohne Sauerstoff arbeitet, kann der Puls nicht sagen, darum heißt es hier nicht anaerob. */
function Intensity({ stats: s, profile, muscles, shares }: { stats: WorkoutStats; profile: Profile; muscles: boolean; /** Die Anteile stehen schon oben auf der Seite. */ shares: boolean }) {
  const easy = s.zones[1] + s.zones[2] + s.zones[3], hard = s.zones[4] + s.zones[5], share = hard / (easy + hard);
  if (!(easy + hard > 0) || s.hard === null) return null;
  const [title, text] = share >= 0.5 ? ["Überwiegend hohe Intensität", "Das trainiert Tempo und Tempohärte und braucht mehr Erholung."] : share >= 0.2 ? ["Locker und hart gemischt", "Ausdauer mit harten Abschnitten."] : ["Überwiegend locker", muscles ? "Dein Herz hat überwiegend locker gearbeitet." : "Das trainiert vor allem deine Grundausdauer."];
  // Beide Anteile ergeben zusammen immer 100.
  const time = Math.round(share * 100), load = Math.round(s.hard * 100);
  return (
    <section className="mt-6 rounded-2xl bg-panel p-4">
      <h2 className="text-base font-medium">{title}</h2><p className="text-soft">{text}</p>
      {!shares && <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>{easy > 0 && <span style={{ flexGrow: easy, background: "var(--color-strain)" }} />}{hard > 0 && <span style={{ flexGrow: hard, background: "var(--color-warm)" }} />}</div>}
      <dl className="mt-4 grid grid-cols-2 gap-4">{([["Locker", "var(--color-strain)", easy, 100 - time, 100 - load], ["Hohe Intensität", "var(--color-warm)", hard, time, load]] as const).map(([name, color, min, t, l]) => (
        <div key={name}><dt className="flex items-center gap-2 text-sm caps"><span className="size-3 rounded-xs" style={{ background: color }} aria-hidden />{name}</dt>
          <dd className="figure mt-1 text-3xl leading-tight"><Value text={exact(min)} /></dd>{!shares && <dd className="text-sm text-soft tabular-nums">{t} % der Zeit in Zonen</dd>}<dd className="text-sm text-soft tabular-nums">{l} % der Pulsbelastung</dd></div>
      ))}</dl>
      <p className="mt-4 text-sm text-soft">Hohe Intensität zählt ab {zoneRange(4, profile)[0]} bpm, also Zone 4 und 5. Geschätzt aus dem Puls.{muscles && " Kurze, harte Muskelarbeit sieht der Puls kaum, der harte Anteil ist hier in Wahrheit höher."}</p>
    </section>
  );
}

const Headline = ({ value, name, color, pill }: { value: string; name: string; color?: string; /** Üblicher Wert bei dieser Sportart. */ pill: ReactNode }) => (
  <div><p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="figure text-3xl leading-none" style={{ color }}>{value}</span>{pill && <span className="figure flex items-center gap-1 rounded-md bg-raised px-1.5 py-0.5 text-sm">{pill}</span>}</p><p className="mt-1.5 text-sm text-soft caps">{name}</p></div>
);
/** Schritte zählen nur, wo sie die Bewegung ausmachen. */
const stepsIn = (w: Workout, minutes: Minutes) => { let n = 0; if (["run", "walk", "hike"].includes(w.sport)) for (let t = Math.ceil(w.start / 60) * 60; t < w.end; t += 60) n += minutes.steps(t); return n; };

/** Woher die Belastung kommt: aus lockerer und harter Zeit. */
function Split({ stats: s }: { stats: WorkoutStats }) {
  const easy = s.zones[1] + s.zones[2] + s.zones[3], hard = s.zones[4] + s.zones[5], right = easy + hard > 0 ? hard / (easy + hard) : null;
  if (right === null) return null;
  const share = Math.round(right * 100);
  return (
    <div className="min-w-0 border-l border-line pl-5 max-[350px]:pl-3">
      <p className="flex items-end justify-between gap-2 text-sm leading-tight caps"><span>Locker</span><span className="text-right">Hohe Intensität</span></p>
      <div className="relative mt-1.5 flex h-3 overflow-hidden rounded-xs" aria-hidden><span className="bg-strain" style={{ width: `${100 - share}%` }} /><span className="flex-1 bg-warm" /><span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ink" style={{ left: `clamp(1px, ${100 - share}%, 100% - 1px)` }} /></div>
      <p className="figure mt-1.5 flex justify-between text-base"><span>{100 - share}%</span><span>{share}%</span></p>
    </div>
  );
}

/** Wie schnell der Puls nach dem Ende fällt. */
function CooldownSection({ cooldown: c, earlier, profile }: { cooldown: Cooldown; /** Abfall nach einer Minute bei früheren Aktivitäten derselben Sportart. */ earlier: number[]; profile: Profile }) {
  const own = c.drop[0]!, usual = typical(earlier, 3), top = Math.max(own, usual?.[1] ?? 0, 40) * 1.15, to = c.points.at(-1)![0], { bpm, seconds } = c.half, curve: Signal = [[c.end, c.from], ...c.points];
  return (
    <Section title="Pulserholung">
      <div className="rounded-2xl bg-panel p-4">
        <p className="figure text-6xl leading-none">{fallText(own)}<span className="ml-2 text-xl font-medium text-soft">Schläge in 1 min</span></p>
        {usual && <p className="mt-2 text-base font-medium">{own < usual[0] ? "Weniger als bei dir üblich" : own > usual[1] ? "Mehr als bei dir üblich" : "Wie bei dir üblich"}</p>}
        <p className="mt-1 text-soft">{own > 0 ? `So weit ist dein Puls in der ersten Minute gefallen, von ${c.from} auf ${c.from - own} bpm.` : "Dein Puls ist in der ersten Minute nicht gefallen. Wahrscheinlich warst du noch in Bewegung."}{c.pedal && ` Gezählt ab deinem letzten Tritt um ${clock(c.end)} Uhr.`}</p>
        <Track className="mt-4" share={Math.max(0, own) / top} range={usual && [Math.max(0, usual[0]) / top, Math.max(0, usual[1]) / top]} color="var(--color-sleep)" />
        <p className="mt-2 text-sm text-soft">{usual ? <RangeKey>Üblich bei dieser Sportart: {fallText(usual[0])} bis {fallText(usual[1])}</RangeKey> : "Dein üblicher Bereich erscheint ab der vierten Aktivität dieser Sportart."}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
          <div><dt className="text-sm text-soft caps">Nach 2 min</dt><dd className="figure mt-0.5 text-xl">{c.drop[1] === null ? "–" : <>{fallText(c.drop[1])}<span className="ml-1 text-sm text-soft">Schläge</span></>}</dd></div>
          <div><dt className="text-sm text-soft caps">Zur Hälfte erholt</dt><dd className="figure mt-0.5 text-xl">{seconds === null ? "–" : <>{timer(seconds)}<span className="ml-1 text-sm text-soft">min</span></>}</dd><dd className="text-sm text-soft">{seconds === null ? `${bpm} bpm nicht erreicht` : `unter ${bpm} bpm`}</dd></div>
        </dl>
        {c.points.length > 2 && <div className="mt-4 border-t border-line pt-3"><SignalChart from={c.end} to={to + (to - c.end) * 0.03} points={curve} scale={fitScale(curve)} steps={zoneSteps(zoneBounds(profile))} color="var(--color-curve)" label="Puls nach dem Ende der Aktivität" format={(v) => `${num(v)} bpm`} idle={`Die ersten ${Math.round((to - c.end) / 60)} Minuten nach dem ${c.pedal ? "letzten Tritt" : "Ende"}`}
          edges={[{ time: c.end, text: c.pedal ? "Letzter Tritt" : "Ende" }, { time: to, text: `${Math.round((to - c.end) / 60)} min` }]} /></div>}
      </div>
      <p className="mt-2 text-sm text-soft">Je mehr Schläge, desto besser. Wer nach dem Ende weitergeht oder steht, dessen Puls fällt langsamer. Zur Hälfte erholt heißt: halber Weg vom Puls am Ende zu deinem Ruhepuls, gesucht in den ersten zehn Minuten.{c.rough && " Hier gab es nur Minutenwerte, der Abfall ist daraus geschätzt."}</p>
    </Section>
  );
}

const SportButton = ({ id, begin }: { id: string; begin: (sport: string) => void }) => <button type="button" className="flex min-h-16 items-center gap-3 rounded-2xl bg-panel px-4 text-left font-medium active:bg-raised" onClick={() => begin(id)}><SportIcon sport={id} className="size-6 shrink-0 text-strain" /><span className="min-w-0 hyphens-auto">{sportOf(id).name}</span></button>;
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

/** Pulskurve einer Aktivität mit etwas Puls davor und danach. */
export function usePulse({ workout: w, stats: s }: Day["workouts"][number], minutes: Minutes) {
  const curve = useMemo(() => pulseCurve(w, s.hr), [w, s]), pad = Math.max(120, (w.end - w.start) * 0.04);
  // Etwas Puls davor und danach, blass neben den gestrichelten Linien.
  const pulse = useMemo<Signal>(() => { const late = (w.after ?? []).filter(([t]) => t > w.end && t <= w.end + pad); return [...minutes.pulse(w.start - pad, w.start - 60), ...curve.values.flatMap((v, i): Signal => (v === null ? [] : [[w.start + i * curve.step, v]])), ...(late.length ? late : minutes.pulse(w.end, w.end + pad))]; }, [w, curve, minutes, pad]);
  return { curve, pulse, scale: fitScale(pulse), pad };
}

const ROW = "relative flex min-h-15 w-full items-center gap-3 border-t border-line text-left first:border-t-0";
/** Alles, was sich mit einer Aktivität machen lässt, hinter den drei Punkten. */
function Manage({ item: { workout: w, stats: s }, change, remove, told, edit }: { item: Day["workouts"][number]; change: (w: Workout) => Promise<void>; remove: () => Promise<void>; told: (text: string) => void; /** Nur bei nachgetragenen Aktivitäten. */ edit?: () => void }) {
  const [error, setError] = useState(""), [adding, setAdding] = useState(false), sport = sportOf(w.sport);
  const attempt = (job: Promise<void>, text: string) => { setError(""); job.catch(() => setError(`${text} Versuche es gleich noch einmal.`)); };
  const share = async () => { if (await handOver(new File([writeFit(w, s)], fitName(nameOf(w), w.start), { type: "application/vnd.ant.fit" }))) told("FIT-Datei exportiert"); };
  return (
    <div>
      <button type="button" className={ROW} onClick={() => attempt(share(), "Die Datei ließ sich nicht exportieren.")}><Share className="size-5 shrink-0 text-soft" aria-hidden /><span className="flex-1">Als FIT-Datei exportieren<span className="block text-sm text-soft">{s.source === null ? "Mit Zeiten, ohne Puls" : w.track.length > 1 ? "Mit Puls und Strecke" : s.ride ? "Mit Puls und Leistung" : "Mit Puls"}, zum Beispiel für Strava</span></span></button>
      <label className={`${ROW} focus-within:outline-2`}><Activity className="size-5 shrink-0 text-soft" aria-hidden /><span className="flex-1">Sportart ändern</span><span className="text-soft" aria-hidden>{nameOf(w)}</span><ChevronRight className="size-5 shrink-0 text-soft" aria-hidden />
        {/* Die ganze Zeile öffnet die Auswahl des iPhones. */}
        <select className="absolute inset-0 w-full cursor-pointer appearance-none text-base opacity-0" value={w.name ? "" : w.sport} onChange={(e) => attempt(change({ ...w, sport: e.target.value, name: undefined }).then(() => told("Sportart geändert")), "Die Sportart ließ sich nicht speichern.")}>
          {w.name && <option value="" disabled>{w.name}</option>}
          {SPORTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      {edit && <button type="button" className={ROW} onClick={edit}><Pencil className="size-5 shrink-0 text-soft" aria-hidden /><span className="flex-1">Beginn oder Dauer ändern</span><ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></button>}
      {w.fit ? <Ask icon={<FileX className="size-5 shrink-0 text-soft" aria-hidden />} label="FIT-Datei entfernen" question={w.fit.before.hr ? "Alles aus der Datei wieder entfernen? Auch der Puls kam daher, die Belastung wird dann neu berechnet." : "Strecke, Karte und Leistung aus der Datei wieder entfernen? Puls und Belastung bleiben."} yes="Entfernen" run={() => attempt(change(removeFit(w)).then(() => told("FIT-Datei entfernt")), "Die Datei ließ sich nicht entfernen.")} />
        : (sport.gps || sport.speed) && (adding ? <div className="border-t border-line pt-4 pb-4"><FitImport workout={w} change={(x) => change(x).then(() => told("FIT-Datei übernommen"))} /></div>
          : <button type="button" className={ROW} onClick={() => setAdding(true)}><FileUp className="size-5 shrink-0 text-soft" aria-hidden /><span className="flex-1">FIT-Datei vom Radcomputer hinzufügen</span><ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></button>)}
      <Ask icon={<Trash2 className="size-5 shrink-0" aria-hidden />} danger label="Aktivität löschen" question="Diese Aktivität endgültig löschen?" yes="Löschen" run={() => attempt(remove(), "Die Aktivität ließ sich nicht löschen.")} />
      {error && <p role="alert" className="mt-3 text-bad">{error}</p>}
    </div>
  );
}
const Ask = ({ icon, danger, label, ...rest }: { icon: ReactNode; danger?: boolean; label: string; question: string; yes: string; run: () => void }) => <div className={`border-t border-line ${danger ? "text-bad" : ""} [&>[role=group]]:my-3 [&>[role=group]]:text-ink`}><Confirm className="flex min-h-15 w-full items-center gap-3 text-left" label={<>{icon}{label}</>} {...rest} /></div>;

export function Detail({ small, reading, item, days, minutes, profile: now, menu, closeMenu, remove, change }: { /** Das Fenster hinter den drei Punkten ist offen. */ menu: boolean; closeMenu: () => void; /** Kurz und locker, zählt nicht als Training. */ small: boolean; minutes: Minutes; /** Einordnung durch die KI. */ reading: ReactNode; item: Day["workouts"][number]; days: Map<DayKey, Day>; profile: Profile; /** Beides fehlt bei erfundenen Aktivitäten. */ remove?: () => Promise<void>; change?: (w: Workout) => Promise<void> }) {
  const profile = profileAt(now, dayKey(item.workout.start));
  const { workout: w, stats: s } = item, sport = sportOf(w.sport), added = w.id.startsWith("m-"), [editing, setEditing] = useState(false), [note, setNote] = useState(""), [failed, setFailed] = useState(false), title = useRef<HTMLHeadingElement>(null), [zone, setZone] = useState<number | null>(null);
  /** Oben steht jetzt anderes, darum führt der Fokus dorthin. */
  const told = (text: string) => { closeMenu(); feel("erfolg"); setNote(text); scrollTo({ top: 0 }); title.current?.focus({ preventScroll: true }); };
  const { curve, pulse, scale, pad } = usePulse(item, minutes), bounds = zoneBounds(profile);
  // Auf der Rolle nennt der Radcomputer nur gespielte Höhenmeter.
  const track = useMemo(() => legs(w.track, w.fit?.pauses ?? w.pauses), [w]), up = !sport.gps || w.track.length < 2 ? null : w.fit ? w.fit.ascent : climb(w.track), parts = sport.speed === "pace" ? splits(w.track, w.fit?.pauses ?? w.pauses) : [];
  const fastest = Math.min(...parts.filter((p) => p.meters === 1000).map((p) => p.seconds)), slowest = Math.max(...parts.map((p) => p.seconds / p.meters));
  /** Frühere Aktivitäten derselben Sportart. */
  const same = [...days.values()].flatMap((d) => d.workouts.filter((x) => x.workout.start < w.start && nameOf(x.workout) === nameOf(w) && x.stats.source !== null)).slice(-30), usual = average(same.map((x) => x.stats.strain)), steps = stepsIn(w, minutes), usualSteps = steps ? average(same.map((x) => stepsIn(x.workout, minutes) || null)) : null;
  const facts: [string, string, string?][] = [["Dauer", ...(/^(.*) (min|h)$/.exec(span(s.active / 60))!.slice(1) as [string, string])]];
  if (w.fit) facts.push(["Fahrzeit", timer(Math.round(w.fit.active)), w.fit.active >= 3600 ? "h" : "min"]);
  if (w.distance) facts.push(["Strecke", km(w.distance), "km"]);
  if (w.distance && sport.speed) facts.push([sport.speed === "pace" ? "Tempo" : "Schnitt", speed(w.distance, s.moving, sport.speed), speedUnit(sport.speed)]);
  facts.push(["Puls im Schnitt", s.average === null ? "–" : String(s.average), "bpm"], ["Höchster Puls", s.peak === null ? "–" : String(s.peak), "bpm"]);
  if (s.ride?.average != null) facts.push(["Leistung im Schnitt", num(s.ride.average), "Watt"], ["Höchste Leistung", num(s.ride.peak!), "Watt"]);
  if (s.ride?.cadence) facts.push(["Trittfrequenz", num(s.ride.cadence), "U/min"]);
  if (s.kcal !== null) facts.push(["Energie", num(s.kcal), "kcal"]);
  if (up !== null && w.distance) facts.push(["Aufstieg", num(up), "m"]);
  if (editing && change) return (
    <>
      <Back onClick={() => setEditing(false)} />
      <h1 className="mt-2 text-3xl font-medium">Aktivität ändern</h1>
      <PastForm first={w} submit={async (next) => { await change({ ...w, ...next, id: w.id, name: next.sport === w.sport ? w.name : undefined }); setEditing(false); }} />
    </>
  );
  return (
    <>
      <h1 ref={title} tabIndex={-1} className="sr-only">{nameOf(w)}, {dayName(dayKey(w.start))}, {clock(w.start)} bis {clock(w.end)}</h1>
      <div className="mt-6 grid grid-cols-2 items-center gap-5 max-[350px]:gap-3">
        <Headline value={s.strain === null ? "–" : num(s.strain, 1)} name="Belastung" color="var(--color-strain)" pill={s.strain !== null && usual !== null && <><Arrow value={s.strain} usual={usual} good={0} least={0.1} /><span className="sr-only">im Schnitt </span>{num(usual, 1)}</>} />
        {steps ? <Headline value={num(steps)} name="Schritte" pill={usualSteps !== null && <><Arrow value={steps} usual={usualSteps} good={0} least={50} /><span className="sr-only">im Schnitt </span>{num(usualSteps)}</>} /> : <Split stats={s} />}
      </div>
      <p role="status" className={note ? "mt-3 rounded-xl bg-panel px-4 py-3" : "sr-only"}>{note}</p>
      {small && <section className="mt-4 rounded-2xl bg-panel p-4" aria-label="Kurze Bewegung">
        <p>Kurz und locker, darum zählt das nicht als Training. In der Belastung des Tages ist es enthalten.</p>
        {change && <button type="button" className={`${secondary} mt-3 w-full`} onClick={() => { setFailed(false); change(w).then(() => told("Zählt jetzt als Training"), () => setFailed(true)); }}>Als Training behalten</button>}
        {failed && <p role="alert" className="mt-2 text-bad">Das Speichern hat nicht geklappt. Versuche es gleich noch einmal.</p>}
      </section>}
      <dl className="mt-6 grid grid-cols-2 gap-x-6 rounded-2xl bg-panel px-4 pb-1">
        {facts.map(([k, v, unit], i) => <div key={k} className={`py-3 ${i > 1 ? "border-t border-line" : ""}`}><dt className="text-sm text-soft caps">{k}</dt><dd className="figure mt-0.5 text-xl leading-tight">{v}{unit && v !== "–" && <span className="ml-1 text-sm font-medium text-soft">{unit}</span>}</dd></div>)}
      </dl>
      {(w.strap || w.fit) && <p className="mt-2 px-1 text-sm text-soft">{[w.strap && "Vom Strap aufgezeichnet", w.fit && "Mit FIT-Datei vom Radcomputer"].filter(Boolean).join(", ")}</p>}
      <section className="mt-7"><h2 className="sr-only">Pulsverlauf</h2>
        {s.source === null ? <Empty>Für diese Zeit liegt kein Puls vor. Rufst du den Strap innerhalb von etwa 43 Stunden ab, wird er ergänzt.</Empty> : (
          <>
            <SignalChart key={w.id} from={w.start - pad} to={w.end + pad} points={pulse} scale={scale} steps={zoneSteps(bounds)} color="var(--color-curve)" label="Puls während der Aktivität" format={(v) => `${num(v)} bpm`} solid={[w.start, w.end]} edges={[{ time: w.start, text: clock(w.start) }, { time: w.end, text: clock(w.end) }]}
              chosen={zone === null ? undefined : { color: zone ? `var(--color-zone${zone})` : "var(--color-ink)", match: (t, v) => t >= w.start && t <= w.end && zoneOf(v, bounds) === zone }}
              idle={s.source === "live" ? `Puls, alle ${curve.step} Sekunden ein Punkt, ${w.fit?.before.hr ? "vom Radcomputer" : w.strap ? "vom Strap jede Sekunde gemessen" : "live mitgeschrieben"}` : "Puls aus den Minutenwerten des Straps ergänzt"} />
            <div className="mt-5"><Zones name={nameOf(w)} zones={s.zones} usual={same.map((x) => x.stats.zones)} profile={profile} active={s.active / 60} chosen={zone} choose={setZone} /></div>
            <p className="mt-3 text-sm text-soft">Tippe auf eine Zone, um sie in der Kurve zu sehen.{s.zonesFromStrap && " Zeiten vom Strap gezählt."}</p>
          </>
        )}
      </section>
      <Intensity stats={s} profile={profile} muscles={w.sport === "strength" || w.sport === "climb"} shares={!steps} />
      {s.ride?.average != null && (
        <Section title="Leistung">
          <LineChart label="Leistung während der Fahrt" points={s.ride.watts.map((y, i) => ({ y, label: `nach ${i} min` }))} color="var(--color-curve)" low={0} usual={s.ride.average} format={(v) => `${num(v)} Watt`} idle={`Im Schnitt ${num(s.ride.average)} Watt`}
            ticks={[0, 0.5, 1].map((p) => { const at = Math.round(p * (s.ride!.watts.length - 1)); return { at, text: `${at} min` }; })} />
        </Section>
      )}
      {s.cooldown && <CooldownSection cooldown={s.cooldown} earlier={same.flatMap((x) => x.stats.cooldown?.drop[0] ?? [])} profile={profile} />}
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
      {track.length > 0 && <section className="mt-9 rounded-2xl bg-panel p-4"><h2 className="text-sm caps">Strecke</h2>
        <TrackMap legs={track} />
        <dl className="mt-4 flex justify-between gap-3 text-center">{facts.filter(([k]) => ["Strecke", "Tempo", "Schnitt", "Aufstieg"].includes(k)).map(([k, v, unit]) => <div key={k} className="flex-1"><dd className="figure text-xl">{v}<span className="ml-1 text-sm font-medium text-soft">{unit}</span></dd><dt className="text-sm text-soft caps">{k}</dt></div>)}</dl>
      </section>}
      {menu && change && remove && <Drawer title="Aktivität" close={closeMenu}><Manage item={item} change={change} remove={remove} told={told} edit={added ? () => { closeMenu(); setEditing(true); } : undefined} /></Drawer>}
    </>
  );
}

/** Aktivität ohne Aufzeichnung. Den Puls ergänzen die Minutenwerte des Straps, soweit vorhanden. */
export function AddPast({ recent, save }: { recent: string[]; save: (w: Workout) => Promise<void> }) {
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">Aktivität nachtragen</h1>
      <p className="mt-1 text-soft">Lag der Strap an, kommt der Puls aus seinen Minutenwerten dazu.</p>
      <PastForm sport={recent[0]} submit={(w) => save({ ...w, id: `m-${w.start}-${w.sport}`, pauses: [], hr: [], track: [], distance: null })} />
    </>
  );
}

function PastForm({ first, sport: last = "run", submit }: { first?: Workout; sport?: string; submit: (w: Pick<Workout, "sport" | "start" | "end">) => Promise<void> }) {
  const [sport, setSport] = useState(first?.sport ?? last), [from, setFrom] = useState(() => { const d = new Date(first ? first.start * 1000 : Date.now() - 3600_000); return `${dayKey(d.getTime() / 1000)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }), [min, setMin] = useState(first ? String(Math.round((first.end - first.start) / 60)) : "45");
  const start = new Date(from).getTime() / 1000, length = Number(min.trim().replace(",", ".")), end = start + Math.round(length * 60), error = !Number.isFinite(start) ? "Gib Tag und Uhrzeit an." : !(length >= 1 && length <= 1440) ? "Die Dauer muss zwischen 1 und 1440 Minuten liegen." : end > Date.now() / 1000 ? "Die Aktivität liegt noch in der Zukunft." : "", [shown, setShown] = useState(false), [failed, setFailed] = useState(false);
  const input = "mt-1.5 block min-h-12 w-full min-w-0 appearance-none rounded-xl border border-field bg-ground px-3";
  return (
    <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setFailed(false); if (error) setShown(true); else submit({ sport, start, end }).catch(() => setFailed(true)); }}>
      <label className="block">Sportart<select className={input} value={sport} onChange={(e) => setSport(e.target.value)}>{SPORTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="block">Beginn<input type="datetime-local" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="block">Dauer in Minuten<input inputMode="decimal" className={input} value={min} onChange={(e) => setMin(e.target.value)} /></label>
      {shown && error && <p role="alert" className="text-bad">{error}</p>}
      {failed && <p role="alert" className="text-bad">Das Speichern hat nicht geklappt. Versuche es gleich noch einmal.</p>}
      <button type="submit" className={`${primary} w-full`}>Speichern</button>
    </form>
  );
}
