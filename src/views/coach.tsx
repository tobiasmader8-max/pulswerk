import { Activity, ArrowUp, ChevronRight, Lightbulb, Moon, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { briefing, type Step } from "../lib/briefing";
import { ask, describe, loadCoachKey, newChat, saveCoachKey, useCoach, validCoachKey } from "../lib/coach";
import type { Day } from "../lib/metrics";
import { IN_APP } from "../platform";
import { dayOver } from "../lib/rest";
import { forgetReadings } from "../lib/readings";
import type { Data, DayKey, Profile } from "../lib/model";
import { Arrow, Empty, primary, quiet, Section, Value } from "../ui/parts";
import { Composer, Turns } from "./chat";
import { Back } from "./activities";

const STEP: Record<Step["id"], [LucideIcon, string]> = { training: [Activity, "var(--color-strain)"], schlaf: [Moon, "var(--color-sleep)"], hebel: [Lightbulb, "var(--color-gut)"] };

export function CoachView({ days, data, profile, today, demo, back, go, start }: { /** Gleich mit dem Einrichten beginnen. */ start: boolean; go: (to: string) => void; days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; back: () => void }) {
  const [key, setKey] = useState(loadCoachKey), [setup, setSetup] = useState(start), { turns, busy } = useCoach(), end = useRef<HTMLDivElement>(null), follow = useRef(true);
  const length = turns.at(-1)?.text.length ?? 0;
  // Mitrollen nur, wer ohnehin ganz unten ist. Wer oben schon liest, bleibt dort.
  useEffect(() => {
    const look = () => { follow.current = innerHeight + scrollY >= document.documentElement.scrollHeight - 80; };
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, []);
  useEffect(() => { if (turns.length && follow.current) end.current?.scrollIntoView({ block: "end" }); }, [turns.length, length]);
  const facts = () => (demo ? "Achtung: Das sind erfundene Beispieldaten, sag das dazu.\n" : "") + describe(days, data, profile, today);
  const send = (question: string) => { if (!question.trim() || busy) return; follow.current = true; void ask(question.trim(), facts); };
  const plan = useMemo(() => briefing(days, data, profile, today), [days, data, profile, today]), chatting = turns.length > 0;
  if (setup && !key) return <Setup back={() => setSetup(false)} facts={facts} done={(k) => { saveCoachKey(k); setKey(k); setSetup(false); }} />;
  const composer = key && <Composer busy={busy} send={send} />;
  const Asks = ({ list }: { list: string[] }) => <ul className="divide-y divide-line rounded-2xl bg-panel px-4">{list.map((q) => <li key={q}><button type="button" className="flex min-h-14 w-full items-center gap-3 py-2 text-left active:opacity-80" onClick={() => (key ? send(q) : setSetup(true))}><span className="min-w-0 flex-1">{q}</span><ArrowUp className="size-5 shrink-0 rotate-45 text-soft" aria-hidden /></button></li>)}</ul>;
  return (
    <>
      <div className="flex items-center justify-between"><Back onClick={back} />{chatting && <button type="button" className={quiet} onClick={newChat}>Neues Gespräch</button>}</div>
      <h1 className="mt-2 text-2xl font-medium">Coach</h1>
      {chatting ? (
        <>
          <Turns facts={facts} send={send} />
          {composer}
        </>
      ) : (
        <>
          <Section title={dayOver(Date.now() / 1000) ? "Dein Abend" : "Dein Plan für heute"}>
            {plan.steps.length ? <ul className="divide-y divide-line rounded-2xl bg-panel px-4">{plan.steps.map((s) => { const [Icon, color] = STEP[s.id]; return <li key={s.id}><button type="button" className="flex w-full items-start gap-3 py-4 text-left active:opacity-80" onClick={() => go(s.to)}><Icon className="mt-0.5 size-6 shrink-0" style={{ color }} aria-hidden /><span className="min-w-0 flex-1"><span className="block text-lg leading-snug font-medium">{s.title}</span><span className="mt-1 block text-pretty text-soft">{s.text}</span></span><ChevronRight className="mt-1 size-5 shrink-0 text-soft" aria-hidden /></button></li>; })}</ul>
              : <Empty>Dein Plan erscheint, sobald die ersten Werte vom Strap da sind.</Empty>}
          </Section>
          {plan.shifts.length > 0 && <Section title="Diese Woche"><p className="mb-3 text-sm text-soft">Schnitt der letzten 7 Tage, daneben die 4 Wochen davor.</p>
            <ul className="divide-y divide-line rounded-2xl bg-panel px-4">{plan.shifts.map((s) => <li key={s.id}><button type="button" className="flex min-h-14 w-full flex-wrap items-center gap-x-3 py-2 text-left active:opacity-80" onClick={() => go(s.to)}><span className="flex-1">{s.name}</span><Arrow value={s.now} usual={s.usual} good={s.good} least={s.least} /><span className="figure text-xl"><Value text={s.format(s.now)} /></span><span className="min-w-20 text-right text-sm text-soft tabular-nums">{s.format(s.usual)}</span></button></li>)}</ul></Section>}
          <Section title="Frag den Coach">
            <Asks list={plan.questions} />
            {composer || <button type="button" className={`${primary} mt-4 w-full`} onClick={() => setSetup(true)}>Fragen einschalten</button>}
            {!key && <p className="mt-3 text-sm text-soft">Für Antworten braucht der Coach eine KI. Plan und Trends oben rechnet Pulswerk selbst, dafür verlässt nichts dein Gerät.</p>}
          </Section>
        </>
      )}
      {key && <><p className="mt-3 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung. Das Gespräch wird hier nicht gespeichert.</p>
        <button type="button" className={`${quiet} text-sm`} onClick={() => { newChat(); forgetReadings(); saveCoachKey(""); setKey(""); }}>Coach ausschalten und Schlüssel löschen</button></>}
      <div ref={end} className="scroll-mb-8" />
    </>
  );
}

function Setup({ back, facts, done }: { back: () => void; facts: () => string; done: (key: string) => void }) {
  const [text, setText] = useState(""), [error, setError] = useState("");
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Coach einschalten</h1>
      <p className="mt-2 text-lg text-soft">Du stellst Fragen, und eine KI antwortet mit deinen eigenen Werten. Jeden Morgen fasst sie dir außerdem Schlaf und Erholung zusammen, und nach einer Aktivität ordnet sie diese ein. Sie läuft beim Dienst Groq.</p>
      <h2 className="mt-8 text-lg font-medium">Was dafür dein Gerät verlässt</h2>
      <p className="mt-1 text-soft">Mit jeder Frage, einmal am Morgen und nach einer Aktivität gehen dein Profil und die Tageswerte der letzten 14 Tage an Groq, ein Unternehmen aus den USA: Schlaf, Erholung, Puls, Aktivitäten und Tagebuch, dazu Schnitte über 30 Tage. Orte, Strecken und der Schlüssel des Straps sind nicht dabei. Groq kann Anfragen bis zu 30 Tage aufbewahren. Das schaltest du dort unter „Data Controls“ mit „Zero Data Retention“ ab.</p>
      <details className="mt-3 rounded-2xl bg-panel p-4"><summary className="-m-4 cursor-pointer p-4 font-medium">Genau das wird gesendet</summary><Preview facts={facts} /></details>
      <h2 className="mt-8 text-lg font-medium">Dein API-Schlüssel</h2>
      <p className="mt-1 text-soft">Den legst du in der <a className="text-ink underline underline-offset-4" href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Groq Console</a> an. Das kostenlose Konto reicht für einige Fragen am Tag.</p>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); const k = text.trim(); if (validCoachKey(k)) done(k); else setError("Der Schlüssel beginnt mit gsk_ und ist länger."); }}>
        <label className="block font-medium">API-Schlüssel<input type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={text} aria-invalid={!!error} onChange={(e) => { setText(e.target.value); setError(""); }} className="mt-1.5 block min-h-12 w-full min-w-0 rounded-xl border border-field bg-ground px-3 font-mono" /></label>
        <p className={`mt-2 text-sm ${error ? "text-bad" : "text-soft"}`} role={error ? "alert" : undefined}>{error || `Er bleibt ${IN_APP ? "auf diesem iPhone" : "in diesem Browser"} und geht nur an Groq.`}</p>
        <button type="submit" className={`${primary} mt-5 w-full`}>Einverstanden und einschalten</button>
      </form>
    </>
  );
}
function Preview({ facts }: { facts: () => string }) {
  const [text] = useState(facts);
  return <pre className="mt-3 max-h-80 overflow-auto text-xs whitespace-pre-wrap text-soft">{text}</pre>;
}
