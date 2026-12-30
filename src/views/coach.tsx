import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ask, askAgain, describe, loadCoachKey, newChat, saveCoachKey, stopCoach, useCoach, validCoachKey } from "../lib/coach";
import type { Day } from "../lib/metrics";
import { IN_APP } from "../platform";
import { forgetReadings } from "../lib/readings";
import type { Data, DayKey, Profile } from "../lib/model";
import { primary, quiet, secondary } from "../ui/parts";
import { Back } from "./activities";

const IDEAS = ["Wie sollte ich heute trainieren?", "Warum ist meine Erholung so, wie sie ist?", "Was stört meinen Schlaf am meisten?", "Wie war meine Woche?"];

export function CoachView({ days, data, profile, today, demo, back }: { days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; back: () => void }) {
  const [key, setKey] = useState(loadCoachKey), [text, setText] = useState(""), { turns, busy } = useCoach(), end = useRef<HTMLDivElement>(null), follow = useRef(true);
  const length = turns.at(-1)?.text.length ?? 0;
  // Mitrollen nur, wer ohnehin ganz unten ist. Wer oben schon liest, bleibt dort.
  useEffect(() => {
    const look = () => { follow.current = innerHeight + scrollY >= document.documentElement.scrollHeight - 80; };
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, []);
  useEffect(() => { if (turns.length && follow.current) end.current?.scrollIntoView({ block: "end" }); }, [turns.length, length]);
  const facts = () => (demo ? "Achtung: Das sind erfundene Beispieldaten, sag das dazu.\n" : "") + describe(days, data, profile, today);
  const send = (question: string) => { if (!question.trim() || busy) return; setText(""); follow.current = true; void ask(question.trim(), facts); };
  if (!key) return <Setup back={back} facts={facts} done={(k) => { saveCoachKey(k); setKey(k); }} />;
  return (
    <>
      <div className="flex items-center justify-between"><Back onClick={back} />{turns.length > 0 && <button type="button" className={quiet} onClick={newChat}>Neues Gespräch</button>}</div>
      <h1 className="mt-2 text-2xl font-medium">Coach</h1>
      {!turns.length && (
        <>
          <p className="mt-1 text-soft">Frag etwas zu deinen Werten.</p>
          <ul className="mt-6 space-y-2">{IDEAS.map((q) => <li key={q}><button type="button" className="min-h-14 w-full rounded-2xl bg-panel px-4 text-left text-lg active:opacity-80" onClick={() => send(q)}>{q}</button></li>)}</ul>
        </>
      )}
      <ol className="mt-5 space-y-5" aria-live="polite" aria-busy={busy}>
        {turns.map((t, i) => t.who === "du"
          ? <li key={i} className="ml-10 w-fit max-w-full justify-self-end rounded-2xl bg-raised px-4 py-3 wrap-anywhere whitespace-pre-wrap">{t.text}</li>
          : <li key={i} className="text-lg leading-relaxed text-pretty wrap-anywhere whitespace-pre-wrap select-text">{t.text}{!t.text && !t.note && <span className="text-soft">Schaut sich deine Werte an …</span>}{t.note && <span className={`block text-base text-soft ${t.text ? "mt-2" : ""}`}>{t.note}</span>}{t.failed && !busy && i === turns.length - 1 && <button type="button" className={`${secondary} mt-3`} onClick={() => { follow.current = true; askAgain(facts); }}>Erneut fragen</button>}</li>)}
      </ol>
      <form className="mt-6 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea rows={Math.min(5, text.split("\n").length)} value={text} aria-label="Deine Frage" placeholder="Deine Frage" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} className="min-h-14 min-w-0 flex-1 resize-none rounded-2xl border border-field bg-ground px-4 py-3.5 text-base" />
        {busy ? <button type="button" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-raised" aria-label="Antwort abbrechen" onClick={stopCoach}><Square className="size-5 fill-current" /></button>
          : <button type="submit" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink text-ground" aria-label="Frage senden" disabled={!text.trim()}><ArrowUp className="size-6" strokeWidth={2.5} /></button>}
      </form>
      <p className="mt-3 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung. Das Gespräch wird hier nicht gespeichert.</p>
      <button type="button" className={`${quiet} text-sm`} onClick={() => { newChat(); forgetReadings(); saveCoachKey(""); setKey(""); }}>Coach ausschalten und Schlüssel löschen</button>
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
