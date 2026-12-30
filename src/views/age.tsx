import { useId } from "react";
import { AGE_NIGHTS, bodyAge, goal, limits, yearsOf, type AgeId, type BodyAge, vo2Source } from "../lib/age";
import { dateShort, fine, num, span } from "../lib/format";
import type { Day } from "../lib/metrics";
import { shiftDay, type DayKey, type Profile } from "../lib/model";
import { LineChart } from "../ui/charts";
import { Card, Insight, primary, secondary, Section } from "../ui/parts";
import { RangeKey, Track } from "../ui/sheet";
import { Back } from "./activities";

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
const factor = (p: number) => `${num(p, 1).replace("-", "−")}x`;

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

const GROUPS: [string, AgeId[]][] = [["Schlaf", ["sleep", "rhythm"]], ["Belastung", ["easy", "hard", "strength", "steps"]], ["Fitness", ["vo2max", "rhr"]]];
const FACTS: Record<AgeId, { name: string; unit: string; format: (v: number) => string; missing: string }> = {
  sleep: { name: "Schlafdauer", unit: "", format: span, missing: "Braucht sieben Nächte" },
  rhythm: { name: "Schwankung der Schlafzeiten", unit: "min", format: (v) => `±${num(v)}`, missing: "Braucht sieben Nächte" },
  easy: { name: "Zone 1 bis 3 pro Woche", unit: "", format: span, missing: "Braucht sieben Tage mit Puls" },
  hard: { name: "Zone 4 und 5 pro Woche", unit: "", format: span, missing: "Braucht sieben Tage mit Puls" },
  strength: { name: "Krafttraining pro Woche", unit: "", format: span, missing: "Braucht zwei Wochen" },
  steps: { name: "Schritte pro Tag", unit: "", format: (v) => num(Math.round(v / 10) * 10), missing: "Braucht sieben Tage mit Puls" },
  vo2max: { name: "VO₂max", unit: "ml/kg/min", format: (v) => num(v), missing: "Trag im Profil Alter, Geschlecht und deinen Wert aus Zepp ein" },
  rhr: { name: "Ruhepuls", unit: "bpm", format: fine, missing: "Braucht sieben Nächte" },
};

function goalText(id: AgeId, p: Profile) {
  const m = FACTS[id], [a, b] = goal(id, p);
  return `${b !== undefined ? `${m.format(a)} bis ${m.format(b)}` : id === "rhr" ? `bis ${m.format(a)}` : id === "rhythm" ? `unter ${m.format(a)}` : `ab ${m.format(a)}`}${m.unit && ` ${m.unit}`}`;
}

const VO2_NOTE = { profil: "Aus deinem Profil", strap: "Vom Strap", puls: "Nur grob aus Höchst- und Ruhepuls geschätzt. Den genaueren Wert aus Zepp kannst du im Profil eintragen." };
function Factors({ age, profile, vo2 }: { vo2: keyof typeof VO2_NOTE; age: BodyAge; profile: Profile }) {
  return (
    <>
      <p className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm text-soft"><RangeKey>Hier sollte es liegen</RangeKey><span className="flex items-center gap-2"><span className="h-4 w-6 rounded-sm bg-gut" />6 Monate</span><span className="flex items-center gap-2"><span className="h-5 w-1 rounded-full bg-ink" />30 Tage</span></p>
      {GROUPS.map(([title, ids]) => (
        <Section key={title} title={title}>
          <ul className="space-y-2">
            {ids.map((id) => {
              const f = age.factors.find((x) => x.id === id)!, m = FACTS[id], [best, worst] = limits(id), at = (y: number) => (worst - y) / (worst - best);
              return (
                <li key={id} className="rounded-2xl bg-panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-3"><h3 className="text-sm caps">{m.name}</h3>{f.years !== null && <span className="figure shrink-0" style={{ color: Math.abs(f.years) < 0.05 ? "var(--color-soft)" : f.years < 0 ? "var(--color-gut)" : "var(--color-warm)" }}>{Math.abs(f.years) < 0.05 ? "" : f.years > 0 ? "+" : "−"}{num(Math.abs(f.years), 1)} Jahre</span>}</div>
                  {f.years === null ? <p className="mt-1 text-soft">{m.missing}</p> : (
                    <>
                      <Track className="mt-3" share={at(f.years)} mark={f.recent === null ? null : at(f.recent)} range={[at(Math.max(...goal(id, profile).map((v) => yearsOf(id, v!, profile)))), 1]} color={f.years < 0.05 ? "var(--color-gut)" : "var(--color-warm)"} />
                      <p className="mt-2 flex justify-between text-sm text-soft"><span>6 Monate <b className="figure ml-1 text-lg text-ink">{m.format(f.long!)}</b> {m.unit}</span>{f.short !== null && <span className="text-right">30 Tage <b className="figure ml-1 text-lg text-ink">{m.format(f.short)}</b> {m.unit}</span>}</p>
                      <p className="mt-1 text-sm text-soft">Ideal: {goalText(id, profile)}</p>
                      {id === "vo2max" && <p className="mt-1 text-sm text-soft">{VO2_NOTE[vo2]}</p>}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      ))}
    </>
  );
}

/** Auf einen Blick, was das Körperalter senkt und was es hebt. */
function Balance({ age }: { age: BodyAge }) {
  const list = age.factors.filter((f) => f.years !== null && Math.abs(f.years) >= 0.05).sort((x, y) => Math.abs(y.years!) - Math.abs(x.years!));
  return <div className="mt-8 grid gap-3">{([["Macht dich jünger", -1], ["Macht dich älter", 1]] as const).map(([title, way]) => { const part = list.filter((f) => Math.sign(f.years!) === way); return (
    <Card key={title} title={title}>{part.length ? <ul className="space-y-2">{part.map((f) => <li key={f.id} className="flex flex-wrap justify-between gap-x-3"><span>{FACTS[f.id].name}</span><b className="figure shrink-0" style={{ color: way < 0 ? "var(--color-gut)" : "var(--color-warm)" }}>{way < 0 ? "−" : "+"}{num(Math.abs(f.years!), 1)} Jahre</b></li>)}</ul> : <p className="text-soft">Gerade nichts.</p>}</Card>
  ); })}</div>;
}

function advice(a: BodyAge, p: Profile) {
  const open = a.factors.filter((f) => f.years !== null).map((f) => ({ id: f.id, gain: (f.recent ?? f.years!) - limits(f.id)[0] })).filter((f) => f.id !== "rhr" && f.id !== "vo2max").sort((x, y) => y.gain - x.gain)[0];
  if (!open || open.gain < 0.3) return "Deine Gewohnheiten liegen überall im günstigen Bereich. Halte sie so.";
  const what = { sleep: "Am meisten bringt dir gerade mehr Schlaf", rhythm: "Am meisten bringen dir gerade feste Zeiten beim Einschlafen und Aufstehen", steps: "Am meisten bringen dir gerade mehr Schritte", easy: "Am meisten bringt dir gerade ruhige Bewegung in Zone 1 bis 3", hard: "Am meisten bringen dir gerade kurze harte Einheiten in Zone 4 und 5", strength: "Am meisten bringt dir gerade Krafttraining", rhr: "", vo2max: "" }[open.id];
  // Dieselben Grenzen wie auf den Karten darunter.
  return `${what}, ideal ${open.id === "rhythm" ? "mit einer Schwankung " : ""}${goalText(open.id, p)}${{ steps: " am Tag", easy: " pro Woche", hard: " pro Woche", strength: " pro Woche", sleep: " pro Nacht" }[open.id as string] ?? ""}.${open.id === "strength" ? " Es zählt, wenn die Aktivität als Kraft eingetragen ist." : ""}`;
}

/** `detail`: die Seite mit allen Einflüssen. */
export function AgeView({ day, days, profile, detail, back, go }: { day: Day; days: Map<DayKey, Day>; profile: Profile; detail: boolean; back: () => void; go: (to: string) => void }) {
  const a = bodyAge(days, day.key, profile), mood = moodOf(a);
  const history = Array.from({ length: 13 }, (_, i) => shiftDay(day.key, (i - 12) * 7)).map((key) => { const b = bodyAge(days, key, profile); return { label: `Am ${dateShort(key)}`, key, y: b.age, pace: b.pace }; }), known = history.filter((h) => h.y !== null);
  if (detail) return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Was dein Alter bewegt</h1>
      {a.delta !== null && <Balance age={a} />}
      <Factors age={a} profile={profile} vo2={vo2Source(days, day.key, profile)} />
      <details className="mt-8 rounded-2xl bg-panel p-4 text-soft"><summary className="-m-4 cursor-pointer p-4 font-medium text-ink">So wird gerechnet</summary>
        <p className="mt-3">Jeder Wert der letzten sechs Monate, oder der Zeit seit deinem ersten Abruf, zählt ein paar Zehntel bis wenige Jahre zu deinem Alter dazu oder zieht sie ab. Fehlt ein Wert, bleibt er außen vor. Muskelmasse, die Whoop auch nutzt, misst der Strap nicht.</p>
        <p className="mt-2">Der Alterungsfaktor zeigt, wie schnell sich dein Körperalter ändert, wenn du so weitermachst wie in den letzten 30 Tagen. Verglichen sind die letzten 30 Tage mit den letzten sechs Monaten. Bei 1,0x altert es mit der Zeit, bei 0 bleibt es stehen, darunter sinkt es.</p>
        <p className="mt-2">Whoops Formel ist nicht öffentlich. Das hier ist eine eigene Schätzung und kann von Whoop abweichen. Kein medizinischer Befund.</p></details>
    </>
  );
  const missing = a.age === null || a.delta === null;
  return (
    <>
      <h1 className="mt-6 text-center text-xl caps">Körperalter</h1>
      <div className="relative mx-auto mt-3 grid aspect-square w-full max-w-88 place-items-center">
        <Orb mood={mood} className="absolute inset-0 size-full" />
        <div className="relative w-3/5 text-center">
          <p className="figure text-6xl leading-none">{a.age === null ? "–" : num(a.age, 1)}</p>
          <p className="mt-2 text-sm caps">{a.age === null ? (profile.age === null ? "Alter fehlt" : `${a.nights} von ${AGE_NIGHTS} Nächten`) : "Körperalter"}</p>
          {!missing && <p className="mt-1 text-lg leading-tight font-medium" style={{ color: mood === "jung" ? "var(--color-gut)" : "var(--color-warm)" }}>{difference(a.delta!)}</p>}
        </div>
      </div>
      {missing && (profile.age === null
        ? <div className="text-center"><p className="text-soft">Trag im Profil dein Alter ein, dann rechnet Pulswerk los.</p><button type="button" className={`${primary} mt-4`} onClick={() => go("mehr/profil")}>Alter eintragen</button></div>
        : <p className="text-center text-pretty text-soft">Es braucht {AGE_NIGHTS} Nächte aus den letzten 31 Tagen. Trage den Strap nachts, dann erscheint hier dein Körperalter.</p>)}
      {missing ? <button type="button" className={`${secondary} mt-6 w-full`} onClick={() => go("alter/einfluss")}>Was dein Alter bewegt</button> : <Pace pace={a.pace} before={history[11].pace} more={() => go("alter/einfluss")} />}
      {!missing && <Insight title="Dein größter Hebel">{advice(a, profile)}</Insight>}
      {known.length > 1 && <Card className="mt-6" title="Verlauf"><LineChart points={history} color="var(--color-curve)" usual={profile.age!} ticks={[history[0], history[6], history[12]].map((h, i) => ({ at: i * 6, text: dateShort(h.key) }))} dots label="Körperalter je Woche" format={(v) => `${num(v, 1)} Jahre`} idle="Je Woche, gestrichelt dein echtes Alter" /></Card>}
    </>
  );
}
