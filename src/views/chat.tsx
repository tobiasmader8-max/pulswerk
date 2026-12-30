import { ArrowUp, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { blocksOf, type Block } from "../lib/briefing";
import { ask, askAgain, describe, loadCoachKey, newChat, openChat, stopCoach, useCoach } from "../lib/coach";
import { focusOf } from "../lib/focus";
import type { Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { Drawer } from "../ui/drawer";
import { primary, quiet, secondary } from "../ui/parts";

/** Zum Nachhaken, falls die Antwort keine eigenen Vorschläge mitbringt. */
const MORE = ["Was heißt das für heute?", "Welche Zahlen stützen das?", "Was soll ich als Erstes ändern?"];

/** Setzt `**fett**` um. Beim Mitlesen kann das Ende noch fehlen. */
const Rich = ({ text }: { text: string }) => <>{text.split("**").map((part, i) => (i % 2 ? <b key={i} className="font-semibold text-ink">{part}</b> : part))}</>;
/** Ein Punkt mit Stichwort steht zweizeilig, damit sich die Stichwörter allein lesen lassen. */
function Item({ text }: { text: string }) {
  const [, word, rest] = /^\*\*(.+?):?\*\*:?\s*(.+)$/s.exec(text) ?? [null, null, text];
  return <li className="flex gap-3"><span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-curve" aria-hidden /><span className="min-w-0">{word && <b className="block leading-snug font-semibold">{word}</b>}<span className={`block leading-snug text-pretty ${word ? "text-soft" : ""}`}><Rich text={rest} /></span></span></li>;
}
/** Oben das Ergebnis, dann die Zahlen, dann je Überschrift eine Karte. */
function Answer({ text }: { text: string }) {
  const blocks = blocksOf(text), parts: { head: string | null; rest: Block[] }[] = [];
  blocks.forEach((b, i) => { if (i === 0 && "text" in b) return; if ("facts" in b || "head" in b || !parts.length || parts.at(-1)!.rest.some((x) => "facts" in x)) parts.push({ head: "head" in b ? b.head : null, rest: "head" in b ? [] : [b] }); else if ("text" in b && parts.at(-1)!.head !== null && i === blocks.length - 1) parts.push({ head: null, rest: [b] }); else parts.at(-1)!.rest.push(b); });
  const first = blocks[0];
  // Im Gespräch kommen nur Sätze. Dann hebt sich keiner davon als Ergebnis ab.
  if (blocks.length && blocks.every((b) => "text" in b)) return <>{blocks.map((b, i) => "text" in b && <p key={i} className="text-lg leading-snug text-pretty"><Rich text={b.text} /></p>)}</>;
  return (
    <>
      {first && "text" in first && <p className="text-xl leading-snug font-semibold text-pretty"><Rich text={first.text} /></p>}
      {parts.map((p, i) => { const facts = p.rest.find((b) => "facts" in b); return facts && "facts" in facts
        ? <dl key={i} className="grid auto-cols-fr grid-flow-col divide-x divide-line rounded-2xl bg-panel py-3 text-center">{facts.facts.map((f) => <div key={f.name} className="min-w-0 px-2"><dt className="text-xs text-soft hyphens-auto">{f.name}</dt><dd><span className="figure block text-xl leading-tight">{f.value}</span>{f.note && <span className="block text-xs text-soft">{f.note}</span>}</dd></div>)}</dl>
        : <div key={i} className={p.head ? "rounded-2xl bg-panel p-4" : "space-y-3"}>{p.head && <h3 className="text-sm caps">{p.head}</h3>}{p.rest.map((b, n) => ("list" in b ? <ul key={n} className={`space-y-3 ${p.head ? "mt-3" : ""}`}>{b.list.map((x, m) => <Item key={m} text={x} />)}</ul> : "text" in b ? <p key={n} className={`leading-snug text-pretty ${p.head ? "mt-3" : ""}`}><Rich text={b.text} /></p> : null))}</div>; })}
    </>
  );
}

/** Das Gespräch samt Vorschlägen zum Antippen unter der letzten Antwort. */
export function Turns({ facts, send }: { facts: () => string; send: (question: string) => void }) {
  const { turns, busy } = useCoach(), last = turns.at(-1), next = last?.next?.length ? last.next : MORE.filter((q) => !turns.some((t) => t.text === q));
  return (
    <>
      <ol className="mt-3 space-y-5" aria-live="polite" aria-busy={busy}>
        {turns.map((t, i) => t.who === "du"
          ? <li key={i} className="ml-10 w-fit max-w-full justify-self-end rounded-2xl bg-raised px-4 py-3 wrap-anywhere whitespace-pre-wrap">{t.text}</li>
          : <li key={i} className="space-y-3 wrap-anywhere select-text"><Answer text={t.text} />{!t.text && !t.note && <p className="text-soft">Schaut sich deine Werte an …</p>}{t.note && <p className="text-base text-soft">{t.note}</p>}{t.failed && !busy && i === turns.length - 1 && <button type="button" className={secondary} onClick={() => askAgain(facts)}>Erneut fragen</button>}</li>)}
      </ol>
      {!busy && last?.who === "coach" && !last.failed && next.length > 0 && <ul className="mt-5 flex flex-wrap gap-2" aria-label="Vorschläge">{next.map((q) => <li key={q}><button type="button" className="min-h-11 rounded-2xl bg-ink px-4 py-2 text-left font-medium text-ground active:opacity-80" onClick={() => send(q)}>{q}</button></li>)}</ul>}
    </>
  );
}

export function Composer({ busy, send }: { busy: boolean; send: (question: string) => void }) {
  const [text, setText] = useState(""), done = () => { if (busy || !text.trim()) return; send(text); setText(""); };
  return (
    <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); done(); }}>
      <textarea rows={Math.min(5, text.split("\n").length)} value={text} aria-label="Deine Nachricht" placeholder="Schreib etwas" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); done(); } }} className="min-h-14 min-w-0 flex-1 resize-none rounded-2xl border border-field bg-ground px-4 py-3.5 text-base" />
      {busy ? <button type="button" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-raised" aria-label="Antwort abbrechen" onClick={stopCoach}><Square className="size-5 fill-current" /></button>
        : <button type="submit" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink text-ground" aria-label="Nachricht senden" disabled={!text.trim()}><ArrowUp className="size-6" strokeWidth={2.5} /></button>}
    </form>
  );
}

/** Der Coach zu der Seite, die gerade offen ist. Er beginnt selbst mit dem, was an den Werten auffällt. */
export function CoachSheet({ path, day, days, data, profile, today, demo, go, close }: { path: string; day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; go: (to: string) => void; close: () => void }) {
  const { busy, turns } = useCoach(), on = loadCoachKey() !== "", end = useRef<HTMLDivElement>(null), focus = useMemo(() => focusOf(path, day, days, data, profile, today), [path, day, days, data, profile, today]);
  // Die Seite steht hinten, damit der lange vordere Teil bei jeder Frage gleich bleibt und Groq ihn nur einmal zählt.
  const facts = () => `${demo ? "Achtung: Das sind erfundene Beispieldaten.\n" : ""}${describe(days, data, profile, today)}\n\nGerade offen ist die Seite „${focus.title}“. Sie ist nur gemeint, wenn eine Frage offen lässt, worum es geht.\n${focus.facts}`;
  const start = () => openChat(`${demo ? "beispiel " : ""}${focus.id}`, facts), first = useRef(start);
  useEffect(() => { if (on) first.current(); }, [on]);
  useEffect(() => { if (turns.length > 1) end.current?.scrollIntoView({ block: "end" }); }, [turns.length, busy]);
  const send = (q: string) => { if (q.trim() && !busy) void ask(q.trim(), facts); };
  return (
    <Drawer title="Coach" close={close}>
      <div className="flex min-h-11 items-center justify-between gap-3"><p className="min-w-0 truncate text-soft">{focus.title}</p>{turns.length > 1 && !busy && <button type="button" className={`${quiet} shrink-0`} onClick={() => { newChat(); start(); }}>Neu beginnen</button>}</div>
      {on ? <><Turns facts={facts} send={send} /><Composer busy={busy} send={send} /><p className="mt-3 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung.</p></>
        : <><p className="mt-2 text-lg text-pretty">Der Coach ordnet dir ein, was du gerade siehst, und beantwortet Fragen dazu. Dafür braucht er eine KI, die du einmal einschaltest.</p><button type="button" className={`${primary} mt-5 w-full`} onClick={() => { close(); go("coach/einrichten"); }}>Fragen einschalten</button></>}
      <div ref={end} />
    </Drawer>
  );
}
