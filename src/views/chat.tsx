import { ArrowUp, BookmarkCheck, Sparkles, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { blocksOf, type Block } from "../lib/briefing";
import { ask, askAgain, BAD_KEY, draftOf, keepDraft, loadCoachKey, newChat, stopCoach, switchChat, useCoach, type Source } from "../lib/coach";
import { briefing } from "../lib/briefing";
import { focusOf, opinionOf } from "../lib/focus";
import { sourceOf } from "../lib/lookup";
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
  if (blocks.length && blocks.every((b) => "text" in b)) return <>{blocks.map((b, i) => "text" in b && <p key={i} className="text-base leading-snug text-pretty"><Rich text={b.text} /></p>)}</>;
  return (
    <>
      {first && "text" in first && <p className="text-xl leading-snug font-semibold text-pretty"><Rich text={first.text} /></p>}
      {parts.map((p, i) => { const facts = p.rest.find((b) => "facts" in b); return facts && "facts" in facts
        ? <dl key={i} className="grid auto-cols-fr grid-flow-col divide-x divide-line rounded-2xl bg-panel py-3 text-center">{facts.facts.map((f) => <div key={f.name} className="min-w-0 px-2"><dt className="text-sm text-soft hyphens-auto">{f.name}</dt><dd><span className="figure block text-xl leading-tight">{f.value}</span>{f.note && <span className="block text-sm text-soft">{f.note}</span>}</dd></div>)}</dl>
        : <div key={i} className={p.head ? "rounded-2xl bg-panel p-4" : "space-y-3"}>{p.head && <h3 className="text-sm caps">{p.head}</h3>}{p.rest.map((b, n) => ("list" in b ? <ul key={n} className={`space-y-3 ${p.head ? "mt-3" : ""}`}>{b.list.map((x, m) => <Item key={m} text={x} />)}</ul> : "text" in b ? <p key={n} className={`leading-snug text-pretty ${p.head ? "mt-3" : ""}`}><Rich text={b.text} /></p> : null))}</div>; })}
    </>
  );
}

/** Das Gespräch samt Vorschlägen zum Antippen unter der letzten Antwort. */
export function Turns({ source, send, renew, always }: { source: Source; send: (question: string) => void; /** Führt zum Eintragen eines neuen Schlüssels. */ renew: () => void; /** Steht immer vorn, bis es gefragt wurde. */ always?: string }) {
  const { turns, busy } = useCoach(), last = turns.at(-1), fresh = (q: string) => !turns.some((t) => t.text === q), next = [...(always && fresh(always) ? [always] : []), ...(last?.next?.length ? last.next : MORE.filter(fresh))], asked = turns.findLastIndex((t) => t.who === "du");
  return (
    <>
      <ol className="mt-3 space-y-5" aria-live="polite" aria-busy={busy}>
        {turns.map((t, i) => t.who === "du"
          ? <li key={i} data-asked={i === asked || undefined} className="ml-10 w-fit max-w-full justify-self-end rounded-2xl bg-raised px-4 py-3 wrap-anywhere whitespace-pre-wrap">{t.text}</li>
          : <li key={i} className="space-y-3 wrap-anywhere select-text"><Answer text={t.text} />{!t.text && !t.note && <p className="text-soft">Schaut sich deine Werte an …</p>}{t.note && <p className="text-base text-soft">{t.note}</p>}{t.learned && <p className="flex gap-2 text-sm text-soft"><BookmarkCheck className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Gemerkt: {t.learned.join(" · ")}</span></p>}{t.failed && !busy && i === turns.length - 1 && <div className="flex flex-wrap gap-2">{t.note === BAD_KEY && <button type="button" className={primary} onClick={renew}>Schlüssel neu eintragen</button>}<button type="button" className={secondary} onClick={() => askAgain(source)}>Erneut fragen</button></div>}</li>)}
      </ol>
      {!busy && last?.who === "coach" && !last.failed && next.length > 0 && <ul className="mt-5 flex flex-wrap gap-2" aria-label="Vorschläge">{next.map((q) => <li key={q}><button type="button" className="min-h-11 rounded-2xl bg-ink px-4 py-2 text-left font-medium text-ground active:opacity-80" onClick={() => send(q)}>{q}</button></li>)}</ul>}
    </>
  );
}

export const COMPOSER = "nachricht";
/** Das Feld wächst mit, damit auch Diktiertes vor dem Senden ganz zu sehen ist. Der Entwurf bleibt beim Schließen erhalten. */
export function Composer({ busy, about, send }: { busy: boolean; about: string | null; send: (question: string) => void }) {
  const [text, setText] = useState(() => draftOf(about)), field = useRef<HTMLTextAreaElement>(null), sent = useRef(0), write = (t: string) => { setText(t); keepDraft(about, t); }, idle = !busy && !text.trim();
  const done = () => { if (busy || !text.trim()) return; sent.current = Date.now(); send(text); write(""); };
  useLayoutEffect(() => { const f = field.current!; f.style.height = "auto"; f.style.height = `${f.scrollHeight + 2}px`; }, [text]);
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); done(); }}>
      <textarea ref={field} id={COMPOSER} rows={1} value={text} aria-label="Deine Nachricht" placeholder="Schreib etwas" onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); done(); } }} className="max-h-38 min-h-14 min-w-0 flex-1 resize-none rounded-2xl border border-field bg-ground px-4 py-3.5 text-base" />
      {/* Ein Knopf für beides, so behält er den Fokus. Ein Doppeltipp beim Senden bricht nichts ab. */}
      <button type="button" className={`grid size-14 shrink-0 place-items-center rounded-2xl ${busy ? "bg-raised" : "bg-ink text-ground"} ${idle ? "opacity-50" : ""}`} aria-label={busy ? "Antwort abbrechen" : "Nachricht senden"} aria-disabled={idle || undefined} onClick={() => { if (!busy) done(); else if (Date.now() - sent.current > 600) stopCoach(); }}>{busy ? <Square className="size-5 fill-current" aria-hidden /> : <ArrowUp className="size-6" strokeWidth={2.5} aria-hidden />}</button>
    </form>
  );
}

/** Der Coach zu der Seite, die gerade offen ist. Er wartet auf eine Frage, die erste Anregung ist immer seine Meinung zu dieser Seite. */
export function CoachSheet({ path, day, days, data, profile, today, demo, go, close }: { path: string; day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; go: (to: string) => void; close: () => void }) {
  const { busy, turns, about } = useCoach(), on = loadCoachKey() !== "", list = useRef<HTMLDivElement>(null), follow = useRef(true), focus = useMemo(() => focusOf(path, day, days, data, profile, today), [path, day, days, data, profile, today]);
  const opinion = opinionOf(path, focus.title, day.key, today), page = path.split("/").at(-1);
  // Zwei allgemeine dazu. Auf der Erholungsseite stünde die erste sonst fast doppelt da.
  const ideas = useMemo(() => [opinion, ...briefing(days, data, profile, today).questions.filter((q) => page !== "erholung" || !q.includes("Erholung")).slice(0, 2)], [opinion, page, days, data, profile, today]);
  // Die Seite steht hinten, damit der lange vordere Teil bei jeder Frage gleich bleibt und Groq ihn nur einmal zählt.
  const source = sourceOf({ days, data, profile, today, demo }, `Gerade offen ist die Seite „${focus.title}“. Sie ist nur gemeint, wenn eine Frage offen lässt, worum es geht.\n${focus.facts}`);
  const id = `${demo ? "beispiel " : ""}${focus.id}`;
  useLayoutEffect(() => { if (on) switchChat(id); }, [on, id]);
  // Die letzte Frage rückt nach oben und bleibt dort, während die Antwort darunter wächst. Wer selbst scrollt, behält seine Stelle.
  const length = turns.at(-1)?.text.length ?? 0;
  useEffect(() => { follow.current = true; }, [turns.length]);
  useEffect(() => { if (follow.current) list.current?.querySelector("[data-asked]")?.scrollIntoView({ block: "start" }); }, [turns.length, length, busy]);
  const free = () => { follow.current = false; }, setup = () => { close(); go("coach/einrichten"); };
  const send = (q: string) => { if (q.trim() && !busy) void ask(q.trim(), source, q === opinion); };
  return (
    <Drawer title="Coach" close={close} tall
      top={<div className="flex min-h-11 items-center justify-between gap-3"><p className="min-w-0 truncate text-soft">{focus.title}</p>{on && turns.length > 0 && !busy && <button type="button" className={`${quiet} shrink-0`} onClick={newChat}>Neu beginnen</button>}</div>}
      foot={on && <Composer key={about} about={about} busy={busy} send={send} />}>
      {!on ? <><p className="mt-2 text-base text-pretty">Der Coach ordnet dir ein, was du gerade siehst, und beantwortet Fragen dazu. Dafür braucht er eine KI, die du einmal einschaltest.</p><button type="button" className={`${primary} mt-5 w-full`} onClick={setup}>Coach einschalten</button></>
        : turns.length ? <div ref={list} onWheel={free} onTouchMove={free}><Turns source={source} send={send} renew={setup} always={opinion} /></div>
        : <div className="mt-auto pt-8">
          <h2 className="text-2xl font-medium text-pretty">Was möchtest du wissen?</h2>
          <ul className="mt-5 space-y-2" aria-label="Vorschläge">{ideas.map((q, i) => <li key={q}><button type="button" className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left active:opacity-80 ${i ? "bg-raised" : "bg-ink font-medium text-ground"}`} onClick={() => send(q)}>{!i && <Sparkles className="size-5 shrink-0" aria-hidden />}<span className="min-w-0 flex-1">{q}</span></button></li>)}</ul>
          <p className="mt-4 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung.</p>
          {!demo && <button type="button" className={`${quiet} text-sm`} onClick={() => { close(); go("coach/wissen"); }}>Was der Coach über dich weiß</button>}
        </div>}
    </Drawer>
  );
}
