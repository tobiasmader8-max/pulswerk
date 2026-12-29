import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ask, describe, loadCoachKey, newChat, saveCoachKey, stopCoach, useCoach, validCoachKey } from "../lib/coach";
import type { Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { primary, quiet } from "../ui/parts";
import { Back } from "./activities";

const IDEAS = ["Wie sollte ich heute trainieren?", "Warum ist meine Erholung so, wie sie ist?", "Was stört meinen Schlaf am meisten?", "Wie war meine Woche?"];

export function CoachView({ days, data, profile, today, demo, back }: { days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; back: () => void }) {
  const [key, setKey] = useState(loadCoachKey), [text, setText] = useState(""), { turns, busy } = useCoach(), end = useRef<HTMLDivElement>(null);
  const length = turns.at(-1)?.text.length ?? 0;
  useEffect(() => { if (turns.length) end.current?.scrollIntoView({ block: "end" }); }, [turns.length, length]);
  const facts = () => (demo ? "Achtung: Das sind erfundene Beispieldaten, sag das dazu.\n" : "") + describe(days, data, profile, today);
  const send = (question: string) => { if (!question.trim() || busy) return; setText(""); void ask(question.trim(), facts); };
  if (!key) return <Setup back={back} facts={facts} done={(k) => { saveCoachKey(k); setKey(k); }} />;
  return (
    <>
      <div className="flex items-center justify-between"><Back onClick={back} />{turns.length > 0 && <button type="button" className={quiet} onClick={newChat}>Neues Gespräch</button>}</div>
      <h1 className="mt-2 text-2xl font-medium">Coach</h1>
      {!turns.length && (
        <>
          <p className="mt-1 text-soft">Frag etwas zu deinen letzten 30 Tagen.</p>
          <ul className="mt-6 space-y-2">{IDEAS.map((q) => <li key={q}><button type="button" className="min-h-14 w-full rounded-2xl bg-panel px-4 text-left text-lg active:opacity-80" onClick={() => send(q)}>{q}</button></li>)}</ul>
        </>
      )}
      <ol className="mt-5 space-y-5" aria-live="polite" aria-busy={busy}>
        {turns.map((t, i) => t.who === "du"
          ? <li key={i} className="ml-10 w-fit max-w-full justify-self-end rounded-2xl bg-raised px-4 py-3 wrap-anywhere whitespace-pre-wrap">{t.text}</li>
          : <li key={i} className="text-lg leading-relaxed text-pretty wrap-anywhere whitespace-pre-wrap select-text">{t.text}{!t.text && !t.note && <span className="text-soft">Schaut sich deine Werte an …</span>}{t.note && <span className={`block text-base text-soft ${t.text ? "mt-2" : ""}`}>{t.note}</span>}</li>)}
      </ol>
      <form className="mt-6 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea rows={Math.min(5, text.split("\n").length)} value={text} aria-label="Deine Frage" placeholder="Deine Frage" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} className="min-h-14 min-w-0 flex-1 resize-none rounded-2xl border border-field bg-ground px-4 py-3.5 text-base" />
        {busy ? <button type="button" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-raised" aria-label="Antwort abbrechen" onClick={stopCoach}><Square className="size-5 fill-current" /></button>
          : <button type="submit" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink text-ground" aria-label="Frage senden" disabled={!text.trim()}><ArrowUp className="size-6" strokeWidth={2.5} /></button>}
      </form>
      <p className="mt-3 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung. Das Gespräch wird hier nicht gespeichert.</p>
      <button type="button" className={`${quiet} text-sm`} onClick={() => { newChat(); saveCoachKey(""); setKey(""); }}>Coach ausschalten und Schlüssel löschen</button>
      <div ref={end} className="scroll-mb-40" />
    </>
  );
}

function Setup({ back, facts, done }: { back: () => void; facts: () => string; done: (key: string) => void }) {
  const [text, setText] = useState(""), [error, setError] = useState("");
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Coach einschalten</h1>
      <p className="mt-2 text-lg text-soft">Du stellst Fragen, und die KI Claude antwortet mit deinen eigenen Werten.</p>
      <h2 className="mt-8 text-lg font-medium">Was dafür dein Gerät verlässt</h2>
      <p className="mt-1 text-soft">Mit jeder Frage gehen dein Profil und die Tageswerte der letzten 30 Tage an Anthropic, ein Unternehmen aus den USA: Schlaf, Erholung, Puls, Aktivitäten und Tagebuch. Orte, Strecken und der Schlüssel des Straps sind nicht dabei. Anthropic bewahrt sie bei diesem Modell mindestens 30 Tage auf.</p>
      <details className="mt-3 rounded-2xl bg-panel p-4"><summary className="cursor-pointer font-medium">Genau das wird gesendet</summary><Preview facts={facts} /></details>
      <h2 className="mt-8 text-lg font-medium">Dein API-Schlüssel</h2>
      <p className="mt-1 text-soft">Den legst du in der <a className="text-ink underline underline-offset-4" href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">Claude Console</a> an. Sie rechnet nach Verbrauch ab, getrennt von einem Claude-Abo. Setz dort am besten ein Monatslimit.</p>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); const k = text.trim(); if (validCoachKey(k)) done(k); else setError("Der Schlüssel beginnt mit sk-ant- und ist länger. Ein Admin-Schlüssel geht nicht."); }}>
        <label className="block font-medium">API-Schlüssel<input type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={text} aria-invalid={!!error} onChange={(e) => { setText(e.target.value); setError(""); }} className="mt-1.5 block min-h-12 w-full min-w-0 rounded-xl border border-field bg-ground px-3 font-mono" /></label>
        <p className={`mt-2 text-sm ${error ? "text-bad" : "text-soft"}`} role={error ? "alert" : undefined}>{error || "Er bleibt in diesem Browser und geht nur an Anthropic."}</p>
        <button type="submit" className={`${primary} mt-5 w-full`}>Einverstanden und einschalten</button>
      </form>
    </>
  );
}
function Preview({ facts }: { facts: () => string }) {
  const [text] = useState(facts);
  return <pre className="mt-3 max-h-80 overflow-auto text-xs whitespace-pre-wrap text-soft">{text}</pre>;
}
