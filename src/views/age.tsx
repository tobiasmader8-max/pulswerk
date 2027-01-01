import { ChevronDown, MoveRight, Scale } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { vo2From, type Vo2 } from "../lib/vo2max";
import { AGE_NIGHTS, goal, limits, yearsOf, type AgeFactor, type AgeId, type BodyAge, vo2Known, weekAge } from "../lib/age";
import { dateShort, fine, num, span } from "../lib/format";
import type { Day } from "../lib/metrics";
import { shiftDay, type DayKey, type Profile, type Weights } from "../lib/model";
import { latestWeight, weightTrend } from "../lib/weight";
import { Card, Insight, primary, Section, Stat } from "../ui/parts";
import { AgeChart, ageSeries, factor } from "./agetrend";
import { WayIcon } from "./weight";

type Mood = "jung" | "alt" | "leer";
const TONES: Record<Mood, [string, string, string]> = { jung: ["#1fe08f", "#12b5a6", "#c9ff7a"], alt: ["#ff8a3d", "#ff4d5e", "#ffd45c"], leer: ["#7f8c93", "#55626a", "#b5bfc4"] };
const moodOf = (a: BodyAge): Mood => (a.delta === null ? "leer" : a.delta <= 0 ? "jung" : "alt");

/** Der Rand der Kugel: ein Kreis mit wenigen sanften Wellen. */
const EDGE = `M${Array.from({ length: 120 }, (_, k) => { const w = (k / 120) * Math.PI * 2, r = 84 + 3.5 * Math.sin(3 * w + 0.6) + 2.5 * Math.cos(2 * w); return `${(100 + r * Math.cos(w)).toFixed(1)} ${(100 + r * Math.sin(w)).toFixed(1)}`; }).join("L")}Z`;
/** Punkte in zwei Lagen, zum Rand hin dichter. Immer dieselben, damit nichts springt. */
const DOTS = [70, 60].map((count, n) => Array.from({ length: count }, (_, i) => { const a = Math.sin((i + 1) * 127.1 + n * 31.7) * 43758.5453, b = Math.sin((i + 1) * 311.7 + n * 17.3) * 24634.6345, u = a - Math.floor(a), v = b - Math.floor(b), d = 54 + 23 * Math.sqrt(v); return { x: 100 + d * Math.cos(u * 6.2832), y: 100 + d * Math.sin(u * 6.2832), r: 0.35 + ((u * 7) % 1) ** 3 * 1.5, o: 0.35 + ((v * 5) % 1) * 0.65 }; }));

function Orb({ mood, className }: { mood: Mood; className: string }) {
  const id = useId(), [a, b, c] = TONES[mood];
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden>
      <defs>
        <radialGradient id={`${id}g`}><stop offset="0.7" stopColor={a} stopOpacity={0.22} /><stop offset="1" stopColor={a} stopOpacity={0} /></radialGradient>
        <radialGradient id={`${id}f`} gradientUnits="userSpaceOnUse" cx="100" cy="106" r="92"><stop offset="0.42" stopColor="#05090a" /><stop offset="0.68" stopColor={a} stopOpacity={0.28} /><stop offset="1" stopColor={a} stopOpacity={0.85} /></radialGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c} /><stop offset="0.5" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
      </defs>
      <circle cx="100" cy="100" r="100" fill={`url(#${id}g)`} />
      <g className="orb"><path d={EDGE} fill="#05090a" /><path d={EDGE} fill={`url(#${id}f)`} stroke={`url(#${id}l)`} strokeWidth={1.2} /></g>
      {DOTS.map((list, n) => <g key={n} className={n ? "orb-back" : "orb"} fill={n ? c : a}>{list.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={p.r} opacity={p.o} />)}</g>)}
    </svg>
  );
}

const difference = (d: number) => (Math.abs(d) < 0.05 ? "So alt wie du bist" : `${num(Math.abs(d), 1)} Jahre ${d < 0 ? "jünger" : "älter"}`);
const paceText = (p: number) => (p < 0 ? "Dein Körperalter sinkt gerade" : p < 0.9 ? "Du alterst langsamer als die Zeit" : p <= 1.1 ? "Du alterst im Takt der Zeit" : "Du alterst schneller als die Zeit");

const TICKS = 80, spot = (p: number) => ((Math.max(-1, Math.min(3, p)) + 1) / 4) * 100;
/** Skala des Alterungsfaktors von −1 bis 3. Hell ist die Strecke bis 1, dem Takt der Zeit. */
function Pace({ pace, before }: { pace: number | null; /** Vor einer Woche. */ before: number | null }) {
  const at = pace === null ? null : spot(pace), way = pace === null || before === null ? null : Math.abs(pace - before) < 0.05 ? 0 : pace < before ? -1 : 1;
  return (
    <section className="mt-6 rounded-2xl bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm caps">Alterungsfaktor</h2>{way !== null && <span className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium ${way < 0 ? "bg-gut/20 text-gut" : way ? "bg-warm/20 text-warm" : "bg-raised"}`}>{way !== 0 && <span className="text-[0.65em]" aria-hidden>{way < 0 ? "▼" : "▲"}</span>}{way < 0 ? "langsamer als Vorwoche" : way ? "schneller als Vorwoche" : "wie in der Vorwoche"}</span>}</div>
      <div className="relative mt-4 h-9 text-sm text-soft"><span className={`absolute bottom-0 left-0 ${at !== null && at < 30 ? "invisible" : ""}`}>Langsam</span><span className={`absolute right-0 bottom-0 ${at !== null && at > 72 ? "invisible" : ""}`}>Schnell</span>
        <p className="figure absolute bottom-0 -translate-x-1/2 text-3xl leading-none text-ink" style={{ left: `clamp(1.75rem, ${at ?? 50}%, 100% - 1.75rem)` }}>{pace === null ? "–" : factor(pace)}</p></div>
      <svg className="mt-3 h-9 w-full overflow-visible" aria-hidden>
        {Array.from({ length: TICKS + 1 }, (_, i) => { const v = -1 + (i / TICKS) * 4, main = i % 20 === 0, lit = pace !== null && v >= Math.min(pace, 1) - 0.01 && v <= Math.max(pace, 1) + 0.01; return <line key={i} x1={`${(i / TICKS) * 100}%`} x2={`${(i / TICKS) * 100}%`} y1={main ? 4 : 7} y2={main ? 32 : 29} stroke={lit ? "var(--color-ink)" : main ? "var(--color-soft)" : "var(--color-field)"} strokeOpacity={lit ? Math.max(0.35, 1 - (Math.abs(v - pace!) / Math.max(0.5, Math.abs(1 - pace!))) * 0.65) : 1} strokeWidth={1.5} />; })}
        {at !== null && <line x1={`${at}%`} x2={`${at}%`} y1={0} y2={36} stroke="#fff" strokeWidth={3} />}
      </svg>
      <div className="figure relative mt-1 h-5 text-sm text-soft">{[-1, 1, 3].map((v) => <span key={v} className={`absolute ${v === -1 ? "" : v === 3 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${(v + 1) * 25}%` }}>{factor(v)}</span>)}</div>
      <p className="mt-3 text-soft">{pace === null ? "Kommt, sobald außer den letzten 30 Tagen noch zwei Wochen davor mit Schlaf erfasst sind." : `${paceText(pace)}.`}</p>
    </section>
  );
}

const GROUPS: [string, AgeId[]][] = [["Schlaf", ["rhythm", "sleep"]], ["Belastung", ["easy", "hard", "strength", "steps"]], ["Fitness", ["vo2max", "rhr"]]];
const FACTS: Record<AgeId, { name: string; unit: string; format: (v: number) => string; /** Was gezählt wird, sonst der ganze Satz. */ missing: string }> = {
  sleep: { name: "Geschlafene Stunden", unit: "", format: span, missing: "Nächte" },
  rhythm: { name: "Schlafkonstanz", unit: "%", format: (v) => num(v), missing: "Nächte mit Schlafkonstanz" },
  easy: { name: "Pulszonen 1–3 (pro Woche)", unit: "", format: span, missing: "Tage mit Puls" },
  hard: { name: "Pulszonen 4–5 (pro Woche)", unit: "", format: span, missing: "Tage mit Puls" },
  strength: { name: "Krafttraining (pro Woche)", unit: "", format: span, missing: "Tage Aufzeichnung" },
  steps: { name: "Schritte (pro Tag)", unit: "", format: (v) => num(Math.round(v / 10) * 10), missing: "Tage mit Puls" },
  vo2max: { name: "VO₂max", unit: "ml/kg/min", format: (v) => num(v), missing: "Trag im Profil Alter, Geschlecht und Höchstpuls ein" },
  rhr: { name: "Ruhepuls", unit: "bpm", format: fine, missing: "Nächte mit Ruhepuls" },
};

function goalText(id: AgeId, p: Profile) {
  const m = FACTS[id], [a, b] = goal(id, p);
  return `${b !== undefined ? `${m.format(a)} bis ${m.format(b)}` : id === "rhr" ? `bis ${m.format(a)}` : `ab ${m.format(a)}`}${m.unit && ` ${m.unit}`}`;
}

/** Woher der Wert stammt, und was die anderen Wege ergeben. So sieht man, ob sie zusammenpassen. */
const vo2Note = ([first, ...rest]: Vo2[]) => {
  const other = rest.filter((v) => v.source !== "puls" || rest.length === 1);
  return !first ? "" : ` Der Wert stammt ${vo2From(first)}.${other.length ? ` Zum Vergleich: ${other.map((v) => `${num(v.value)} ${vo2From(v)}`).join(", ")}.` : ""}${first.source === "puls" ? " Genauer wird er mit einem gleichmäßigen Lauf mit GPS." : ""}`;
};
/** Anfang und Ende der Skala mit Beschriftung. */
const SCALE: Record<AgeId, [from: number, to: number, first: string, last: string]> = { rhythm: [40, 100, "40 %", "100 %"], sleep: [300, 480, "5 h", "8 h"], easy: [0, 300, "0 h", "5 h"], hard: [0, 60, "0 h", "1 h"], strength: [0, 120, "0 h", "2 h"], steps: [0, 16000, "0", "16.000"], vo2max: [15, 70, "15", "70"], rhr: [40, 80, "40", "80"] };
/** Wohin „Trend ansehen“ führt. */
const TREND: Partial<Record<AgeId, string>> = { rhythm: "wert/konstanz", sleep: "wert/dauer", easy: "wert/zonen13", hard: "wert/zonen45", strength: "wert/kraft", steps: "wert/steps", rhr: "wert/rhr" };
const signed = (y: number) => (Math.abs(y) < 0.05 ? "0,0" : `${y < 0 ? "−" : "+"}${num(Math.abs(y), 1)}`);
const toneOf = (y: number) => (Math.abs(y) < 0.05 ? "var(--color-soft)" : y < 0 ? "var(--color-gut)" : "var(--color-warm)");

/** Was noch fehlt, mit dem Stand bisher. */
function missingText(f: AgeFactor, p: Profile, next: DayKey) {
  const c = f.count, what = FACTS[f.id].missing;
  if (!c) return !p.age || !p.sex ? "Trag im Profil Alter und Geschlecht ein" : "Trag im Profil deine VO₂max oder deinen gemessenen Höchstpuls ein, oder zeichne einen gleichmäßigen Lauf mit GPS auf";
  if (c.have >= c.need) return `Genug ${what.split(" ")[0]} sind da. Der Wert kommt mit der nächsten Berechnung am Montag, ${dateShort(next)}`;
  const left = c.need - c.have, [first, ...rest] = what.split(" ");
  return `Braucht ${c.need} ${what}, bisher ${c.have ? c.have === 1 ? `ist es ${first === "Nächte" ? "eine" : "einer"}` : `sind es ${c.have}` : "gibt es keine"}. ${left === 1 ? `Es fehlt noch ${first === "Nächte" ? "eine Nacht" : "ein Tag"}` : `Es fehlen noch ${left} ${first}`}${rest.includes("Schlafkonstanz") ? ". Gezählt wird ab der vierten Nacht, vorher gibt es nichts zu vergleichen" : ""}${["steps", "easy", "hard"].includes(f.id) ? ". Ein Tag zählt ab zehn Stunden Puls vom Strap, eine Aktivität allein reicht nicht" : ""}`;
}

function Factor({ f, next, profile, vo2, go }: { f: AgeFactor; /** An diesem Montag wird neu gerechnet. */ next: DayKey; profile: Profile; vo2: Vo2[]; go: (to: string) => void }) {
  const [open, setOpen] = useState(false), id = useId(), m = FACTS[f.id], [from, to, first, last] = SCALE[f.id], ready = f.long !== null && f.years !== null, at = (v: number) => Math.max(1, Math.min(99, ((v - from) / (to - from)) * 100)), room = open || m.unit.length > 3 ? "3.5rem" : "2rem", near = (v: number) => ({ left: `clamp(${room}, ${at(v)}%, 100% - ${room})` });
  // Ohne Alter und Geschlecht gibt es für die VO₂max keinen Vergleich, die Skala bleibt dann grau.
  const cells = Array.from({ length: 10 }, (_, i) => (ready ? yearsOf(f.id, from + ((i + 0.5) / 10) * (to - from), profile) : 0)), best = Math.min(...cells), worst = Math.max(...cells), look = (y: number) => (Math.abs(y) < 0.1 ? { background: "var(--color-soft)" } : { background: y < 0 ? "var(--color-gut)" : "var(--color-warm)", opacity: 0.3 + 0.7 * Math.min(1, (y / (y < 0 ? best : worst)) * 1.15) });
  const state = !ready ? null : Math.abs(f.years!) < 0.05 ? "Neutral" : f.years! < 0 ? "Macht dich jünger" : "Macht dich älter", shift = f.recent === null || f.years === null ? 0 : f.recent - f.years, trend = f.id === "vo2max" ? "mehr/profil" : TREND[f.id]!;
  return (
    <li className="p-4">
      <h3><button type="button" className="-m-4 flex min-h-13 w-[calc(100%+2rem)] items-center justify-between gap-3 p-4 text-left text-sm caps active:scale-100!" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{m.name}<ChevronDown className={`size-5 shrink-0 text-soft transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} aria-hidden /></button></h3>
      <p className="sr-only">{ready ? `Sechs Monate ${m.format(f.long!)} ${m.unit}, 30 Tage ${f.short === null ? "ohne Wert" : `${m.format(f.short)} ${m.unit}`}, ${signed(f.years!)} Jahre` : missingText(f, profile, next)}</p>
      <div className="mt-2 flex items-center gap-4" aria-hidden>
        <div className="min-w-0 flex-1">
          <div className={`relative ${open && ready ? "h-15" : "h-11"}`}><p className="absolute bottom-3.5 -translate-x-1/2 text-center leading-tight whitespace-nowrap" style={ready ? near(f.long!) : { left: "50%" }}>{open && ready && <span className="block text-sm">Ø 6 Monate</span>}<b className="figure text-xl">{ready ? m.format(f.long!) : f.count ? `${Math.min(f.count.have, f.count.need)} von ${f.count.need}` : "–"}</b>{!ready && f.count && <span className="text-sm text-soft"> {m.missing.split(" ")[0]}</span>}{ready && m.unit && <span className="text-sm text-soft"> {m.unit}</span>}</p>
            <span className="absolute bottom-0.5 -translate-x-1/2 border-x-7 border-t-9 border-x-transparent border-t-ink" style={{ left: `${ready ? at(f.long!) : 50}%` }} /></div>
          <div className="relative"><div className="flex gap-0.5">{cells.map((y, i) => <span key={i} className="flex-1"><span className="block h-1" style={look(y)} /><span className="block h-6" style={{ background: Math.abs(y) < 0.1 ? "var(--color-soft)" : y < 0 ? "var(--color-gut)" : "var(--color-warm)", opacity: 0.18 }} /></span>)}</div>
            <p className="figure absolute inset-x-1.5 bottom-0.5 flex justify-between text-sm"><span style={{ color: toneOf(cells[0]) }}>{first}</span><span style={{ color: toneOf(cells[9]) }}>{last}</span></p></div>
          <div className={`relative ${open && f.short !== null && ready ? "h-15" : "h-3.5"}`}>{f.short !== null && ready && <><span className="absolute top-1 -translate-x-1/2 border-x-6 border-b-8 border-x-transparent border-b-soft" style={{ left: `${at(f.short)}%` }} />{open && <p className="absolute top-4 -translate-x-1/2 text-center leading-tight whitespace-nowrap" style={near(f.short)}><b className="figure text-base">{m.format(f.short)}</b>{m.unit && <span className="text-sm text-soft"> {m.unit}</span>}<span className="block text-sm">Ø 30 Tage</span></p>}</>}</div>
        </div>
        <p className="w-12 shrink-0 text-center leading-tight"><b className="figure block text-xl" style={{ color: ready ? toneOf(f.years!) : "var(--color-soft)" }}>{ready ? signed(f.years!) : "–"}</b><span className="text-sm text-soft">Jahre</span></p>
      </div>
      <div id={id} hidden={!open}><p className="mt-3 text-base font-medium">{state ?? "Noch kein Wert"}</p>
        <p className="mt-1 text-pretty text-soft">{ready ? `Ideal ist ${goalText(f.id, profile)}. ${f.short === null ? "" : Math.abs(shift) < 0.05 ? "Die letzten 30 Tage liegen gleichauf." : shift < 0 ? "Die letzten 30 Tage waren günstiger als dein Schnitt." : "Die letzten 30 Tage waren ungünstiger als dein Schnitt."}${f.id === "vo2max" ? vo2Note(vo2) : ""}` : `${missingText(f, profile, next)}.`}</p>
        <button type="button" className="mt-1 -mb-2 flex min-h-11 items-center gap-2 text-sm text-curve caps" onClick={() => go(trend)}>{f.id === "vo2max" ? "Im Profil ändern" : "Trend ansehen"}<MoveRight className="size-5" aria-hidden /></button></div>
    </li>
  );
}

const LegendRow = () => <p className="flex items-center gap-3 text-sm leading-tight whitespace-nowrap text-soft max-[359px]:gap-2 max-[359px]:text-sm"><span className="flex items-center gap-1.5"><span className="border-x-6 border-t-8 border-x-transparent border-t-ink" aria-hidden />Ø 6 Monate</span><span className="h-4 border-l border-line" aria-hidden /><span className="flex items-center gap-1.5"><span className="border-x-6 border-b-8 border-x-transparent border-b-soft" aria-hidden />Ø 30 Tage</span></p>;

/** Die Kugel mit dem Körperalter. Beim Scrollen schrumpft sie und bleibt oben stehen, daneben erscheinen der Unterschied und der Faktor. */
function AgeOrb({ age, mood, label }: { age: BodyAge; mood: Mood; label: string }) {
  const big = Math.min(352, innerWidth - 32), size = { "--big": `${big}px`, "--small": "76px" } as CSSProperties, fixed = age.age === null || age.delta === null;
  const [years, word] = fixed || Math.abs(age.delta!) < 0.05 ? ["0,0", "Jahre Unterschied"] : [num(Math.abs(age.delta!), 1), age.delta! < 0 ? "Jahre jünger" : "Jahre älter"], tone = mood === "jung" ? "var(--color-gut)" : "var(--color-warm)";
  return (
    <>
      {!fixed && <div className="dock-way mt-3" style={size} aria-hidden />}
      <div className={`${fixed ? "relative mt-3" : "dock"} pointer-events-none mx-auto h-(--big) max-w-lg text-center`} style={size}>
        {!fixed && <div className="age-bar" aria-hidden><div className="glass h-full" /></div>}
        <div className="dock-ring absolute inset-x-0 top-0 mx-auto size-(--big)"><Orb mood={mood} className="size-full" /></div>
        <p className="dock-age figure absolute inset-x-0 top-[calc(var(--big)/2-3.75rem)] text-6xl leading-none">{age.age === null ? "–" : num(age.age, 1)}</p>
        <p className="dock-out absolute inset-x-0 top-[calc(var(--big)/2+0.5rem)] text-sm leading-5 caps">{label}</p>
        {!fixed && <>
          <p className="dock-out absolute inset-x-0 top-[calc(var(--big)/2+2rem)] text-base leading-tight font-medium" style={{ color: tone }}>{difference(age.delta!)}</p>
          <div className="dock-in absolute inset-x-0 top-0 grid h-19 grid-cols-[1fr_5rem_1fr] items-center gap-1 px-2" aria-hidden>
            <p className="leading-tight"><b className="figure block text-xl" style={{ color: tone }}>{years}</b><span className="mt-0.5 block text-sm leading-[1.15] text-soft caps">{word}</span></p>
            <p className="col-start-3 leading-tight"><b className="figure block text-xl">{age.pace === null ? "–" : factor(age.pace)}</b><span className="mt-0.5 block text-sm leading-[1.15] text-soft caps">Alterungs&shy;faktor</span></p>
          </div>
        </>}
      </div>
    </>
  );
}

/** Woher die Kurven kommen. Die Zahlen stehen genauso in lib/age. */
const SOURCES: [string, string, string][] = [
  ["Schlafkonstanz", "Die unregelmäßigsten 5 % hatten ein 53 % höheres Risiko als die Mitte, die regelmäßigsten 5 % ein 10 % niedrigeres. Auf unsere Prozentwerte ist das übertragen, nicht gemessen.", "Cribb 2023, eLife, 88.975 Menschen"],
  ["Geschlafene Stunden", "Am günstigsten sind etwa 7 Stunden. Je Stunde weniger 6 %, je Stunde mehr 13 % höheres Risiko. Langer Schlaf ist oft Folge einer Krankheit, er zählt darum erst ab 8 Stunden und halb.", "Yin 2017, J Am Heart Assoc"],
  ["Pulszonen 1–3", "150 bis 299 Minuten in der Woche gingen mit etwa 20 % niedrigerem Risiko einher, 300 bis 599 Minuten mit 26 bis 31 %.", "Lee 2022, Circulation"],
  ["Pulszonen 4–5", "15 Minuten in der Woche gingen mit 18 % niedrigerem Risiko einher, 54 Minuten mit 36 %.", "Ahmadi 2022, Eur Heart J, 71.893 Menschen mit Sensor am Handgelenk"],
  ["Krafttraining", "15 % niedrigeres Risiko, am meisten bei 30 bis 60 Minuten in der Woche. Ob mehr noch hilft, ist unsicher.", "Momma 2022, Br J Sports Med"],
  ["Schritte", "7.000 statt 2.000 Schritte am Tag: 47 % niedrigeres Risiko. Ab etwa 8.000 bis 10.000 kommt wenig dazu.", "Ding 2025 und Paluch 2022, Lancet Public Health"],
  ["VO₂max", "Je Stufe von 3,5 ml/kg/min 11 bis 17 % niedrigeres Risiko. Verglichen mit dem Mittel für Alter und Geschlecht.", "Lang 2024, Br J Sports Med"],
  ["Ruhepuls", "Je 10 Schläge mehr 9 % höheres Risiko.", "Zhang 2016, CMAJ, 1,2 Millionen Menschen"],
];

function advice(a: BodyAge, p: Profile) {
  const open = a.factors.filter((f) => f.years !== null).map((f) => ({ id: f.id, gain: (f.recent ?? f.years!) - limits(f.id)[0] })).filter((f) => f.id !== "rhr" && f.id !== "vo2max").sort((x, y) => y.gain - x.gain)[0];
  if (!open || open.gain < 0.3) return "Deine Gewohnheiten liegen überall im günstigen Bereich. Halte sie so.";
  const what = { sleep: "Am meisten bringt dir gerade mehr Schlaf", rhythm: "Am meisten bringen dir gerade feste Zeiten beim Einschlafen und Aufstehen", steps: "Am meisten bringen dir gerade mehr Schritte", easy: "Am meisten bringt dir gerade ruhige Bewegung in Zone 1 bis 3", hard: "Am meisten bringen dir gerade kurze harte Einheiten in Zone 4 und 5", strength: "Am meisten bringt dir gerade Krafttraining", rhr: "", vo2max: "" }[open.id];
  // Dieselben Grenzen wie in den Metriken darunter.
  return `${what}, ideal ${goalText(open.id, p)}${{ steps: " am Tag", easy: " pro Woche", hard: " pro Woche", strength: " pro Woche", sleep: " pro Nacht" }[open.id as string] ?? ""}.${open.id === "strength" ? " Es zählt, wenn die Aktivität als Kraft eingetragen ist." : ""}`;
}

export function AgeView({ day, days, profile, weights, today, go }: { day: Day; days: Map<DayKey, Day>; profile: Profile; weights: Weights; today: DayKey; go: (to: string) => void }) {
  const a = weekAge(days, day.key, profile), last = latestWeight(weights), slope = weightTrend(weights, today), mood = moodOf(a), before = weekAge(days, shiftDay(day.key, -7), profile).pace, vo2 = vo2Known(days, a.until, profile), missing = a.age === null || a.delta === null;
  const history = missing ? [] : ageSeries(days, day.key, 26, 7, profile);
  return (
    <>
      <h1 className="mt-6 text-center text-xl caps">Körperalter</h1>
      <AgeOrb age={a} mood={mood} label={a.age === null ? (profile.age === null ? "Alter fehlt" : `${a.nights} von ${AGE_NIGHTS} Nächten`) : "Körperalter"} />
      {!missing && <p className="mt-1 text-center text-sm text-soft">{a.next > today ? `Gilt diese Woche, der nächste Wert kommt am Montag, ${dateShort(a.next)}` : `Wert der Woche ab ${dateShort(shiftDay(a.next, -7))}`}</p>}
      {missing && (profile.age === null
        ? <div className="text-center"><p className="text-soft">Trag im Profil dein Alter ein, dann rechnet Pulswerk los.</p><button type="button" className={`${primary} mt-4`} onClick={() => go("mehr/profil")}>Alter eintragen</button></div>
        : <p className="text-center text-pretty text-soft">Es braucht {AGE_NIGHTS} Nächte aus den letzten 31 Tagen, bisher {a.nights === 1 ? "ist es eine" : `sind es ${a.nights}`}. Trage den Strap nachts, dann erscheint hier dein Körperalter.</p>)}
      {!missing && <Pace pace={a.pace} before={before} />}
      {!missing && <Insight title="Dein größter Hebel">{advice(a, profile)}</Insight>}
      {GROUPS.map(([title, ids]) => <Section key={title} title={title} aside={<LegendRow />}><ul className="divide-y divide-line rounded-2xl bg-panel">{ids.map((id) => <Factor key={id} next={a.next} f={a.factors.find((x) => x.id === id)!} profile={profile} vo2={vo2} go={go} />)}</ul></Section>)}
      {history.filter((h) => h.y !== null).length > 1 && <Section title="Trend"><Card title="Körperalter-Trend" onClick={() => go("alter/trend")}><div className="mt-3"><AgeChart plain points={history} real={profile.age!} /></div></Card></Section>}
      <Section title="Gewicht"><Stat icon={Scale} name="Gewicht" value={last ? `${num(last.kg, 1)} kg` : "Eintragen"} arrow={slope !== null && <WayIcon perWeek={slope} className="size-4 text-soft" />} onClick={() => go("gewicht")} />
        <p className="mt-2 px-1 text-sm text-soft">Zählt nicht zum Körperalter, denn das Gewicht allein sagt nichts über Muskeln und Fett.</p></Section>
      <details className="mt-8 rounded-2xl bg-panel p-4 text-soft"><summary className="-m-4 cursor-pointer p-4 font-medium text-ink">So wird gerechnet</summary>
        <p className="mt-3">Grundlage sind Sterberisiken aus großen Studien. Dieses Risiko verdoppelt sich bei Erwachsenen etwa alle acht Lebensjahre. So wird aus jedem Risiko eine Zahl an Jahren: 9 % mehr entsprechen rund einem Jahr.</p>
        <p className="mt-2">Jeder Wert zählt nur zur Hälfte. Die Werte überschneiden sich, denn wer viel geht, hat oft auch einen niedrigeren Ruhepuls. Und solche Studien zeigen Zusammenhänge, keine bewiesenen Ursachen. Was bei Erwachsenen als üblich gilt, zählt null Jahre.</p>
        <ul className="mt-4 divide-y divide-line border-y border-line">{SOURCES.map(([name, text, from]) => <li key={name} className="py-3"><p className="font-medium text-ink">{name}</p><p className="mt-0.5 text-pretty">{text}</p><p className="mt-0.5 text-sm">{from}</p></li>)}</ul>
        <p className="mt-4">Das Körperalter rechnet mit den letzten sechs Monaten, oder der Zeit seit deinem ersten Abruf, immer bis zum Sonntag. Es ändert sich darum nur montags. Fehlt ein Wert, bleibt er außen vor. Muskelmasse, die Whoop auch nutzt, misst der Strap nicht.</p>
        <p className="mt-2">Der Alterungsfaktor vergleicht die letzten 30 Tage mit den sechs Monaten: Bei 1,0x altert dein Körper im Takt der Zeit, bei 0 bleibt er stehen, darunter wird er jünger.</p>
        <p className="mt-2">Wie Whoop rechnet, ist nicht öffentlich, die Werte können abweichen. Kein medizinischer Befund.</p></details>
    </>
  );
}
