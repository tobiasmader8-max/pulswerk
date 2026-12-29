import { ChevronRight } from "lucide-react";
import { useId } from "react";
import { AGE_NIGHTS, bodyAge, goal, limits, yearsOf, type AgeId, type BodyAge } from "../lib/age";
import { dateShort, num, span } from "../lib/format";
import type { Day } from "../lib/metrics";
import { shiftDay, type DayKey, type Profile } from "../lib/model";
import { LineChart } from "../ui/charts";
import { Card, Insight, primary, Section } from "../ui/parts";
import { RangeKey, Track } from "../ui/sheet";

type Mood = "jung" | "alt" | "leer";
const TONES: Record<Mood, [string, string, string]> = { jung: ["#1fe08f", "#12b5a6", "#c9ff7a"], alt: ["#ff8a3d", "#ff4d5e", "#ffd45c"], leer: ["#7f8c93", "#55626a", "#b5bfc4"] };
const moodOf = (a: BodyAge): Mood => (a.delta === null ? "leer" : a.delta <= 0 ? "jung" : "alt");

/** Eine Hülle der Kugel: ein Kreis mit sanften Wellen, je Hülle etwas weiter gedreht. */
function shell(i: number, count: number, turn: number) {
  const phase = (i / count) * Math.PI * 2 * turn, points: string[] = [];
  for (let k = 0; k < 90; k++) {
    const w = (k / 90) * Math.PI * 2, r = 80 + 8 * Math.sin(3 * w + phase) + 5 * Math.sin(5 * w - phase * 2) + 4 * Math.cos(2 * w + phase);
    points.push(`${(100 + r * Math.cos(w)).toFixed(1)} ${(100 + r * Math.sin(w)).toFixed(1)}`);
  }
  return `M${points.join("L")}Z`;
}
const LAYERS = [Array.from({ length: 22 }, (_, i) => shell(i, 22, 1)), Array.from({ length: 16 }, (_, i) => shell(i, 16, -1))];

function Orb({ mood, className, small = false }: { mood: Mood; className: string; small?: boolean }) {
  const id = useId(), [a, b, c] = TONES[mood];
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden>
      <defs>
        <radialGradient id={`${id}g`}><stop offset="0.3" stopColor={a} stopOpacity={0.05} /><stop offset="0.72" stopColor={a} stopOpacity={0.38} /><stop offset="1" stopColor={b} stopOpacity={0} /></radialGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c} /><stop offset="0.45" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
      </defs>
      <circle cx="100" cy="100" r="100" fill={`url(#${id}g)`} />
      {LAYERS.map((list, n) => <g key={n} className={n ? "orb-back" : "orb"} fill="none" stroke={`url(#${id}l)`} strokeWidth={small ? 1.6 : 0.6} opacity={n ? 0.45 : 0.75}>{list.filter((_, i) => !small || i % 3 === 0).map((d) => <path key={d} d={d} />)}</g>)}
    </svg>
  );
}

const difference = (d: number) => (Math.abs(d) < 0.05 ? "So alt wie du bist" : `${num(Math.abs(d), 1)} Jahre ${d < 0 ? "jünger" : "älter"}`);
const paceText = (p: number) => (p < 0 ? "Dein Körperalter sinkt gerade" : p < 0.9 ? "Du alterst langsamer als die Zeit" : p <= 1.1 ? "Du alterst im Takt der Zeit" : "Du alterst schneller als die Zeit");
const factor = (p: number) => `${num(p, 1).replace("-", "−")}x`;

/** Skala des Alterungsfaktors von −1 bis 3. */
function Pace({ pace }: { pace: number | null }) {
  const at = pace === null ? null : ((pace + 1) / 4) * 100;
  return (
    <section className="mt-8 rounded-2xl bg-panel p-4">
      <div className="flex items-baseline justify-between"><h2 className="text-sm caps">Alterungsfaktor</h2><p className="figure text-3xl">{pace === null ? "–" : factor(pace)}</p></div>
      <Track className="mt-4" share={at === null ? null : at / 100} range={[0, 0.5]} color={pace !== null && pace <= 1 ? "var(--color-gut)" : "var(--color-warm)"} />
      <div className="figure relative mt-2 h-5 text-sm text-soft">{[-1, 0, 1, 2, 3].map((v) => <span key={v} className={`absolute ${v === -1 ? "" : v === 3 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${(v + 1) * 25}%` }}>{factor(v)}</span>)}</div>
      <p className="mt-3 text-sm text-soft"><RangeKey>Hier sollte er liegen</RangeKey></p>
      <p className="mt-3 text-soft">{pace === null ? "Kommt, sobald außer den letzten 30 Tagen noch zwei Wochen davor mit Schlaf erfasst sind." : `${paceText(pace)}. Verglichen sind deine letzten 30 Tage mit den letzten sechs Monaten.`}</p>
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
  vo2max: { name: "VO₂max, geschätzt", unit: "ml/kg/min", format: (v) => num(v), missing: "Braucht Geschlecht und deinen gemessenen Höchstpuls im Profil" },
  rhr: { name: "Ruhepuls", unit: "bpm", format: (v) => num(v), missing: "Braucht sieben Nächte" },
};

function goalText(id: AgeId, p: Profile) {
  const m = FACTS[id], [a, b] = goal(id, p);
  return `${b !== undefined ? `${m.format(a)} bis ${m.format(b)}` : id === "rhr" ? `bis ${m.format(a)}` : id === "rhythm" ? `unter ${m.format(a)}` : `ab ${m.format(a)}`}${m.unit && ` ${m.unit}`}`;
}

function Factors({ age, profile }: { age: BodyAge; profile: Profile }) {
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
                  <div className="flex items-start justify-between gap-3"><h3 className="text-sm caps">{m.name}</h3>{f.years !== null && <span className="figure shrink-0" style={{ color: Math.abs(f.years) < 0.05 ? "var(--color-soft)" : f.years < 0 ? "var(--color-gut)" : "var(--color-warm)" }}>{Math.abs(f.years) < 0.05 ? "" : f.years > 0 ? "+" : "−"}{num(Math.abs(f.years), 1)} Jahre</span>}</div>
                  {f.years === null ? <p className="mt-1 text-soft">{m.missing}</p> : (
                    <>
                      <Track className="mt-3" share={at(f.years)} mark={f.recent === null ? null : at(f.recent)} range={[at(Math.max(...goal(id, profile).map((v) => yearsOf(id, v!, profile)))), 1]} color={f.years < 0.05 ? "var(--color-gut)" : "var(--color-warm)"} />
                      <p className="mt-2 flex justify-between text-sm text-soft"><span>6 Monate <b className="figure ml-1 text-lg text-ink">{m.format(f.long!)}</b> {m.unit}</span>{f.short !== null && <span className="text-right">30 Tage <b className="figure ml-1 text-lg text-ink">{m.format(f.short)}</b> {m.unit}</span>}</p>
                      <p className="mt-1 text-sm text-soft">Ideal: {goalText(id, profile)}</p>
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
    <Card key={title} title={title}>{part.length ? <ul className="space-y-2">{part.map((f) => <li key={f.id} className="flex justify-between gap-3"><span>{FACTS[f.id].name}</span><b className="figure shrink-0" style={{ color: way < 0 ? "var(--color-gut)" : "var(--color-warm)" }}>{way < 0 ? "−" : "+"}{num(Math.abs(f.years!), 1)} Jahre</b></li>)}</ul> : <p className="text-soft">Gerade nichts.</p>}</Card>
  ); })}</div>;
}

function advice(a: BodyAge, p: Profile) {
  const open = a.factors.filter((f) => f.years !== null).map((f) => ({ id: f.id, gain: (f.recent ?? f.years!) - limits(f.id)[0] })).filter((f) => f.id !== "rhr" && f.id !== "vo2max").sort((x, y) => y.gain - x.gain)[0];
  if (!open || open.gain < 0.3) return "Deine Gewohnheiten liegen überall im günstigen Bereich. Halte sie so.";
  const what = { sleep: "Am meisten bringt dir gerade mehr Schlaf", rhythm: "Am meisten bringen dir gerade feste Zeiten beim Einschlafen und Aufstehen", steps: "Am meisten bringen dir gerade mehr Schritte", easy: "Am meisten bringt dir gerade ruhige Bewegung in Zone 1 bis 3", hard: "Am meisten bringen dir gerade kurze harte Einheiten in Zone 4 und 5", strength: "Am meisten bringt dir gerade Krafttraining", rhr: "", vo2max: "" }[open.id];
  // Dieselben Grenzen wie auf den Karten darunter.
  return `${what}, ideal ${open.id === "rhythm" ? "mit einer Schwankung " : ""}${goalText(open.id, p)}${{ steps: " am Tag", easy: " pro Woche", hard: " pro Woche", strength: " pro Woche", sleep: " pro Nacht" }[open.id as string] ?? ""}.${open.id === "strength" ? " Es zählt, wenn die Aktivität als Kraft eingetragen ist." : ""}`;
}

export function AgeView({ day, days, profile, go }: { day: Day; days: Map<DayKey, Day>; profile: Profile; go: (to: string) => void }) {
  const a = bodyAge(days, day.key, profile), mood = moodOf(a);
  const history = Array.from({ length: 13 }, (_, i) => shiftDay(day.key, (i - 12) * 7)).map((key) => ({ label: `Am ${dateShort(key)}`, key, y: bodyAge(days, key, profile).age })), known = history.filter((h) => h.y !== null);
  return (
    <>
      <h1 className="mt-6 text-center text-xl caps">Körperalter</h1>
      <div className="relative mx-auto mt-3 grid aspect-square w-full max-w-88 place-items-center">
        <Orb mood={mood} className="absolute inset-0 size-full" />
        <div className="relative w-1/2 text-center">
          <p className="figure text-7xl leading-none">{a.age === null ? "–" : num(a.age, 1)}</p>
          <p className="mt-2 text-xs caps">{a.age === null ? (profile.age === null ? "Alter fehlt" : `${a.nights} von ${AGE_NIGHTS} Nächten`) : "Jahre"}</p>
        </div>
      </div>
      {a.delta !== null
        ? <div className="text-center"><p className="text-2xl font-medium" style={{ color: mood === "jung" ? "var(--color-gut)" : "var(--color-warm)" }}>{difference(a.delta)}</p><p className="mt-1 text-soft">Dein echtes Alter ist {profile.age}.</p></div>
        : profile.age === null
          ? <div className="text-center"><p className="text-soft">Trag im Profil dein Alter ein, dann rechnet Pulswerk los.</p><button type="button" className={`${primary} mt-4`} onClick={() => go("mehr")}>Alter eintragen</button></div>
          : <p className="text-center text-pretty text-soft">Es braucht {AGE_NIGHTS} Nächte aus den letzten 31 Tagen. Trage den Strap nachts, dann erscheint hier dein Körperalter.</p>}
      {a.delta !== null && <Pace pace={a.pace} />}
      {a.delta !== null && <Insight title="Dein größter Hebel">{advice(a, profile)}</Insight>}
      {a.delta !== null && <Balance age={a} />}
      {known.length > 1 && <Card className="mt-6" title="Verlauf"><LineChart points={history} color={TONES[mood][0]} usual={profile.age!} ticks={[history[0], history[6], history[12]].map((h, i) => ({ at: i * 6, text: dateShort(h.key) }))} dots label="Körperalter je Woche" format={(v) => `${num(v, 1)} Jahre`} idle="Je Woche, gestrichelt dein echtes Alter" /></Card>}
      <Factors age={a} profile={profile} />
      <details className="mt-8 rounded-2xl bg-panel p-4 text-soft"><summary className="cursor-pointer font-medium text-ink">So wird gerechnet</summary>
        <p className="mt-3">Jeder Wert der letzten sechs Monate, oder der Zeit seit deinem ersten Abruf, zählt ein paar Zehntel bis wenige Jahre zu deinem Alter dazu oder zieht sie ab. Fehlt ein Wert, bleibt er außen vor. Muskelmasse, die Whoop auch nutzt, misst der Strap nicht.</p>
        <p className="mt-2">Der Alterungsfaktor zeigt, wie schnell sich dein Körperalter ändert, wenn du so weitermachst wie in den letzten 30 Tagen. Bei 1,0x altert es mit der Zeit, bei 0 bleibt es stehen, darunter sinkt es.</p>
        <p className="mt-2">Whoops Formel ist nicht öffentlich. Das hier ist eine eigene Schätzung und kann von Whoop abweichen. Kein medizinischer Befund.</p></details>
    </>
  );
}

export function AgeCard({ day, days, profile, go }: { day: Day; days: Map<DayKey, Day>; profile: Profile; go: (to: string) => void }) {
  const a = bodyAge(days, day.key, profile);
  return (
    <button type="button" className="mt-3 flex w-full items-center gap-4 rounded-2xl bg-panel p-4 text-left active:opacity-80" onClick={() => go("alter")}>
      <span className="relative grid size-18 shrink-0 place-items-center"><Orb small mood={moodOf(a)} className="absolute inset-0 size-full" /><span className="figure relative text-xl">{a.age === null ? "–" : num(a.age, 1)}</span></span>
      <span className="min-w-0 flex-1"><span className="block text-sm caps">Körperalter</span><span className="block text-soft">{a.delta !== null ? difference(a.delta) : profile.age === null ? "Trag dein Alter ein" : `${a.nights} von ${AGE_NIGHTS} Nächten`}</span>{a.pace !== null && <span className="block text-soft">Alterungsfaktor <b className="figure text-ink">{factor(a.pace)}</b></span>}</span>
      <ChevronRight className="size-5 shrink-0 text-soft" aria-hidden />
    </button>
  );
}
