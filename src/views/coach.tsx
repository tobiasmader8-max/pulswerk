import { ArrowUp, Brain, Check, ChevronRight, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { briefing } from "../lib/briefing";
import { ask, dropChats, dropCoachKeys, forgetChats, loadCoachKey, newChat, providerId, providerName, PROVIDERS, saveCoachKey, switchChat, tryKey, useCoach, validCoachKey, type ProviderId } from "../lib/coach";
import type { Day } from "../lib/metrics";
import { IN_APP } from "../platform";
import { clearErrors, forgetReadings } from "../lib/readings";
import { forget, learn, LONGEST_FACT, MOST_FACTS, useKnowledge } from "../lib/knowledge";
import { sourceOf } from "../lib/lookup";
import { dateShort } from "../lib/format";
import { feel } from "../lib/haptics";
import { dayKey, type Data, type DayKey, type Profile } from "../lib/model";
import { Confirm, focusTitle, primary, quiet, Section } from "../ui/parts";
import { Composer, Turns } from "./chat";

export function CoachView({ days, data, profile, today, demo, back, go, setup }: { /** Schlüssel eintragen, auch einen neuen. */ setup: boolean; go: (to: string) => void; days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; back: () => void }) {
  const [key, setKey] = useState(() => loadCoachKey()), { turns, busy, about } = useCoach(), end = useRef<HTMLDivElement>(null), follow = useRef(true);
  useLayoutEffect(() => switchChat(`${demo ? "beispiel " : ""}coach`), [demo]);
  const length = turns.at(-1)?.text.length ?? 0;
  // Mitrollen nur, wer ohnehin ganz unten ist. Wer oben schon liest, bleibt dort.
  useEffect(() => {
    const look = () => { follow.current = innerHeight + scrollY >= document.documentElement.scrollHeight - 80; };
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, []);
  useEffect(() => { if (turns.length && follow.current) end.current?.scrollIntoView({ block: "end" }); }, [turns.length, length]);
  const source = sourceOf({ days, data, profile, today, demo }), known = useKnowledge().facts.length;
  const send = (question: string) => { if (!question.trim() || busy) return; follow.current = true; void ask(question.trim(), source); };
  const plan = useMemo(() => briefing(days, data, profile, today), [days, data, profile, today]), chatting = turns.length > 0;
  if (setup) return <Setup renew={key !== ""} facts={source.facts} done={(k, id) => { saveCoachKey(k, id); clearErrors(); setKey(k); back(); }} />;
  const composer = key && <div className="mt-4"><Composer key={about} about={about} busy={busy} send={send} /></div>, on = () => go("coach/einrichten");
  const Asks = ({ list }: { list: string[] }) => <ul className="divide-y divide-line rounded-2xl bg-panel px-4">{list.map((q) => <li key={q}><button type="button" className="flex min-h-14 w-full items-center gap-3 py-2 text-left active:opacity-80" onClick={() => (key ? send(q) : on())}><span className="min-w-0 flex-1">{q}</span><ArrowUp className="size-5 shrink-0 rotate-45 text-soft" aria-hidden /></button></li>)}</ul>;
  return (
    <>
      <div className="mt-4 flex min-h-11 items-center justify-between gap-3"><h1 className="text-3xl font-medium">Coach</h1>{chatting && <button type="button" className={quiet} onClick={newChat}>Neues Gespräch</button>}</div>
      {chatting ? (
        <>
          <div className="mt-5"><Turns source={source} send={send} renew={on} /></div>
          {composer}
        </>
      ) : (
        <>
          <Section title="Frag den Coach">
            <Asks list={plan.questions} />
            {composer || <button type="button" className={`${primary} mt-4 w-full`} onClick={on}>Coach einschalten</button>}
            {!key && <p className="mt-3 text-sm text-soft">Für Antworten braucht der Coach eine KI. Deinen Tagesausblick rechnet Pulswerk auch ohne sie, dafür verlässt nichts dein Gerät.</p>}
          </Section>
          {key && !demo && <button type="button" className="mt-6 flex min-h-16 w-full items-center gap-3 rounded-2xl bg-panel px-4 py-3 text-left active:bg-raised" onClick={() => go("coach/wissen")}><Brain className="size-5 shrink-0 text-soft" aria-hidden /><span className="min-w-0 flex-1">Was der Coach über dich weiß<span className="block text-sm text-soft">{known ? `${known} ${known === 1 ? "Eintrag" : "Einträge"}` : "Noch nichts, er lernt aus euren Gesprächen"}</span></span><ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></button>}
        </>
      )}
      {key && <><p className="mt-3 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung. Deine Gespräche bleiben auf diesem Gerät und stehen im Chatfenster unter „Chats“.</p>
        <button type="button" className={`${quiet} block text-sm`} onClick={on}>Anbieter oder Schlüssel ändern, jetzt {providerName()}</button>
        <Confirm className={`${quiet} text-sm`} label="Coach ausschalten und Schlüssel löschen" question="Coach ausschalten? Deine Schlüssel, alle Gespräche und die gespeicherten Analysen werden gelöscht. Was er über dich weiß, bleibt auf dem Gerät. Zum Einschalten brauchst du wieder einen Schlüssel." yes="Ausschalten" no="Abbrechen" run={() => { dropChats(); forgetChats(); forgetReadings(); dropCoachKeys(); setKey(""); focusTitle(); }} /></>}
      <div ref={end} className="scroll-mb-8" />
    </>
  );
}

/** Alles Gemerkte zum Nachlesen, Ergänzen und Löschen. */
export function KnowledgeView() {
  const { facts } = useKnowledge(), [text, setText] = useState(""), [note, setNote] = useState("");
  const add = () => { if (!text.trim()) return; if (facts.length >= MOST_FACTS) return setNote(`Mehr als ${MOST_FACTS} Einträge gehen nicht. Lösche zuerst einen.`); const done = learn([text], dayKey(Date.now() / 1000), true).length > 0; if (done) { feel("erfolg"); setText(""); } setNote(done ? "Eingetragen" : "Das steht schon da oder ist zu kurz."); };
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">Was der Coach über dich weiß</h1>
      <p className="mt-2 text-soft">Deine Messwerte kennt er ohnehin. Hier steht, was du ihm erzählt hast, etwa Ziele, Verletzungen oder dein Tagesablauf. Es gilt in jedem neuen Gespräch und geht mit jeder Frage an {providerName()}.</p>
      <form className="mt-6" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label className="block font-medium">Selbst etwas eintragen<textarea rows={2} maxLength={LONGEST_FACT} value={text} placeholder="Zum Beispiel: Ich klettere dienstags und donnerstags" onChange={(e) => { setText(e.target.value); setNote(""); }} className="mt-1.5 block w-full resize-none rounded-2xl border border-field bg-ground px-4 py-3 text-base" /></label>
        <button type="submit" className={`${primary} mt-3 w-full`}>Eintragen</button>
        <p role="status" className={note ? "mt-2 text-sm text-soft" : "sr-only"}>{note}</p>
      </form>
      <Section title="Gemerkt">
        {facts.length ? <ul className="divide-y divide-line rounded-2xl bg-panel pl-4">{[...facts].reverse().map((f) => <li key={f.id} className="flex items-center gap-2 py-2"><span className="min-w-0 flex-1 wrap-anywhere">{f.text}<span className="block text-sm text-soft">{f.own ? "Von dir eingetragen" : "Aus einem Gespräch"}, {dateShort(f.day)}</span></span><button type="button" className="grid size-11 shrink-0 place-items-center text-soft" aria-label={`Löschen: ${f.text}`} onClick={() => { forget([f.id], true); setNote("Gelöscht"); }}><X className="size-5" aria-hidden /></button></li>)}</ul>
          : <p className="text-soft">Noch nichts. Erzähl dem Coach etwas über dich oder sag „Merk dir, dass …“.</p>}
        {facts.length > 1 && <Confirm className={`${quiet} mt-3 text-sm`} label="Alles löschen" question="Alles löschen, was der Coach über dich weiß?" yes="Löschen" run={() => { forget(facts.map((f) => f.id), true); focusTitle(); }} />}
      </Section>
    </>
  );
}

const link = "text-ink underline underline-offset-4";
function Setup({ renew, facts, done }: { /** Es gibt schon einen Schlüssel, er wird ersetzt. */ renew: boolean; facts: () => string; done: (key: string, id: ProviderId) => void }) {
  const [id, setId] = useState(providerId), [text, setText] = useState(""), [error, setError] = useState(""), [testing, setTesting] = useState(false), { name } = PROVIDERS[id], saved = loadCoachKey(id), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const submit = async () => {
    const k = text.trim() || saved;
    if (!validCoachKey(k, id)) return setError(`Der Schlüssel beginnt mit ${id === "groq" ? "gsk_" : "sk-apx-"} und ist länger.`);
    // Messwerte gehen erst an einen neuen Zwischenhändler, wenn die Verbindung steht.
    if (id === "apinex") { setTesting(true); setError(""); const reason = await tryKey(id, k); if (!alive.current) return; setTesting(false); if (reason) return setError(reason); }
    done(k, id);
  };
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">{renew ? "Anbieter und Schlüssel" : "Coach einschalten"}</h1>
      <p className="mt-2 text-base text-soft">Du stellst Fragen, und eine KI antwortet mit deinen eigenen Werten. Jeden Morgen fasst sie dir außerdem Schlaf und Erholung zusammen, und nach einer Aktivität ordnet sie diese ein.</p>
      <fieldset className="mt-8" disabled={testing}><legend className="text-base font-medium">Wo die KI läuft</legend>
        <div className="mt-2 divide-y divide-line rounded-2xl bg-panel px-4">{(["groq", "apinex"] as const).map((x) => <label key={x} className="flex min-h-16 cursor-pointer items-center gap-3 py-2 has-focus-visible:outline-2">
          <input type="radio" name="anbieter" className="peer sr-only" checked={x === id} onChange={() => { setId(x); setText(""); setError(""); }} />
          <span className="min-w-0 flex-1">{PROVIDERS[x].name}<span className="block text-sm text-soft">{x === "groq" ? "Empfohlen, mit GPT-OSS 120B" : "Zum Ausprobieren, mit Gemini 3.8 Flash"}</span></span>
          <span className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-field text-transparent peer-checked:border-ink peer-checked:bg-ink peer-checked:text-ground" aria-hidden><Check className="size-4" strokeWidth={3} /></span>
        </label>)}</div>
      </fieldset>
      <h2 className="mt-8 text-base font-medium">Was dafür dein Gerät verlässt</h2>
      <p className="mt-1 text-soft">Mit jeder Frage, einmal am Morgen und nach einer Aktivität gehen dein Profil, die Tageswerte der letzten Tage und was der Coach sich über dich gemerkt hat an {name}{id === "groq" && ", ein Unternehmen aus den USA"}: Schlaf, Erholung, Puls, Aktivitäten und Tagebuch, auch die Antworten zum Essen aus Tagwaage, dazu Schnitte über mehrere Monate. Braucht eine Frage mehr, liest die KI passende ältere Tage nach, auch Kalorien aus Tagwaage. Orte, Strecken und der Schlüssel des Straps sind nicht dabei.{id === "groq" && " Groq kann Anfragen bis zu 30 Tage aufbewahren. Das schaltest du dort unter „Data Controls“ mit „Zero Data Retention“ ab."}</p>
      {id === "apinex" && <p className="mt-3 rounded-2xl bg-panel p-4">APInex ist ein Zwischenhändler und kann alles mitlesen, was du sendest. Wer dahintersteht und wie lange Anfragen gespeichert bleiben, ist nicht geklärt. Ob wirklich das genannte Modell antwortet, lässt sich nicht prüfen.</p>}
      <details className="mt-3 rounded-2xl bg-panel p-4"><summary className="-m-4 cursor-pointer p-4 font-medium">Genau das wird gesendet</summary><Preview facts={facts} /></details>
      <h2 className="mt-8 text-base font-medium">Dein API-Schlüssel</h2>
      <p className="mt-1 text-soft">{id === "groq" ? <>Den legst du in der <a className={link} href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Groq Console</a> an. Das kostenlose Konto reicht für einige Fragen am Tag.</> : <>Den legst du auf <a className={link} href="https://apinex.bond/keys" target="_blank" rel="noreferrer">apinex.bond</a> an. Für die kostenlosen Modelle verlangt der Dienst, dass du dich dort jeden Tag einmal anmeldest.</>}</p>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (!testing) void submit(); }}>
        <label className="block font-medium">API-Schlüssel<input type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={text} disabled={testing} placeholder={saved && "Gespeichert"} aria-invalid={!!error} onChange={(e) => { setText(e.target.value); setError(""); }} className="mt-1.5 block min-h-12 w-full min-w-0 rounded-xl border border-field bg-ground px-3 font-mono" /></label>
        <p className={`mt-2 text-sm ${error ? "text-bad" : "text-soft"}`} role={error ? "alert" : undefined}>{error || `${saved ? "Lass das Feld leer, um den gespeicherten zu behalten." : `Er bleibt ${IN_APP ? "auf diesem iPhone" : "in diesem Browser"} und geht nur an ${name}.`}${id === "apinex" ? " Zuerst wird nur die Verbindung geprüft, ohne deine Werte." : ""}`}</p>
        <button type="submit" disabled={testing} className={`${primary} mt-5 w-full disabled:opacity-60`}>{testing ? "Verbindung wird geprüft …" : renew ? `Mit ${name} weitermachen` : "Einverstanden und einschalten"}</button>
      </form>
    </>
  );
}
function Preview({ facts }: { facts: () => string }) {
  const [text] = useState(facts);
  return <pre className="mt-3 max-h-80 overflow-auto text-sm whitespace-pre-wrap text-soft">{text}</pre>;
}
