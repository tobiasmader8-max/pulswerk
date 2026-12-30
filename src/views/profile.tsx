import { vo2Known } from "../lib/age";
import { vo2From } from "../lib/vo2max";
import { Camera, ChevronRight, Flame, Gauge, Mountain, Pencil, Route, Settings, Timer, UserRound, type LucideIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { itemsOf } from "../lib/activities";
import { dayName, dateShort, num, span, speed, speedUnit } from "../lib/format";
import { maxHr, median, zoneRange, type Day } from "../lib/metrics";
import { shiftDay, type DayKey, type Profile, type Weights } from "../lib/model";
import { dropPhoto, takePhoto, usePhoto } from "../lib/photo";
import { recordsOf, topStrain, type Best, type RecordKind, type SportRecords } from "../lib/records";
import { sportOf } from "../lib/sports";
import { latestWeight } from "../lib/weight";
import { Empty, quiet, Ring, Section, SportIcon } from "../ui/parts";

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

function Medal({ kind, sport }: { kind: RecordKind; sport: string }) {
  const id = useId(), [light, tone, deep] = METAL[sport] ?? PLAIN, { path, icon: Icon } = SHAPES[kind], inner = "translate(50 50) scale(.8) translate(-50 -50)";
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
            <Medal kind={b.kind} sport={list.sport} />
            <span className="figure mt-2.5 text-xl leading-none max-[350px]:text-base">{value}</span><span className="mt-0.5 text-sm text-soft">{unit}</span>
            <span className="mt-1.5 text-sm leading-tight text-pretty hyphens-auto">{SHAPES[b.kind].name}</span><span className="mt-auto pt-1 text-sm text-soft tabular-nums">{dated(b.day, today)}</span>
          </button></li>); })}
      </ul>
    </section>
  );
}

const SEX = { m: "Männlich", w: "Weiblich" };
export function ProfileView({ days, profile: p, weights, today, demo, go, openDay }: { days: Map<DayKey, Day>; profile: Profile; weights: Weights; today: DayKey; demo: boolean; go: (to: string) => void; /** Zeigt die Belastung eines Tages. */ openDay: (day: DayKey) => void }) {
  const photo = usePhoto(), [error, setError] = useState(""), items = useMemo(() => itemsOf(days), [days]), sports = useMemo(() => recordsOf(items), [items]), top = useMemo(() => topStrain(days.values()), [days]);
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
        <button type="button" className="mt-4 block w-full border-t border-line pt-4 text-left active:opacity-80" onClick={() => go("mehr/zonen")}>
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
        {sports.map((s) => <Badges key={s.sport} list={s} today={today} go={go} />)}
        {!sports.length && <div className="mt-3"><Empty>Deine ersten Abzeichen kommen mit der ersten Aktivität: schnellster Kilometer, längste Strecke, meiste Höhenmeter und längste Dauer.</Empty></div>}
        {sports.length > 0 && <p className="mt-3 text-sm text-soft">Der schnellste Kilometer zählt überall auf der Strecke, nicht nur ab dem Start. Ohne GPS gilt der Schnitt der ganzen Aktivität.{demo && " Das sind Beispieldaten."}</p>}
      </Section>
      <button type="button" className="mt-9 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-panel px-4 text-left active:opacity-80" onClick={() => go("mehr")}><Settings className="size-5 text-soft" aria-hidden /><span className="flex-1">Einstellungen</span><ChevronRight className="size-5 text-soft" aria-hidden /></button>
    </>
  );
}
