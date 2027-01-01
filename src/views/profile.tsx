import { vo2Known } from "../lib/age";
import { vo2From } from "../lib/vo2max";
import { BedDouble, Camera, CalendarCheck, ChevronRight, Flame, Footprints, Gauge, HeartPulse, Heart, Mountain, MoonStar, NotebookPen, Pencil, Repeat, Route, Settings, Shapes, Sunrise, Timer, Trophy, UserRound, Zap, type LucideIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { itemsOf } from "../lib/activities";
import { goalsOf, topsOf, type Goal, type GoalKind, type Top, type TopKind } from "../lib/badges";
import { dayName, dateShort, fine, num, span, speed, speedUnit } from "../lib/format";
import { maxHr, median, zoneRange, type Day } from "../lib/metrics";
import { shiftDay, type DayKey, type Journal, type Profile, type Weights } from "../lib/model";
import { dropPhoto, takePhoto, usePhoto } from "../lib/photo";
import { recordsOf, topStrain, type Best, type RecordKind, type SportRecords } from "../lib/records";
import { sportOf } from "../lib/sports";
import { latestWeight } from "../lib/weight";
import { Drawer } from "../ui/drawer";
import { Empty, primary, quiet, Ring, Section, SportIcon } from "../ui/parts";

/** Das Bild im Kreis, sonst ein Umriss. */
export function Avatar({ className, icon }: { className: string; icon: string }) {
  const photo = usePhoto();
  return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-raised ${className}`}>{photo ? <img src={photo} alt="" className="size-full object-cover" /> : <UserRound className={icon} aria-hidden />}</span>;
}

/** Hell, Ton und Tiefe des Metalls je Sportart. */
const METAL: Record<string, [string, string, string]> = { run: ["#b8ffd9", "#1fe08f", "#0a5f44"], walk: ["#d3ebfa", "#6fb2e2", "#24526f"], bike: ["#ffe2b0", "#ffab3d", "#80480c"], spin: ["#ffe2b0", "#ffab3d", "#80480c"], hike: ["#f0d9ff", "#c08bff", "#56308a"], climb: ["#ffd9ff", "#fa95fa", "#7c357c"], strength: ["#ffd3cd", "#ff8478", "#81332b"] };
const PLAIN: [string, string, string] = ["#f1f5f7", "#b5bfc4", "#4d585e"];
const round = (r: (w: number) => number) => `M${Array.from({ length: 180 }, (_, k) => { const w = (k / 180) * Math.PI * 2, d = r(w); return `${(50 + d * Math.sin(w)).toFixed(1)} ${(50 - d * Math.cos(w)).toFixed(1)}`; }).join("L")}Z`;
/** Regelmäßiges Vieleck mit weichen Ecken. */
const corners = (n: number, size: number, turn = 0) => round((w) => { const a = (((w + turn) % ((2 * Math.PI) / n)) + (2 * Math.PI) / n) % ((2 * Math.PI) / n) - Math.PI / n; return Math.min(size, (size * 0.955 * Math.cos(Math.PI / n)) / Math.cos(a)); });
/** Jede Art von Bestwert hat ihre eigene Form, die Farbe gehört der Sportart. */
const SHAPES: Record<RecordKind, { path: string; icon: LucideIcon; name: string }> = {
  tempo: { path: corners(6, 47), icon: Gauge, name: "Schnellster Kilometer" },
  strecke: { path: round((w) => 44 + 1.8 * Math.cos(16 * w)), icon: Route, name: "Längste Strecke" },
  aufstieg: { path: corners(5, 48.5), icon: Mountain, name: "Meiste Höhenmeter" },
  dauer: { path: corners(8, 46, Math.PI / 8), icon: Timer, name: "Längste Dauer" },
  belastung: { path: round((w) => 42.5 + 3.2 * Math.cos(8 * w)), icon: Flame, name: "Höchste Belastung" },
};

function Medal({ path, icon: Icon, metal: [light, tone, deep] }: { path: string; icon: LucideIcon; metal: [string, string, string] }) {
  const id = useId(), inner = "translate(50 50) scale(.8) translate(-50 -50)";
  return (
    <svg viewBox="0 0 100 100" className="block aspect-square w-full max-w-22" aria-hidden>
      <defs>
        <linearGradient id={`${id}a`} x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stopColor={light} /><stop offset="0.45" stopColor={tone} /><stop offset="0.7" stopColor={deep} /><stop offset="1" stopColor={tone} /></linearGradient>
        <linearGradient id={`${id}b`} x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stopColor={deep} /><stop offset="1" stopColor={tone} stopOpacity={0.75} /></linearGradient>
      </defs>
      <path d={path} fill={`url(#${id}a)`} />
      <path d={path} transform={inner} fill="#0d1215" /><path d={path} transform={inner} fill={`url(#${id}b)`} stroke={light} strokeOpacity={0.45} strokeWidth={1.2} />
      <Icon x={30} y={30} width={40} height={40} color="#fff" strokeWidth={1.7} />
    </svg>
  );
}

/** Wert und Einheit eines Bestwerts, dazu der ganze Text zum Vorlesen. */
function shown(b: Best, sport: string): [value: string, unit: string] {
  const kind = sportOf(sport).speed ?? "pace";
  if (b.kind === "tempo") return [speed(1000, b.value, kind), speedUnit(kind)];
  if (b.kind === "strecke") return [num(b.value / 1000, b.value < 100_000 ? 1 : 0), "km"];
  if (b.kind === "aufstieg") return [num(b.value), "m"];
  if (b.kind === "belastung") return [num(b.value, 1), "von 21"];
  return b.value < 3600 ? [String(Math.round(b.value / 60)), "min"] : [span(b.value / 60).replace(" h", ""), "h"];
}
const dated = (key: DayKey, today: DayKey) => (key.slice(0, 4) === today.slice(0, 4) ? dateShort(key) : `${dateShort(key)}${key.slice(2, 4)}`);

function Badges({ list, today, go }: { list: SportRecords; today: DayKey; go: (to: string) => void }) {
  const sport = sportOf(list.sport);
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <div className="flex items-center gap-2.5"><SportIcon sport={list.sport} className="size-5 shrink-0" /><h3 className="flex-1 text-sm caps">{sport.name}</h3><p className="text-sm text-soft tabular-nums">{list.count === 1 ? "1 Mal" : `${num(list.count)} Mal`}{list.meters >= 1000 && `, ${num(list.meters / 1000)} km`}</p></div>
      <ul className="-mx-1.5 mt-4 grid grid-cols-4">
        {list.best.map((b) => { const [value, unit] = shown(b, list.sport); return (
          <li key={b.kind}><button type="button" className="flex size-full flex-col items-center px-1 text-center active:opacity-80" onClick={() => go(`training/${b.id}`)} aria-label={`${SHAPES[b.kind].name} ${value} ${unit}, ${dayName(b.day)}`}>
            <Medal path={SHAPES[b.kind].path} icon={SHAPES[b.kind].icon} metal={METAL[list.sport] ?? PLAIN} />
            <span className="figure mt-2.5 text-xl leading-none max-[350px]:text-base">{value}</span><span className="mt-0.5 text-sm text-soft">{unit}</span>
            <span className="mt-1.5 text-sm leading-tight text-pretty hyphens-auto">{SHAPES[b.kind].name}</span><span className="mt-auto pt-1 text-sm text-soft tabular-nums">{dated(b.day, today)}</span>
          </button></li>); })}
      </ul>
    </section>
  );
}

const GREEN = METAL.run, BLUE = METAL.walk, AMBER = METAL.bike, RED = METAL.strength, VIOLET = METAL.hike;
const BRONZE: [string, string, string] = ["#ffdcc0", "#d08a55", "#63381a"], GOLD: [string, string, string] = ["#fff1b5", "#efbf35", "#77560a"], DULL: [string, string, string] = ["#77838a", "#475258", "#252e33"];
const TOP: Record<TopKind, { name: string; icon: LucideIcon; metal: [string, string, string]; path: string; show: (v: number) => [string, string]; /** Dorthin führt der Tag. */ page: string }> = {
  erholung: { name: "Beste Erholung", icon: HeartPulse, metal: GREEN, path: SHAPES.strecke.path, show: (v) => [num(v), "%"], page: "erholung" },
  schlafwert: { name: "Bester Schlaf", icon: MoonStar, metal: BLUE, path: SHAPES.dauer.path, show: (v) => [num(v), "%"], page: "schlaf" },
  hrv: { name: "Höchste HRV", icon: Zap, metal: VIOLET, path: SHAPES.tempo.path, show: (v) => [fine(v), "ms"], page: "erholung" },
  ruhepuls: { name: "Tiefster Ruhepuls", icon: Heart, metal: RED, path: SHAPES.belastung.path, show: (v) => [fine(v), "bpm"], page: "erholung" },
  schritte: { name: "Meiste Schritte", icon: Footprints, metal: BLUE, path: SHAPES.aufstieg.path, show: (v) => [num(v), "Schritte"], page: "belastung" },
  kalorien: { name: "Höchster Verbrauch", icon: Flame, metal: AMBER, path: SHAPES.belastung.path, show: (v) => [num(v), "kcal"], page: "belastung" },
};
function Tops({ list, today, open }: { list: Top[]; today: DayKey; open: (day: DayKey, page: string) => void }) {
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4">
      <div className="flex items-center gap-2.5"><Trophy className="size-5 shrink-0" aria-hidden /><h3 className="flex-1 text-sm caps">Beste Tage</h3></div>
      <ul className="-mx-1.5 mt-4 grid grid-cols-3 gap-y-5">
        {list.map((t) => { const m = TOP[t.kind], [value, unit] = m.show(t.value); return (
          <li key={t.kind}><button type="button" className="flex size-full flex-col items-center px-1 text-center active:opacity-80" onClick={() => open(t.day, m.page)} aria-label={`${m.name} ${value} ${unit}, ${dayName(t.day)}`}>
            <Medal path={m.path} icon={m.icon} metal={m.metal} />
            <span className="figure mt-2.5 text-xl leading-none">{value}</span><span className="mt-0.5 text-sm text-soft">{unit}</span>
            <span className="mt-1.5 text-sm leading-tight text-pretty hyphens-auto">{m.name}</span><span className="mt-auto pt-1 text-sm text-soft tabular-nums">{dated(t.day, today)}</span>
          </button></li>); })}
      </ul>
    </section>
  );
}

/** `what` steht hinter der Zahl, in Einzahl und Mehrzahl. */
const GOALS: Record<GoalKind, { name: string; icon: LucideIcon; path: string; what: [string, string] }> = {
  aktivitaeten: { name: "Aktivitäten", icon: Trophy, path: SHAPES.strecke.path, what: ["Aktivität", "Aktivitäten"] },
  strecke: { name: "Gesamte Strecke", icon: Route, path: SHAPES.strecke.path, what: ["km", "km"] },
  aufstieg: { name: "Alle Höhenmeter", icon: Mountain, path: SHAPES.aufstieg.path, what: ["Höhenmeter", "Höhenmeter"] },
  zeit: { name: "Trainingszeit", icon: Timer, path: SHAPES.dauer.path, what: ["Stunde", "Stunden"] },
  schritte: { name: "10.000 Schritte", icon: Footprints, path: SHAPES.tempo.path, what: ["Tag", "Tage"] },
  bedarf: { name: "Ausgeschlafen", icon: BedDouble, path: SHAPES.dauer.path, what: ["Nacht mit gedecktem Bedarf", "Nächte mit gedecktem Bedarf"] },
  ziel: { name: "Voll erholt", icon: HeartPulse, path: SHAPES.belastung.path, what: ["Tag ab 80 % Erholung", "Tage ab 80 % Erholung"] },
  serie: { name: "Serie", icon: Repeat, path: SHAPES.belastung.path, what: ["Tag in Folge aktiv", "Tage in Folge aktiv"] },
  naechte: { name: "Nachtwache", icon: MoonStar, path: SHAPES.strecke.path, what: ["Nacht mit Strap", "Nächte mit Strap"] },
  frueh: { name: "Frühaufsteher", icon: Sunrise, path: SHAPES.aufstieg.path, what: ["Aktivität vor 8 Uhr", "Aktivitäten vor 8 Uhr"] },
  sportarten: { name: "Vielseitig", icon: Shapes, path: SHAPES.tempo.path, what: ["Sportart", "Sportarten"] },
  tagebuch: { name: "Tagebuch", icon: NotebookPen, path: SHAPES.dauer.path, what: ["Eintrag", "Einträge"] },
};
/** Nach Stufen: erst Bronze, dann Silber, das letzte Drittel Gold. Noch nichts geschafft bleibt dunkel. */
const metalOf = (g: Goal) => (!g.reached ? DULL : g.reached <= g.steps / 3 ? BRONZE : g.reached <= (2 * g.steps) / 3 ? PLAIN : GOLD);
function Goals({ list }: { list: Goal[] }) {
  return (
    <section className="mt-3 rounded-2xl bg-panel px-4 pt-4 pb-1">
      <div className="flex items-center gap-2.5"><CalendarCheck className="size-5 shrink-0" aria-hidden /><h3 className="flex-1 text-sm caps">Meilensteine</h3><p className="text-sm text-soft tabular-nums">{list.reduce((n, g) => n + g.reached, 0)} von {list.reduce((n, g) => n + g.steps, 0)} Stufen</p></div>
      <ul className="mt-2 divide-y divide-line">{list.map((g) => { const m = GOALS[g.kind], from = g.level ?? 0, metal = metalOf(g); return (
        <li key={g.kind} className="flex items-center gap-4 py-3"><span className="w-14 shrink-0"><Medal path={m.path} icon={m.icon} metal={metal} /></span>
          <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-3"><span className="font-medium">{m.name}</span><span className="shrink-0 text-sm text-soft">{g.reached ? `Stufe ${g.reached}` : "Noch offen"}</span></span>
            <span className="block text-sm text-pretty text-soft"><span className="figure text-ink">{num(g.value)}</span> {m.what[g.value === 1 ? 0 : 1]}</span>
            {g.next !== null && <><span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden><span className="block h-full rounded-full" style={{ width: `${Math.max(g.value > from ? 3 : 0, ((g.value - from) / (g.next - from)) * 100)}%`, background: g.reached ? metal[1] : "var(--color-soft)" }} /></span><span className="mt-1 block text-sm text-soft">Noch {num(g.next - g.value)} bis {num(g.next)}</span></>}</span></li>); })}</ul>
    </section>
  );
}

/** Die VO₂max von Hand. Leer heißt: wieder vom Strap oder aus Läufen und Radfahrten. */
function Vo2Drawer({ profile, setProfile, close }: { profile: Profile; setProfile: (p: Profile) => void; close: () => void }) {
  const [text, setText] = useState(profile.vo2max ? num(profile.vo2max, profile.vo2max % 1 ? 1 : 0) : ""), n = Number(text.replace(",", ".")), empty = !text.trim(), bad = !empty && !(n >= 20 && n <= 90);
  return (
    <Drawer title="VO₂max" close={close}>
      <form className="mt-2" onSubmit={(e) => { e.preventDefault(); if (bad) return; setProfile({ ...profile, vo2max: empty ? null : n }); close(); }}>
        <p className="text-soft">Trag den Wert aus Zepp, Bevel oder einem Test ein. Er geht dann allem anderen vor, auch beim Körperalter.</p>
        <label className="mt-4 block"><span className="mb-1.5 block font-medium">Wert in ml/kg/min</span><input inputMode="decimal" className="min-h-12 w-full rounded-lg border border-field bg-ground px-3 text-base" value={text} aria-invalid={bad} onChange={(e) => setText(e.target.value)} />
          <span role={bad ? "alert" : undefined} className={`mt-1 block text-sm ${bad ? "text-bad" : "text-soft"}`}>{bad ? "Erlaubt ist 20 bis 90." : "Leer lassen, dann gilt der Wert vom Strap oder aus deinen Läufen und Radfahrten."}</span></label>
        <button type="submit" className={`${primary} mt-5 w-full`} disabled={bad}>Übernehmen</button>
      </form>
    </Drawer>
  );
}

const SEX = { m: "Männlich", w: "Weiblich" };
export function ProfileView({ days, profile: p, weights, journal, today, demo, go, setProfile, openDay }: { days: Map<DayKey, Day>; profile: Profile; weights: Weights; journal: Journal; today: DayKey; demo: boolean; go: (to: string) => void; setProfile: (p: Profile) => void; /** Zeigt einen Tag, sonst dessen Belastung. */ openDay: (day: DayKey, page?: string) => void }) {
  const photo = usePhoto(), [error, setError] = useState(""), items = useMemo(() => itemsOf(days), [days]), sports = useMemo(() => recordsOf(items), [items]), top = useMemo(() => topStrain(days.values()), [days]), tops = useMemo(() => topsOf(days.values()), [days]), goals = useMemo(() => goalsOf(items, days.values(), journal), [items, days, journal]), [fitness, setFitness] = useState(false);
  const rhr = useMemo(() => { const v = [...days.values()].filter((d) => d.key > shiftDay(today, -30)).flatMap((d) => d.sleep?.rhr ?? []); return v.length ? median(v) : null; }, [days, today]);
  const kg = latestWeight(weights)?.kg ?? p.weight, vo2 = useMemo(() => vo2Known(days, today, p)[0], [days, today, p]), peak = useMemo(() => items.reduce<{ v: number; id: string } | null>((a, i) => (i.stats.peak !== null && (!a || i.stats.peak > a.v) ? { v: i.stats.peak, id: i.workout.id } : a), null), [items]);
  const pick = (file?: File) => { if (!file) return; setError(""); takePhoto(file).catch(() => setError("Dieses Bild ließ sich nicht übernehmen. Versuche ein anderes.")); };
  const person: [string, string, string?][] = [["Alter", p.age === null ? "–" : num(p.age), "Jahre"], ["Geschlecht", p.sex ? SEX[p.sex] : "–"], ["Gewicht", kg ? num(kg, kg % 1 ? 1 : 0) : "–", "kg"]];
  const heart: [string, string, string][] = [["Höchstpuls", num(maxHr(p)), p.maxHr ? "gemessen" : "geschätzt"], ["Ruhepuls", rhr === null ? "–" : num(rhr), "Schnitt 30 Tage"], ["VO₂max", vo2 ? num(vo2.value) : "–", vo2 ? vo2From(vo2) : "ml/kg/min"]];
  return (
    <>
      <h1 className="sr-only">Mein Profil</h1>
      <div className="mt-6 flex items-center gap-5">
        <label className="relative shrink-0 cursor-pointer rounded-full focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-ink active:opacity-80">
          <Avatar className="size-28" icon="size-13 text-soft" /><span className="absolute right-0 bottom-0 grid size-9 place-items-center rounded-full border-3 border-ground bg-ink text-ground"><Camera className="size-4.5" aria-hidden /></span>
          <input type="file" accept="image/*" className="sr-only" aria-label={photo ? "Profilbild ändern" : "Profilbild wählen"} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <dl className="min-w-0 flex-1 divide-y divide-line">{person.map(([k, v, unit]) => <div key={k} className="flex min-h-9 items-center justify-between gap-3"><dt className="text-sm text-soft">{k}</dt><dd className={v === "–" || unit ? "figure text-xl" : "font-medium"}>{v}{unit && v !== "–" && <span className="ml-1 text-sm font-medium text-soft">{unit}</span>}</dd></div>)}</dl>
      </div>
      {error && <p role="alert" className="mt-3 text-bad">{error}</p>}
      <div className="mt-2 flex flex-wrap gap-x-5 text-sm">{photo && <button type="button" className={quiet} onClick={dropPhoto}>Bild entfernen</button>}<button type="button" className={`${quiet} inline-flex items-center gap-1.5`} onClick={() => go("mehr/profil")}><Pencil className="size-3.5" aria-hidden />Angaben ändern</button></div>

      <section className="mt-3 rounded-2xl bg-panel p-4" aria-label="Herzfrequenz">
        <dl className="grid grid-cols-3 text-center">{heart.map(([k, v, note]) => <div key={k}><dt className="text-sm text-soft caps">{k}</dt><dd><span className="figure block text-3xl leading-tight">{v}</span><span className="text-sm text-soft">{note}</span></dd></div>)}</dl>
        <button type="button" className="mt-4 flex min-h-11 w-full items-center justify-between gap-3 border-t border-line pt-3 text-left active:opacity-80" onClick={() => setFitness(true)}><span>{p.vo2max ? "VO₂max ändern" : "VO₂max selbst eintragen"}</span><Pencil className="size-4.5 shrink-0 text-soft" aria-hidden /></button>
        <button type="button" className="mt-3 block w-full border-t border-line pt-4 text-left active:opacity-80" onClick={() => go("mehr/zonen")}>
          <span className="flex items-center justify-between text-sm caps">Pulszonen<ChevronRight className="size-5 text-soft" aria-hidden /></span>
          <span className="mt-3 grid grid-cols-5 gap-1 text-center">{[1, 2, 3, 4, 5].map((z) => { const [a, b] = zoneRange(z, p); return <span key={z}><span className="block h-2 rounded-full" style={{ background: `var(--color-zone${z})` }} /><span className="mt-1.5 block text-sm text-soft">Zone {z}</span><span className="figure block text-sm max-[350px]:text-sm">{a}–{b}</span></span>; })}</span>
        </button>
        {peak && <button type="button" className="mt-4 flex min-h-11 w-full items-center justify-between gap-3 border-t border-line pt-3 text-left active:opacity-80" onClick={() => go(`training/${peak.id}`)}><span>Höchster Puls in einer Aktivität</span><span className="figure shrink-0 text-xl">{peak.v}<span className="ml-1 text-sm font-medium text-soft">bpm</span></span></button>}
      </section>

      <Section title="Abzeichen">
        {top && <button type="button" className="flex w-full items-center gap-5 rounded-2xl bg-panel p-4 text-left active:opacity-80" onClick={() => openDay(top.day)}>
          <span className="shrink-0"><Ring share={top.value / 21} color="var(--color-strain)" size={124} width={11} label={`Höchste Belastung ${num(top.value, 1)} von 21`}><span className="figure text-3xl leading-none">{num(top.value, 1)}</span><span className="mt-1 text-sm text-soft">von 21</span></Ring></span>
          <span className="min-w-0 flex-1"><span className="block text-sm caps">Höchste Belastung</span><span className="block text-sm text-soft">{dayName(top.day)}</span>
            <span className="mt-2.5 block"><span className="figure text-3xl leading-none">{top.times}×</span> <span className="text-soft">{top.level}{top.level < 21 && " oder mehr"} erreicht, in {num(top.of)} Tagen</span></span></span>
        </button>}
        {tops.length > 0 && <Tops list={tops} today={today} open={openDay} />}
        <Goals list={goals} />
        {sports.map((s) => <Badges key={s.sport} list={s} today={today} go={go} />)}
        {!sports.length && <div className="mt-3"><Empty>Deine ersten Abzeichen kommen mit der ersten Aktivität: schnellster Kilometer, längste Strecke, meiste Höhenmeter und längste Dauer.</Empty></div>}
        {sports.length > 0 && <p className="mt-3 text-sm text-soft">Der schnellste Kilometer zählt überall auf der Strecke, nicht nur ab dem Start. Ohne GPS gilt der Schnitt der ganzen Aktivität.{demo && " Das sind Beispieldaten."}</p>}
      </Section>
      <button type="button" className="mt-9 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-panel px-4 text-left active:opacity-80" onClick={() => go("mehr")}><Settings className="size-5 text-soft" aria-hidden /><span className="flex-1">Einstellungen</span><ChevronRight className="size-5 text-soft" aria-hidden /></button>
      {fitness && <Vo2Drawer profile={p} setProfile={setProfile} close={() => setFitness(false)} />}
    </>
  );
}
