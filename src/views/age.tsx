import { ChevronDown, MoveRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { AGE_NIGHTS, bodyAge, goal, limits, yearsOf, type AgeFactor, type AgeId, type BodyAge, vo2Source } from "../lib/age";
import { fine, num, span } from "../lib/format";
import type { Day } from "../lib/metrics";
import { shiftDay, type DayKey, type Profile } from "../lib/model";
import { Card, Insight, primary, secondary, Section } from "../ui/parts";
import { AgeChart, ageSeries, factor } from "./agetrend";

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
function Pace({ pace, before, more }: { pace: number | null; /** Vor einer Woche. */ before: number | null; more: () => void }) {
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
      <button type="button" className={`${secondary} mt-4 w-full`} onClick={more}>Was dein Alter bewegt</button>
    </section>
  );
}

const GROUPS: [string, AgeId[]][] = [["Schlaf", ["rhythm", "sleep"]], ["Belastung", ["easy", "hard", "strength", "steps"]], ["Fitness", ["vo2max", "rhr"]]];
const FACTS: Record<AgeId, { name: string; unit: string; format: (v: number) => string; missing: string }> = {
  sleep: { name: "Geschlafene Stunden", unit: "", format: span, missing: "Braucht sieben Nächte" },
  rhythm: { name: "Schlafkonstanz", unit: "%", format: (v) => num(v), missing: "Braucht etwa zehn Nächte" },
  easy: { name: "Pulszonen 1–3 (pro Woche)", unit: "", format: span, missing: "Braucht sieben Tage mit Puls" },
  hard: { name: "Pulszonen 4–5 (pro Woche)", unit: "", format: span, missing: "Braucht sieben Tage mit Puls" },
  strength: { name: "Krafttraining (pro Woche)", unit: "", format: span, missing: "Braucht zwei Wochen" },
  steps: { name: "Schritte (pro Tag)", unit: "", format: (v) => num(Math.round(v / 10) * 10), missing: "Braucht sieben Tage mit Puls" },
  vo2max: { name: "VO₂max", unit: "ml/kg/min", format: (v) => num(v), missing: "Trag im Profil Alter, Geschlecht und deinen Wert aus Zepp ein" },
  rhr: { name: "Ruhepuls", unit: "bpm", format: fine, missing: "Braucht sieben Nächte" },
};

function goalText(id: AgeId, p: Profile) {
  const m = FACTS[id], [a, b] = goal(id, p);
  return `${b !== undefined ? `${m.format(a)} bis ${m.format(b)}` : id === "rhr" ? `bis ${m.format(a)}` : `ab ${m.format(a)}`}${m.unit && ` ${m.unit}`}`;
}

const VO2_NOTE = { profil: "Aus deinem Profil", strap: "Vom Strap", puls: "Nur grob aus Höchst- und Ruhepuls geschätzt. Den genaueren Wert aus Zepp kannst du im Profil eintragen." };
/** Anfang und Ende der Skala mit Beschriftung. */
const SCALE: Record<AgeId, [from: number, to: number, first: string, last: string]> = { rhythm: [40, 100, "40 %", "100 %"], sleep: [300, 480, "5 h", "8 h"], easy: [0, 300, "0 h", "5 h"], hard: [0, 60, "0 h", "1 h"], strength: [0, 120, "0 h", "2 h"], steps: [0, 16000, "0", "16.000"], vo2max: [15, 70, "15", "70"], rhr: [40, 80, "40", "80"] };
/** Wohin „Trend ansehen“ führt. */
const TREND: Partial<Record<AgeId, string>> = { rhythm: "wert/konstanz", sleep: "wert/dauer", easy: "wert/zonen13", hard: "wert/zonen45", strength: "wert/kraft", steps: "wert/steps", rhr: "wert/rhr" };
const signed = (y: number) => (Math.abs(y) < 0.05 ? "0,0" : `${y < 0 ? "−" : "+"}${num(Math.abs(y), 1)}`);
const toneOf = (y: number) => (Math.abs(y) < 0.05 ? "var(--color-soft)" : y < 0 ? "var(--color-gut)" : "var(--color-warm)");

function Factor({ f, profile, vo2, go }: { f: AgeFactor; profile: Profile; vo2: keyof typeof VO2_NOTE; go: (to: string) => void }) {
  const [open, setOpen] = useState(false), id = useId(), m = FACTS[f.id], [from, to, first, last] = SCALE[f.id], ready = f.long !== null && f.years !== null, at = (v: number) => Math.max(1, Math.min(99, ((v - from) / (to - from)) * 100)), room = open || m.unit.length > 3 ? "3.5rem" : "2rem", near = (v: number) => ({ left: `clamp(${room}, ${at(v)}%, 100% - ${room})` });
  // Ohne Alter und Geschlecht gibt es für die VO₂max keinen Vergleich, die Skala bleibt dann grau.
  const cells = Array.from({ length: 10 }, (_, i) => (ready ? yearsOf(f.id, from + ((i + 0.5) / 10) * (to - from), profile) : 0)), best = Math.min(...cells), worst = Math.max(...cells), look = (y: number) => (Math.abs(y) < 0.1 ? { background: "var(--color-soft)" } : { background: y < 0 ? "var(--color-gut)" : "var(--color-warm)", opacity: 0.3 + 0.7 * Math.min(1, (y / (y < 0 ? best : worst)) * 1.15) });
  const state = !ready ? null : Math.abs(f.years!) < 0.05 ? "Neutral" : f.years! < 0 ? "Macht dich jünger" : "Macht dich älter", shift = f.recent === null || f.years === null ? 0 : f.recent - f.years, trend = f.id === "vo2max" ? "mehr/profil" : TREND[f.id]!;
  return (
    <li className="p-4">
      <h3><button type="button" className="-m-4 flex min-h-13 w-[calc(100%+2rem)] items-center justify-between gap-3 p-4 text-left text-sm caps active:scale-100!" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{m.name}<ChevronDown className={`size-5 shrink-0 text-soft transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} aria-hidden /></button></h3>
      <p className="sr-only">{ready ? `Sechs Monate ${m.format(f.long!)} ${m.unit}, 30 Tage ${f.short === null ? "ohne Wert" : `${m.format(f.short)} ${m.unit}`}, ${signed(f.years!)} Jahre` : m.missing}</p>
      <div className="mt-2 flex items-center gap-4" aria-hidden>
        <div className="min-w-0 flex-1">
          <div className={`relative ${open && ready ? "h-15" : "h-11"}`}><p className="absolute bottom-3.5 -translate-x-1/2 text-center leading-tight whitespace-nowrap" style={ready ? near(f.long!) : { left: "50%" }}>{open && ready && <span className="block text-sm">Ø 6 Monate</span>}<b className="figure text-xl">{ready ? m.format(f.long!) : "–"}</b>{ready && m.unit && <span className="text-sm text-soft"> {m.unit}</span>}</p>
            <span className="absolute bottom-0.5 -translate-x-1/2 border-x-7 border-t-9 border-x-transparent border-t-ink" style={{ left: `${ready ? at(f.long!) : 50}%` }} /></div>
          <div className="relative"><div className="flex gap-0.5">{cells.map((y, i) => <span key={i} className="flex-1"><span className="block h-1" style={look(y)} /><span className="block h-6" style={{ background: Math.abs(y) < 0.1 ? "var(--color-soft)" : y < 0 ? "var(--color-gut)" : "var(--color-warm)", opacity: 0.18 }} /></span>)}</div>
            <p className="figure absolute inset-x-1.5 bottom-0.5 flex justify-between text-sm"><span style={{ color: toneOf(cells[0]) }}>{first}</span><span style={{ color: toneOf(cells[9]) }}>{last}</span></p></div>
          <div className={`relative ${open && f.short !== null && ready ? "h-15" : "h-3.5"}`}>{f.short !== null && ready && <><span className="absolute top-1 -translate-x-1/2 border-x-6 border-b-8 border-x-transparent border-b-soft" style={{ left: `${at(f.short)}%` }} />{open && <p className="absolute top-4 -translate-x-1/2 text-center leading-tight whitespace-nowrap" style={near(f.short)}><b className="figure text-lg">{m.format(f.short)}</b>{m.unit && <span className="text-sm text-soft"> {m.unit}</span>}<span className="block text-sm">Ø 30 Tage</span></p>}</>}</div>
        </div>
        <p className="w-12 shrink-0 text-center leading-tight"><b className="figure block text-xl" style={{ color: ready ? toneOf(f.years!) : "var(--color-soft)" }}>{ready ? signed(f.years!) : "–"}</b><span className="text-sm text-soft">Jahre</span></p>
      </div>
      <div id={id} hidden={!open}><p className="mt-3 text-lg font-medium">{state ?? "Noch kein Wert"}</p>
        <p className="mt-1 text-pretty text-soft">{ready ? `Ideal ist ${goalText(f.id, profile)}. ${f.short === null ? "" : Math.abs(shift) < 0.05 ? "Die letzten 30 Tage liegen gleichauf." : shift < 0 ? "Die letzten 30 Tage waren günstiger als dein Schnitt." : "Die letzten 30 Tage waren ungünstiger als dein Schnitt."}${f.id === "vo2max" ? ` ${VO2_NOTE[vo2]}${/[.]$/.test(VO2_NOTE[vo2]) ? "" : "."}` : ""}` : `${m.missing}.`}</p>
        <button type="button" className="mt-1 -mb-2 flex min-h-11 items-center gap-2 text-sm text-curve caps" onClick={() => go(trend)}>{f.id === "vo2max" ? "Im Profil ändern" : "Trend ansehen"}<MoveRight className="size-5" aria-hidden /></button></div>
    </li>
  );
}

const LegendRow = () => <p className="flex items-center gap-3 text-sm leading-tight whitespace-nowrap text-soft max-[359px]:gap-2 max-[359px]:text-xs"><span className="flex items-center gap-1.5"><span className="border-x-6 border-t-8 border-x-transparent border-t-ink" aria-hidden />Ø 6 Monate</span><span className="h-4 border-l border-line" aria-hidden /><span className="flex items-center gap-1.5"><span className="border-x-6 border-b-8 border-x-transparent border-b-soft" aria-hidden />Ø 30 Tage</span></p>;

/** Bleibt beim Scrollen oben stehen: die kleine Kugel, links der Unterschied, rechts der Faktor. */
function AgeBar({ age, mood, shown }: { age: BodyAge; mood: Mood; shown: boolean }) {
  const [years, word] = Math.abs(age.delta!) < 0.05 ? ["0,0", "Jahre Unterschied"] : [num(Math.abs(age.delta!), 1), age.delta! < 0 ? "Jahre jünger" : "Jahre älter"];
  return (
    <div className={`age-bar pointer-events-none fixed inset-x-0 top-0 z-20 bg-linear-to-b from-ground from-65% to-transparent pt-[env(safe-area-inset-top)] pb-6 transition-opacity motion-reduce:transition-none ${shown ? "" : "invisible opacity-0"}`} aria-hidden>
      <div className="mx-auto grid max-w-lg grid-cols-[1fr_auto_1fr] items-center gap-1 px-3 text-center">
        <p className="leading-tight"><b className="figure block text-xl" style={{ color: mood === "jung" ? "var(--color-gut)" : "var(--color-warm)" }}>{years}</b><span className="text-xs text-soft caps">{word}</span></p>
        <div className="relative grid size-30 place-items-center"><Orb mood={mood} className="absolute inset-0 size-full" /><p className="relative text-center"><b className="figure block text-3xl leading-none">{num(age.age!, 1)}</b><span className="text-[0.625rem] caps">Körperalter</span></p></div>
        <p className="leading-tight"><b className="figure block text-xl">{age.pace === null ? "–" : factor(age.pace)}</b><span className="text-xs text-soft caps">Alterungs&shy;faktor</span></p>
      </div>
    </div>
  );
}

function advice(a: BodyAge, p: Profile) {
  const open = a.factors.filter((f) => f.years !== null).map((f) => ({ id: f.id, gain: (f.recent ?? f.years!) - limits(f.id)[0] })).filter((f) => f.id !== "rhr" && f.id !== "vo2max").sort((x, y) => y.gain - x.gain)[0];
  if (!open || open.gain < 0.3) return "Deine Gewohnheiten liegen überall im günstigen Bereich. Halte sie so.";
  const what = { sleep: "Am meisten bringt dir gerade mehr Schlaf", rhythm: "Am meisten bringen dir gerade feste Zeiten beim Einschlafen und Aufstehen", steps: "Am meisten bringen dir gerade mehr Schritte", easy: "Am meisten bringt dir gerade ruhige Bewegung in Zone 1 bis 3", hard: "Am meisten bringen dir gerade kurze harte Einheiten in Zone 4 und 5", strength: "Am meisten bringt dir gerade Krafttraining", rhr: "", vo2max: "" }[open.id];
  // Dieselben Grenzen wie in den Metriken darunter.
  return `${what}, ideal ${goalText(open.id, p)}${{ steps: " am Tag", easy: " pro Woche", hard: " pro Woche", strength: " pro Woche", sleep: " pro Nacht" }[open.id as string] ?? ""}.${open.id === "strength" ? " Es zählt, wenn die Aktivität als Kraft eingetragen ist." : ""}`;
}

export function AgeView({ day, days, profile, go }: { day: Day; days: Map<DayKey, Day>; profile: Profile; go: (to: string) => void }) {
  const a = bodyAge(days, day.key, profile), mood = moodOf(a), before = bodyAge(days, shiftDay(day.key, -7), profile).pace, vo2 = vo2Source(days, day.key, profile), missing = a.age === null || a.delta === null;
  const history = missing ? [] : ageSeries(days, day.key, 26, 7, profile), [small, setSmall] = useState(false), orb = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Sobald die große Zahl oben hinausläuft, übernimmt die kleine Kugel.
    const o = new IntersectionObserver(([e]) => setSmall(!e.isIntersecting && e.boundingClientRect.top < 0));
    o.observe(orb.current!);
    return () => o.disconnect();
  }, []);
  return (
    <>
      {!missing && <AgeBar age={a} mood={mood} shown={small} />}
      <h1 className="mt-6 text-center text-xl caps">Körperalter</h1>
      <div className="relative mx-auto mt-3 grid aspect-square w-full max-w-88 place-items-center">
        <Orb mood={mood} className="absolute inset-0 size-full" />
        <div ref={orb} className="relative w-3/5 text-center">
          <p className="figure text-6xl leading-none">{a.age === null ? "–" : num(a.age, 1)}</p>
          <p className="mt-2 text-sm caps">{a.age === null ? (profile.age === null ? "Alter fehlt" : `${a.nights} von ${AGE_NIGHTS} Nächten`) : "Körperalter"}</p>
          {!missing && <p className="mt-1 text-lg leading-tight font-medium" style={{ color: mood === "jung" ? "var(--color-gut)" : "var(--color-warm)" }}>{difference(a.delta!)}</p>}
        </div>
      </div>
      {missing && (profile.age === null
        ? <div className="text-center"><p className="text-soft">Trag im Profil dein Alter ein, dann rechnet Pulswerk los.</p><button type="button" className={`${primary} mt-4`} onClick={() => go("mehr/profil")}>Alter eintragen</button></div>
        : <p className="text-center text-pretty text-soft">Es braucht {AGE_NIGHTS} Nächte aus den letzten 31 Tagen. Trage den Strap nachts, dann erscheint hier dein Körperalter.</p>)}
      {!missing && <Pace pace={a.pace} before={before} more={() => list.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })} />}
      {!missing && <Insight title="Dein größter Hebel">{advice(a, profile)}</Insight>}
      <div ref={list} className="scroll-mt-28">
        {GROUPS.map(([title, ids]) => <Section key={title} title={title} aside={<LegendRow />}><ul className="divide-y divide-line rounded-2xl bg-panel">{ids.map((id) => <Factor key={id} f={a.factors.find((x) => x.id === id)!} profile={profile} vo2={vo2} go={go} />)}</ul></Section>)}
      </div>
      {history.filter((h) => h.y !== null).length > 1 && <Section title="Trend"><Card title="Körperalter-Trend" onClick={() => go("alter/trend")}><div className="mt-3"><AgeChart plain points={history} real={profile.age!} /></div></Card></Section>}
      <details className="mt-8 rounded-2xl bg-panel p-4 text-soft"><summary className="-m-4 cursor-pointer p-4 font-medium text-ink">So wird gerechnet</summary>
        <p className="mt-3">Jeder Wert der letzten sechs Monate, oder der Zeit seit deinem ersten Abruf, zählt ein paar Zehntel bis wenige Jahre zu deinem Alter dazu oder zieht sie ab. Fehlt ein Wert, bleibt er außen vor. Muskelmasse, die Whoop auch nutzt, misst der Strap nicht.</p>
        <p className="mt-2">Der Alterungsfaktor zeigt, wie schnell sich dein Körperalter ändert, wenn du so weitermachst wie in den letzten 30 Tagen. Verglichen sind die letzten 30 Tage mit den letzten sechs Monaten. Bei 1,0x altert es mit der Zeit, bei 0 bleibt es stehen, darunter sinkt es.</p>
        <p className="mt-2">Whoops Formel ist nicht öffentlich. Das hier ist eine eigene Schätzung und kann von Whoop abweichen. Kein medizinischer Befund.</p></details>
    </>
  );
}
