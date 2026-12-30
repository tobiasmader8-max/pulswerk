import { ArrowUp } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { briefing } from "../lib/briefing";
import { ask, describe, forgetChats, loadCoachKey, newChat, saveCoachKey, switchChat, useCoach, validCoachKey } from "../lib/coach";
import type { Day } from "../lib/metrics";
import { IN_APP } from "../platform";
import { clearErrors, forgetReadings } from "../lib/readings";
import type { Data, DayKey, Profile } from "../lib/model";
import { Confirm, focusTitle, primary, quiet, Section } from "../ui/parts";
import { Composer, Turns } from "./chat";

export function CoachView({ days, data, profile, today, demo, back, go, setup }: { /** Schlüssel eintragen, auch einen neuen. */ setup: boolean; go: (to: string) => void; days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; back: () => void }) {
  const [key, setKey] = useState(loadCoachKey), { turns, busy, about } = useCoach(), end = useRef<HTMLDivElement>(null), follow = useRef(true);
  useLayoutEffect(() => switchChat(`${demo ? "beispiel " : ""}coach`), [demo]);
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
  if (setup) return <Setup renew={key !== ""} facts={facts} done={(k) => { saveCoachKey(k); clearErrors(); setKey(k); back(); }} />;
  const composer = key && <Composer key={about} about={about} busy={busy} send={send} />, on = () => go("coach/einrichten");
  const Asks = ({ list }: { list: string[] }) => <ul className="divide-y divide-line rounded-2xl bg-panel px-4">{list.map((q) => <li key={q}><button type="button" className="flex min-h-14 w-full items-center gap-3 py-2 text-left active:opacity-80" onClick={() => (key ? send(q) : on())}><span className="min-w-0 flex-1">{q}</span><ArrowUp className="size-5 shrink-0 rotate-45 text-soft" aria-hidden /></button></li>)}</ul>;
  return (
    <>
      <div className="mt-4 flex min-h-11 items-center justify-between gap-3"><h1 className="text-3xl font-medium">Coach</h1>{chatting && <button type="button" className={quiet} onClick={newChat}>Neues Gespräch</button>}</div>
      {chatting ? (
        <>
          <Turns facts={facts} send={send} renew={on} />
          {composer}
        </>
      ) : (
        <>
          <Section title="Frag den Coach">
            <Asks list={plan.questions} />
            {composer || <button type="button" className={`${primary} mt-4 w-full`} onClick={on}>Coach einschalten</button>}
            {!key && <p className="mt-3 text-sm text-soft">Für Antworten braucht der Coach eine KI. Deinen Tagesausblick rechnet Pulswerk auch ohne sie, dafür verlässt nichts dein Gerät.</p>}
          </Section>
        </>
      )}
      {key && <><p className="mt-3 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung. Das Gespräch wird hier nicht gespeichert.</p>
        <Confirm className={`${quiet} text-sm`} label="Coach ausschalten und Schlüssel löschen" question="Coach ausschalten? Dein Schlüssel, alle Gespräche und die gespeicherten Analysen werden gelöscht. Zum Einschalten brauchst du wieder einen Schlüssel." yes="Ausschalten" no="Abbrechen" run={() => { forgetChats(); forgetReadings(); saveCoachKey(""); setKey(""); focusTitle(); }} /></>}
      <div ref={end} className="scroll-mb-8" />
    </>
  );
}

function Setup({ renew, facts, done }: { /** Es gibt schon einen Schlüssel, er wird ersetzt. */ renew: boolean; facts: () => string; done: (key: string) => void }) {
  const [text, setText] = useState(""), [error, setError] = useState("");
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">{renew ? "Schlüssel neu eintragen" : "Coach einschalten"}</h1>
      <p className="mt-2 text-base text-soft">Du stellst Fragen, und eine KI antwortet mit deinen eigenen Werten. Jeden Morgen fasst sie dir außerdem Schlaf und Erholung zusammen, und nach einer Aktivität ordnet sie diese ein. Sie läuft beim Dienst Groq.</p>
      <h2 className="mt-8 text-base font-medium">Was dafür dein Gerät verlässt</h2>
      <p className="mt-1 text-soft">Mit jeder Frage, einmal am Morgen und nach einer Aktivität gehen dein Profil und die Tageswerte der letzten 14 Tage an Groq, ein Unternehmen aus den USA: Schlaf, Erholung, Puls, Aktivitäten und Tagebuch, auch die Antworten zum Essen aus Tagwaage, dazu Schnitte über 30 Tage. Orte, Strecken und der Schlüssel des Straps sind nicht dabei. Groq kann Anfragen bis zu 30 Tage aufbewahren. Das schaltest du dort unter „Data Controls“ mit „Zero Data Retention“ ab.</p>
      <details className="mt-3 rounded-2xl bg-panel p-4"><summary className="-m-4 cursor-pointer p-4 font-medium">Genau das wird gesendet</summary><Preview facts={facts} /></details>
      <h2 className="mt-8 text-base font-medium">Dein API-Schlüssel</h2>
      <p className="mt-1 text-soft">Den legst du in der <a className="text-ink underline underline-offset-4" href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Groq Console</a> an. Das kostenlose Konto reicht für einige Fragen am Tag.</p>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); const k = text.trim(); if (validCoachKey(k)) done(k); else setError("Der Schlüssel beginnt mit gsk_ und ist länger."); }}>
        <label className="block font-medium">API-Schlüssel<input type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={text} aria-invalid={!!error} onChange={(e) => { setText(e.target.value); setError(""); }} className="mt-1.5 block min-h-12 w-full min-w-0 rounded-xl border border-field bg-ground px-3 font-mono" /></label>
        <p className={`mt-2 text-sm ${error ? "text-bad" : "text-soft"}`} role={error ? "alert" : undefined}>{error || `Er bleibt ${IN_APP ? "auf diesem iPhone" : "in diesem Browser"} und geht nur an Groq.`}</p>
        <button type="submit" className={`${primary} mt-5 w-full`}>{renew ? "Schlüssel ersetzen" : "Einverstanden und einschalten"}</button>
      </form>
    </>
  );
}
function Preview({ facts }: { facts: () => string }) {
  const [text] = useState(facts);
  return <pre className="mt-3 max-h-80 overflow-auto text-sm whitespace-pre-wrap text-soft">{text}</pre>;
}
